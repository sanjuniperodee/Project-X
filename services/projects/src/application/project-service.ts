import { randomUUID } from 'node:crypto';
import {
  type AdminProjectPage,
  type AdminProjectQuery,
  type AdminStats,
  type CustomerPage,
  calculateQuote,
  heroName,
  normalizeReferralCode,
  PROJECT_STATUSES_PAID,
  contributorSteps,
  projectContributionDeadline,
  ownerSteps,
  QuoteError,
  validateStep,
  type AdminProjectView,
  type Answers,
  type ContributionRequest,
  type CreateProjectRequest,
  type CreateProjectResponse,
  type EventEnvelope,
  type InviteView,
  type IssueView,
  type LayoutSource,
  type LayoutView,
  type PaymentKind,
  type Product,
  type ProductId,
  type ProjectStatus,
  type ProjectView,
  type ReferralOffer,
  type ReferredBy,
  type StepAnswers,
} from '@px/contracts';
import { AppError, createEnvelope } from '@px/service-kit';
import { generateKey, generateReferralCode } from '../domain/keys';
import {
  acceptLayout,
  approveLayout,
  assertLayoutApproved,
  handOverToStudio,
  requestLayoutChanges,
  type Layout,
} from '../domain/layout';
import {
  amountDue,
  applyPayment,
  changeExtras,
  assertAcceptsContributions,
  assertReferralAllowed,
  attachDraft,
  manualTransition,
  deadlineFrom,
  saveStepAnswers,
  transition,
  canReopen,
  reopen,
  ProjectRuleViolation,
  type Project,
  type StatusChange,
} from '../domain/project';
import type { BackOfficeQueries, CatalogGateway, PaymentsGateway, ProjectRepository, ProjectTransaction } from './ports';

export interface ProjectServiceDeps {
  repository: ProjectRepository;
  queries: BackOfficeQueries;
  catalog: CatalogGateway;
  payments: PaymentsGateway;
  /** Absolute URL of the owner's workspace on the frontend. */
  workspaceUrl: (project: { productId: ProductId; editKey: string }) => string;
  /** Absolute URL of the online issue (printed as a QR on the back cover). */
  issueUrl: (project: { productId: ProductId; inviteKey: string }) => string;
  /** Automatic revision rounds before a project goes to a designer. */
  revisionsLimit: number;
  /** Extra check before the submit (minimum material, see PreviewService); throws to refuse. */
  beforeSubmit?: (editKey: string) => Promise<void>;
}

const PAYMENT_TITLES: Record<PaymentKind, string> = { deposit: 'Предоплата', balance: 'Оплата остатка' };

/** Use cases of the projects service. HTTP routes and event handlers are thin adapters over this class. */
export class ProjectService {
  constructor(private readonly deps: ProjectServiceDeps) {}

  // ---------- Owner ----------

  async create(request: CreateProjectRequest): Promise<CreateProjectResponse> {
    const product = await this.deps.catalog.product(request.productId);
    const referrer = request.referralCode?.trim() ? await this.referrer(product, request.referralCode, request) : null;
    let quote;
    try {
      quote = calculateQuote(product, request.selection, { referral: Boolean(referrer) });
    } catch (error) {
      if (error instanceof QuoteError) throw AppError.validation({ selection: error.message });
      throw error;
    }

    const now = new Date();
    const project: Project = {
      id: randomUUID(),
      productId: product.id,
      subject: request.subject,
      status: 'draft',
      quote,
      customer: request.customer,
      answers: {},
      draft: null,
      editKey: generateKey(),
      inviteKey: generateKey(),
      paidAmount: 0,
      designMode: 'auto',
      revisionsUsed: 0,
      reopened: false,
      deadline: null,
      referralCode: generateReferralCode(),
      referredBy: referrer?.id ?? null,
      createdAt: now,
      updatedAt: now,
      submittedAt: null,
    };

    const note = referrer ? `Заказ создан по рекомендации: ${referrer.subject}` : 'Заказ создан';
    for (let attempt = 1; ; attempt++) {
      try {
        await this.deps.repository.transaction(async (tx) => {
          await tx.insert(project);
          await this.recordChange(tx, project, { from: null, to: 'draft', note });
        });
        break;
      } catch (error) {
        // Two projects drew the same referral code (one in ~10⁹): draw again.
        if (attempt >= 3 || !isReferralCodeClash(error)) throw error;
        project.referralCode = generateReferralCode();
      }
    }
    return { id: project.id, editKey: project.editKey, inviteKey: project.inviteKey };
  }

