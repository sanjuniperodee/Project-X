import {
  canTransition,
  eventDateOf,
  extrasOpen,
  withExtras,
  isEditable,
  PAYMENT_DRIVEN_STATUSES,
  PROJECT_STATUSES_PAID,
  PROJECT_STATUS_LABELS,
  type Answers,
  type Product,
  type Customer,
  type DesignMode,
  type Draft,
  type PaymentKind,
  type ProductId,
  type ProjectStatus,
  type Quote,
  type StepAnswers,
} from '@px/contracts';

/**
 * Project aggregate and its business rules. Pure code: no I/O, no framework.
 * Every state change goes through these functions, which keeps the rules in one place.
 */
export interface Project {
  id: string;
  productId: ProductId;
  subject: string;
  status: ProjectStatus;
  quote: Quote;
  customer: Customer;
  answers: Answers;
  draft: Draft | null;
  editKey: string;
  inviteKey: string;
  paidAmount: number;
  /** Who designs the layout: the automatic pipeline or a person in the studio. */
  designMode: DesignMode;
  /** Automatic revision rounds used. */
  revisionsUsed: number;
  /** The customer took the questionnaire back after the submit (allowed once). */
  reopened: boolean;
  /** Gift date from the questionnaire (ISO date): the production deadline. */
  deadline: string | null;
  /** This project's code: its online issue offers it to the guests. */
  referralCode: string;
  /** The project whose referral code this order used. */
  referredBy: string | null;
  createdAt: Date;
  updatedAt: Date;
  submittedAt: Date | null;
}

export interface StatusChange {
  from: ProjectStatus | null;
  to: ProjectStatus;
  note: string | null;
}

export type ProjectRuleCode =
  | 'not_editable'
  | 'invalid_transition'
  | 'nothing_to_pay'
  | 'not_accepting_contributions'
  | 'no_layout_to_decide'
  | 'stale_layout'
  | 'reopen_used'
  | 'invalid_referral'
  | 'extras_closed';

/** A business rule was violated by an otherwise well-formed request. */
export class ProjectRuleViolation extends Error {
  override readonly name = 'ProjectRuleViolation';
  constructor(
    readonly code: ProjectRuleCode,
    message: string,
  ) {
    super(message);
  }
}

export function transition(project: Project, to: ProjectStatus, note: string | null = null): StatusChange {
  if (!canTransition(project.status, to)) {
    throw new ProjectRuleViolation(
      'invalid_transition',
      `Нельзя перевести заказ из «${PROJECT_STATUS_LABELS[project.status]}» в «${PROJECT_STATUS_LABELS[to]}»`,
    );
  }
  const change: StatusChange = { from: project.status, to, note };
  project.status = to;
  project.updatedAt = new Date();
  if (to === 'in_design' && !project.submittedAt) project.submittedAt = project.updatedAt;
  return change;
}

export function manualTransition(project: Project, to: ProjectStatus, note: string | null): StatusChange {
  if (PAYMENT_DRIVEN_STATUSES.includes(to)) {
    throw new ProjectRuleViolation('invalid_transition', 'Этот статус выставляется автоматически после оплаты');
  }
  return transition(project, to, note);
}

/** Whether the customer may still take the questionnaire back (once, before the layout is approved). */
export function canReopen(project: Pick<Project, 'status' | 'reopened'>, layoutApproved: boolean): boolean {
  return !project.reopened && !layoutApproved && (project.status === 'in_design' || project.status === 'awaiting_approval');
}

/** The questionnaire opens again: the next submit starts a new draft and layout. */
export function reopen(project: Project, layoutApproved: boolean): StatusChange {
  if (project.reopened) throw new ProjectRuleViolation('reopen_used', 'Анкету можно вернуть на доработку только один раз');
  if (!canReopen(project, layoutApproved)) {
    throw new ProjectRuleViolation('invalid_transition', 'Сейчас анкету уже не вернуть — опишите правки к макету');
  }
  const change = transition(project, 'deposit_paid', 'Клиент вернул анкету на доработку');
  project.reopened = true;
  project.draft = null;
  return change;
}

export function assertEditable(project: Project): void {
  if (!isEditable(project.status)) {
    throw new ProjectRuleViolation('not_editable', 'Материалы уже в вёрстке — правки можно описать, когда будет готов макет');
  }
}

export function saveStepAnswers(project: Project, stepId: string, answers: StepAnswers): void {
  assertEditable(project);
  project.answers = { ...project.answers, [stepId]: answers };
  project.updatedAt = new Date();
}

export function assertAcceptsContributions(project: Project): void {
  if (!isEditable(project.status)) {
    throw new ProjectRuleViolation('not_accepting_contributions', 'Сбор материалов уже закрыт');
  }
}

/** How much the customer owes right now for a payment of the given kind. */
export function amountDue(project: Project, kind: PaymentKind): number {
  if (kind === 'deposit') {
    if (project.status !== 'draft') {
      throw new ProjectRuleViolation('nothing_to_pay', 'Предоплата уже внесена');
    }
    return project.quote.deposit;
  }
  if (project.status !== 'awaiting_approval') {
    throw new ProjectRuleViolation('nothing_to_pay', 'Оплата остатка откроется, когда макет будет готов');
  }
  const due = project.quote.total - project.paidAmount;
  if (due <= 0) throw new ProjectRuleViolation('nothing_to_pay', 'Заказ уже оплачен полностью');
  return due;
}

/**
 * The customer changes extras next to the balance payment (a copy for every friend, the gift box, express): the order
 * total moves before the invoice is made, so the remainder, the Kaspi invoice and the back office read the same quote.
 * Closed once the balance is paid. Throws QuoteError for unknown extras or quantities over the limit.
 * Returns whether the order changed.
 */
export function changeExtras(project: Project, product: Pick<Product, 'extras'>, changes: Record<string, number>): boolean {
  if (!extrasOpen(project)) {
    throw new ProjectRuleViolation(
      'extras_closed',
      PROJECT_STATUSES_PAID.includes(project.status)
        ? 'Заказ уже оплачен — дополнительные экземпляры можно заказать через WhatsApp'
        : 'Дополнительные позиции можно добавить при оплате остатка, когда макет будет готов',
    );
  }
  const quote = withExtras(product, project.quote, changes);
  if (quote.total < project.paidAmount) {
    throw new ProjectRuleViolation('extras_closed', 'Эту позицию уже нельзя убрать из заказа — напишите менеджеру');
  }
  if (JSON.stringify(quote) === JSON.stringify(project.quote)) return false;
  project.quote = quote;
  project.updatedAt = new Date();
  return true;
}

/**
 * Applies a confirmed payment. Returns the status change it caused, if any.
 * A payment that arrives in an unexpected state is still recorded (money is never ignored),
 * but the status stays as is so the studio can sort it out.
 */
export function applyPayment(project: Project, kind: PaymentKind, amount: number): StatusChange | null {
  project.paidAmount += amount;
  project.updatedAt = new Date();

  if (kind === 'deposit' && project.status === 'draft') return transition(project, 'deposit_paid', 'Предоплата получена');
  if (kind === 'balance' && project.status === 'awaiting_approval' && project.paidAmount >= project.quote.total) {
    return transition(project, 'paid', 'Заказ оплачен полностью');
  }
  return null;
}

export function attachDraft(project: Project, draft: Draft): void {
  project.draft = draft;
  project.updatedAt = new Date();
}

/**
 * Whether a referral code may be used for a new order: the code belongs to an issue of the same product that was
 * paid for (a real printed magazine — its guests saw it), and the new order is not the referrer's own (the same
 * customer phone). Throws with the message for the customer; `phoneDigits` normalises a phone for comparison.
 */
export function assertReferralAllowed(
  referrer: Pick<Project, 'productId' | 'status' | 'customer'> | null,
  order: { productId: ProductId; customer: Pick<Customer, 'phone'> },
  phoneDigits: (phone: string) => string,
): asserts referrer is NonNullable<typeof referrer> {
  if (!referrer || referrer.productId !== order.productId || !PROJECT_STATUSES_PAID.includes(referrer.status)) {
    throw new ProjectRuleViolation('invalid_referral', 'Такого промокода нет — проверьте буквы и цифры');
  }
  if (phoneDigits(referrer.customer.phone) === phoneDigits(order.customer.phone)) {
    throw new ProjectRuleViolation('invalid_referral', 'Это промокод вашего же журнала — он для ваших гостей');
  }
}

/**
 * The gift date the customer entered: the answer to the date field the catalog marks
 * with `role: 'eventDate'`. Null when the product has no such field or it is empty.
 */
export function deadlineFrom(product: Product, answers: Answers): string | null {
  return eventDateOf(product, answers);
}