  /** «Есть промокод?»: what the code gives, before the order is placed. */
  async referralOffer(raw: string): Promise<ReferralOffer> {
    const code = normalizeReferralCode(raw);
    const project = code ? await this.deps.repository.findByReferralCode(code) : null;
    if (!project || !(PROJECT_STATUSES_PAID as readonly string[]).includes(project.status)) throw AppError.notFound('Промокод');
    const product = await this.deps.catalog.product(project.productId);
    const offer = this.offerOf(product, project);
    if (!offer) throw AppError.notFound('Промокод');
    return offer;
  }

  async view(editKey: string): Promise<ProjectView> {
    const project = await this.deps.repository.findByEditKey(editKey);
    if (!project) throw AppError.notFound('Проект');
    return this.toView(project);
  }

  async saveStep(editKey: string, stepId: string, answers: StepAnswers): Promise<ProjectView> {
    const project = await this.requireByEditKey(editKey);
    const product = await this.deps.catalog.product(project.productId);
    const step = ownerSteps(product).find((s) => s.id === stepId);
    if (!step) throw AppError.notFound('Шаг анкеты');

    const result = validateStep(step, answers, 'draft');
    if (!result.ok) throw AppError.validation(result.errors);

    const saved = await this.deps.repository.transaction(async (tx) => {
      const locked = await this.lock(tx, { editKey });
      saveStepAnswers(locked, step.id, result.data);
      locked.deadline = deadlineFrom(product, locked.answers);
      await tx.update(locked);
      return locked;
    });
    return this.toView(saved);
  }

  /** Sends the collected materials to the studio and starts AI draft generation. */
  async submit(editKey: string): Promise<ProjectView> {
    const project = await this.requireByEditKey(editKey);
    const product = await this.deps.catalog.product(project.productId);
    this.assertOwnerStepsComplete(product, project.answers);
    await this.deps.beforeSubmit?.(editKey);

    const submitted = await this.deps.repository.transaction(async (tx) => {
      const locked = await this.lock(tx, { editKey });
      if (locked.status === 'draft') {
        throw AppError.conflict('Сначала внесите предоплату — после неё проект уходит дизайнеру');
      }
      const change = transition(locked, 'in_design', 'Материалы отправлены на вёрстку');
      await tx.update(locked);
      await this.recordChange(tx, locked, change);

      await tx.enqueue(createEnvelope('projects.submitted', await this.materials(locked)));
      return locked;
    });
    return this.toView(submitted);
  }

  /**
   * The customer takes the questionnaire back once after the submit (before approving a layout): the pending layout
   * is set aside, the status returns to "collecting materials", the next submit makes a new draft and layout.
   */
  async reopen(editKey: string): Promise<ProjectView> {
    const reopened = await this.deps.repository.transaction(async (tx) => {
      const locked = await this.lock(tx, { editKey });
      const layout = await tx.latestLayout(locked.id);
      const change = reopen(locked, layout?.status === 'approved');
      if (layout?.status === 'pending') {
        layout.status = 'discarded';
        layout.decidedAt = new Date();
        await tx.updateLayout(layout);
      }
      await tx.update(locked);
      await this.recordChange(tx, locked, change);
      return locked;
    });
    return this.toView(reopened);
  }

  /**
   * Opens a payment. For the balance, `extras` the customer picked next to the pay button (extra id → quantity) go
   * into the order first, in the same lock as the check that the balance is not paid yet; the invoice is then made
   * for the new remainder.
   */
  async checkout(editKey: string, kind: PaymentKind, extras?: Record<string, number>) {
    let project = await this.requireByEditKey(editKey);
    const product = await this.deps.catalog.product(project.productId);
    if (extras && Object.keys(extras).length > 0) {
      if (kind !== 'balance') throw AppError.validation({ extras: 'Дополнительные позиции добавляются при оплате остатка' });
      project = await this.deps.repository.transaction(async (tx) => {
        const locked = await this.lock(tx, { editKey });
        assertLayoutApproved(await tx.latestLayout(locked.id));
        try {
          if (changeExtras(locked, product, extras)) await tx.update(locked);
        } catch (error) {
          if (error instanceof QuoteError) throw AppError.validation({ extras: error.message });
          throw error;
        }
        return locked;
      });
    }
    const amount = amountDue(project, kind);
    if (kind === 'balance') assertLayoutApproved((await this.deps.repository.layouts(project.id))[0] ?? null);

    const payment = await this.deps.payments.createPayment({
      projectId: project.id,
      kind,
      amount,
      description: `${PAYMENT_TITLES[kind]}: ${product.name} — ${project.subject}`,
      returnUrl: `${this.deps.workspaceUrl(project)}?payment=${kind}`,
      customerPhone: project.customer.phone,
    });
    return { paymentId: payment.id, redirectUrl: payment.redirectUrl };
  }

  // ---------- Layout decisions ----------

  /** The customer approves the layout version they looked at; the balance payment opens. */
  async approveLayout(editKey: string, version: number): Promise<ProjectView> {
    const project = await this.deps.repository.transaction(async (tx) => {
      const locked = await this.lock(tx, { editKey });
      const layout = await tx.latestLayout(locked.id);
      approveLayout(locked, layout, version);
      await tx.updateLayout(layout!);
      await tx.update(locked);
      await tx.enqueue(
        createEnvelope('projects.layout_approved', { projectId: locked.id, productId: locked.productId, version }),
      );
      return locked;
    });
    return this.toView(project);
  }

  /**
   * The customer asks for changes. Within the limit the draft is rewritten by the AI and laid out again;
   * after that, or if the layout came from the studio, a designer takes over.
   */
  async requestLayoutChanges(editKey: string, version: number | null, comment: string): Promise<ProjectView> {
    const project = await this.deps.repository.transaction(async (tx) => {
      const locked = await this.lock(tx, { editKey });
      const layout = await tx.latestLayout(locked.id);
      // Without a draft to rewrite there is nothing to regenerate automatically.
      const limit = locked.draft ? this.deps.revisionsLimit : 0;
      const outcome = requestLayoutChanges(locked, layout, version, comment, limit);
      if (layout) await tx.updateLayout(layout);
      await tx.update(locked);
      await this.recordChange(tx, locked, outcome.change);
      if (outcome.next === 'auto' && locked.draft && layout) {
        const { title, lead, sections, cards } = locked.draft;
        await tx.enqueue(
          createEnvelope('projects.revision_requested', {
            ...(await this.materials(locked)),
            revision: outcome.revision!,
            layoutVersion: layout.version,
            comment,
            draft: { title, lead, sections, cards },
          }),
        );
      } else {
        await tx.enqueue(
          createEnvelope('projects.design_handoff', {
            projectId: locked.id,
            productId: locked.productId,
            reason:
              layout?.status === 'changes_requested'
                ? `Лимит автоматических правок исчерпан (${locked.revisionsUsed} из ${limit}). Клиент просит: ${comment}`
                : `Клиент просит правки: ${comment}`,
          }),
        );
      }
      return locked;
    });
    return this.toView(project);
  }

  // ---------- Contributors ----------

  /** The online issue behind the back-cover QR: pages of the approved layout once it is paid for. */
  async issue(inviteKey: string): Promise<IssueView> {
    const project = await this.deps.repository.findByInviteKey(inviteKey);
    if (!project) throw AppError.notFound('Номер');
    const [product, layouts] = await Promise.all([this.deps.catalog.product(project.productId), this.deps.repository.layouts(project.id)]);
    const approved = layouts.find((layout) => layout.status === 'approved');
    const ready = Boolean(approved) && (PROJECT_STATUSES_PAID as readonly string[]).includes(project.status);
    return {
      productId: project.productId,
      subject: project.subject,
      ready,
      pages: ready ? approved!.pages : [],
      acceptingContributions: product.collaboration.enabled && (project.status === 'draft' || project.status === 'deposit_paid'),
      // The offer goes with the finished issue only: that is what the guests have just leafed through.
      referral: ready ? this.offerOf(product, project) : null,
    };
  }

  async invite(inviteKey: string): Promise<InviteView> {
    const project = await this.deps.repository.findByInviteKey(inviteKey);
    if (!project) throw AppError.notFound('Приглашение');
    const product = await this.deps.catalog.product(project.productId);
    return {
      productId: project.productId,
      subject: project.subject,
      ownerName: project.customer.name,
      acceptingContributions:
        product.collaboration.enabled && (project.status === 'draft' || project.status === 'deposit_paid'),
      contributionsCount: await this.deps.repository.countContributions(project.id),
      contributionDeadline: projectContributionDeadline(product, project)?.toISOString() ?? null,
    };
  }

  async contribute(inviteKey: string, request: ContributionRequest): Promise<{ id: string }> {
    const project = await this.deps.repository.findByInviteKey(inviteKey);
    if (!project) throw AppError.notFound('Приглашение');
    const product = await this.deps.catalog.product(project.productId);
    if (!product.collaboration.enabled) throw AppError.forbidden('Этот продукт не собирается вместе');

    const steps = contributorSteps(product);
    const answers: Answers = {};
    const errors: Record<string, string> = {};
    for (const step of steps) {
      const result = validateStep(step, request.answers[step.id] ?? {}, 'final');
      if (result.ok) answers[step.id] = result.data;
      else for (const [path, message] of Object.entries(result.errors)) errors[`${step.id}.${path}`] = message;
    }
    if (Object.keys(errors).length > 0) throw AppError.validation(errors);

    return this.deps.repository.transaction(async (tx) => {
      const locked = await this.lock(tx, { id: project.id });
      assertAcceptsContributions(locked);
      const contribution = await tx.addContribution({
        projectId: locked.id,
        authorName: request.authorName,
        answers,
      });
      return { id: contribution.id };
    });
  }

  // ---------- Studio back office ----------

  projects(query: AdminProjectQuery): Promise<AdminProjectPage> {
    return this.deps.queries.projects(query);
  }

  stats(productId?: ProductId): Promise<AdminStats> {
    return this.deps.queries.stats(productId);
  }

  customers(query: { q?: string; productId?: ProductId; limit: number; offset: number }): Promise<CustomerPage> {
    return this.deps.queries.customers(query);
  }

  async adminView(id: string): Promise<AdminProjectView> {
    const project = await this.deps.repository.findById(id);
    if (!project) throw AppError.notFound('Проект');
    const [view, layouts, notes, referrer] = await Promise.all([
      this.toView(project),
      this.deps.repository.layouts(project.id),
      this.deps.queries.notes(project.id),
      project.referredBy ? this.deps.repository.findById(project.referredBy) : null,
    ]);
    const referredBy: ReferredBy | null = referrer ? { id: referrer.id, subject: referrer.subject } : null;
    return {
      ...view,
      editKey: project.editKey,
      layouts: layouts.map(toLayoutView),
      deadline: project.deadline,
      notes,
      referralCode: project.referralCode,
      referredBy,
    };
  }

  async addNote(id: string, note: { text: string; author: string | null }): Promise<AdminProjectView> {
    const project = await this.deps.repository.findById(id);
    if (!project) throw AppError.notFound('Проект');
    await this.deps.queries.addNote(project.id, note);
    return this.adminView(project.id);
  }

  async changeStatus(id: string, to: ProjectStatus, note: string | null): Promise<AdminProjectView> {
    await this.deps.repository.transaction(async (tx) => {
      const locked = await this.lock(tx, { id });
      const change = manualTransition(locked, to, note);
      // A manual move takes the project out of the automatic loop: the studio decides from here.
      const layout = await tx.latestLayout(locked.id);
      if (layout?.status === 'pending') {
        layout.status = 'discarded';
        layout.decidedAt = new Date();
        await tx.updateLayout(layout);
      }
      if (to === 'in_design') locked.designMode = 'studio';
      await tx.update(locked);
      await this.recordChange(tx, locked, change);
    });
    return this.adminView(id);
  }

  // ---------- Integration events ----------

  async handlePaymentSucceeded(event: EventEnvelope<'payments.succeeded'>): Promise<void> {
    await this.deps.repository.transaction(async (tx) => {
      if (!(await tx.markProcessed(event.id))) return;
      const project = await this.lock(tx, { id: event.data.projectId });
      const change = applyPayment(project, event.data.kind, event.data.amount);
      await tx.update(project);
      if (change) await this.recordChange(tx, project, change);
    });
  }

  async handleDraftGenerated(event: EventEnvelope<'ai.draft_generated'>): Promise<void> {
    const { projectId, draft, generator } = event.data;
    await this.deps.repository.transaction(async (tx) => {
      if (!(await tx.markProcessed(event.id))) return;
      const project = await this.lock(tx, { id: projectId });
      attachDraft(project, { ...draft, generator, generatedAt: event.occurredAt });
      await tx.update(project);
    });
  }

  async handleLayoutGenerated(event: EventEnvelope<'layout.generated'>): Promise<void> {
    const { projectId, version, pdfUrl, pages, template, warnings } = event.data;
    await this.deps.repository.transaction(async (tx) => {
      if (!(await tx.markProcessed(event.id))) return;
      const project = await this.lock(tx, { id: projectId });
      const { layout, change } = acceptLayout(project, { version, pdfUrl, pages, template, warnings });
      // The same version twice (a re-generated draft) is ignored: the first one is already shown.
      if (!(await tx.insertLayout(layout))) return;
      await tx.update(project);
      if (change) await this.recordChange(tx, project, change);
    });
  }

  async handleLayoutFailed(event: EventEnvelope<'layout.failed'>): Promise<void> {
    await this.deps.repository.transaction(async (tx) => {
      if (!(await tx.markProcessed(event.id))) return;
      const project = await this.lock(tx, { id: event.data.projectId });
      if (!handOverToStudio(project)) return;
      await tx.update(project);
      await tx.enqueue(
        createEnvelope('projects.design_handoff', {
          projectId: project.id,
          productId: project.productId,
          reason: `Автоматическая вёрстка не удалась: ${event.data.reason}`.slice(0, 1000),
        }),
      );
    });
  }

  // ---------- Internal ----------

  /** What the layout service needs to typeset a project. */
  async layoutSource(id: string): Promise<LayoutSource> {
    const project = await this.deps.repository.findById(id);
    if (!project) throw AppError.notFound('Проект');
    const [materials, layouts] = await Promise.all([this.materials(project), this.deps.repository.layouts(id)]);
    return {
      ...materials,
      status: project.status,
      designMode: project.designMode,
      nextVersion: (layouts[0]?.version ?? 0) + 1,
      issueUrl: this.deps.issueUrl(project),
    };
  }

  // ---------- Helpers ----------

  /** The project behind a referral code given with a new order, or a validation error on the code field. */
  private async referrer(product: Product, raw: string, order: CreateProjectRequest): Promise<Project> {
    const fail = (message: string) => AppError.validation({ referralCode: message }, 'Проверьте промокод');
    if (!product.referral?.enabled) throw fail('Промокоды сейчас не действуют — уберите код, чтобы оформить заказ');
    const code = normalizeReferralCode(raw);
    const referrer = code ? await this.deps.repository.findByReferralCode(code) : null;
    try {
      assertReferralAllowed(referrer, order, (phone) => phoneDigitsOf(phone) ?? phone.replace(/\D/g, ''));
    } catch (error) {
      if (error instanceof ProjectRuleViolation) throw fail(error.message);
      throw error;
    }
    return referrer;
  }

  /** What an issue offers its guests: «Скидка 3 000 ₸ — подарок от Айгерим». */
  private offerOf(product: Product, project: Project): ReferralOffer | null {
    if (!product.referral?.enabled) return null;
    const hero = project.answers.hero;
    const nominative = (typeof hero?.heroName === 'string' && hero.heroName.trim()) || project.subject;
    const kind = typeof hero?.heroKind === 'string' ? hero.heroKind : undefined;
    return { code: project.referralCode, discount: product.referral.discount, from: heroName(nominative, kind, project.draft?.art?.hero).gen };
  }

  private async materials(project: Project) {
    const contributions = await this.deps.repository.contributions(project.id);
    return {
      projectId: project.id,
      productId: project.productId,
      subject: project.subject,
      formatId: project.quote.formatId,
      answers: project.answers,
      contributions: contributions.map((c) => ({
        id: c.id,
        authorName: c.authorName,
        answers: c.answers,
        createdAt: c.createdAt.toISOString(),
      })),
    };
  }


  private async requireByEditKey(editKey: string): Promise<Project> {
    const project = await this.deps.repository.findByEditKey(editKey);
    if (!project) throw AppError.notFound('Проект');
    return project;
  }

  /**
   * "Send me my orders": the links go to WhatsApp on the orders' own phone (sales sends them), so the answer is the
   * same whether or not there are orders — nobody learns anything about a number that is not theirs. One request per
   * number in 10 minutes.
   */
  async requestLinks(phone: string, now = Date.now()): Promise<void> {
    const digits = phoneDigitsOf(phone);
    if (!digits) throw AppError.validation({ phone: 'Номер в формате +7 7XX XXX XX XX' });
    const last = this.linkRequests.get(digits);
    if (last && now - last < 10 * 60_000) return;
    this.linkRequests.set(digits, now);
    if (this.linkRequests.size > 5000) this.linkRequests.delete(this.linkRequests.keys().next().value!);

    const projectIds = await this.deps.queries.projectIdsByPhone(digits, 10);
    if (!projectIds.length) return;
    await this.deps.repository.transaction((tx) => tx.enqueue(createEnvelope('projects.links_requested', { phone: digits, projectIds })));
  }

  private readonly linkRequests = new Map<string, number>();

  private async lock(tx: ProjectTransaction, by: { id: string } | { editKey: string }): Promise<Project> {
    const project = await tx.lock(by);
    if (!project) throw AppError.notFound('Проект');
    return project;
  }

  private async recordChange(tx: ProjectTransaction, project: Project, change: StatusChange): Promise<void> {
    await tx.recordStatusChange(project.id, change);
    await tx.enqueue(
      createEnvelope('projects.status_changed', {
        projectId: project.id,
        productId: project.productId,
        from: change.from,
        to: change.to,
      }),
    );
  }

  private assertOwnerStepsComplete(product: Product, answers: Answers): void {
    const errors: Record<string, string> = {};
    for (const step of ownerSteps(product)) {
      const result = validateStep(step, answers[step.id] ?? {}, 'final');
      if (!result.ok) {
        for (const [path, message] of Object.entries(result.errors)) errors[`${step.id}.${path}`] = message;
      }
    }
    if (Object.keys(errors).length > 0) {
      throw AppError.validation(errors, 'Заполните обязательные поля анкеты перед отправкой');
    }
  }

  private async toView(project: Project): Promise<ProjectView> {
    const [contributions, history, layouts] = await Promise.all([
      this.deps.repository.contributions(project.id),
      this.deps.repository.history(project.id),
      this.deps.repository.layouts(project.id),
    ]);
    return {
      id: project.id,
      productId: project.productId,
      subject: project.subject,
      status: project.status,
      quote: project.quote,
      customer: project.customer,
      answers: project.answers,
      contributions: contributions.map((c) => ({
        id: c.id,
        authorName: c.authorName,
        answers: c.answers,
        createdAt: c.createdAt.toISOString(),
      })),
      draft: project.draft,
      layout: layouts[0] ? toLayoutView(layouts[0]) : null,
      design: { mode: project.designMode, revisionsUsed: project.revisionsUsed, revisionsLimit: this.deps.revisionsLimit },
      canReopen: canReopen(project, layouts.some((l) => l.status === 'approved')),
      inviteKey: project.inviteKey,
      paidAmount: project.paidAmount,
      history: history.map((h) => ({ from: h.from, to: h.to, note: h.note, createdAt: h.createdAt.toISOString() })),
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    };
  }
}

function toLayoutView(layout: Layout): LayoutView {
  return {
    version: layout.version,
    status: layout.status,
    pdfUrl: layout.pdfUrl,
    pages: layout.pages,
    template: layout.template,
    warnings: layout.warnings,
    feedback: layout.feedback,
    createdAt: layout.createdAt.toISOString(),
    decidedAt: layout.decidedAt?.toISOString() ?? null,
  };
}

/** A unique violation on the referral code column (drizzle wraps the driver's error in `cause`). */
function isReferralCodeClash(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === 'object'; e = (e as { cause?: unknown }).cause) {
    const { code, constraint_name: constraint } = e as { code?: string; constraint_name?: string };
    if (code === '23505') return String(constraint ?? '').includes('referral_code');
  }
  return false;
}

/** Kazakhstan numbers as digits with the country code: "8 701 123 45 67", "+7 (701) 123-45-67" → "77011234567". */
function phoneDigitsOf(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 10) d = `7${d}`;
  if (d.length === 11 && d.startsWith('8')) d = `7${d.slice(1)}`;
  return /^7\d{10}$/.test(d) ? d : null;
}
