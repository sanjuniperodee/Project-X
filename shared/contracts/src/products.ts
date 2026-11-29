import { z } from 'zod';
import { WizardStep, type Field } from './fields';
import { Tenge } from './money';

export const ProductId = z.enum(['glossy', 'shezhire', 'boardgame']);
export type ProductId = z.infer<typeof ProductId>;
export const PRODUCT_IDS = ProductId.options;

const Slug = z.string().regex(/^[a-z0-9-]+$/);

/** A printable format the customer chooses (defines the base price). */
export const ProductFormat = z.object({
  id: Slug,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Full price including the deposit. */
  price: Tenge,
  specs: z.array(z.string()).default([]),
  recommended: z.boolean().default(false),
});
export type ProductFormat = z.infer<typeof ProductFormat>;

/** Volume price of an extra: from `minQuantity` pieces every piece costs `unitPrice`. */
export const ExtraPriceTier = z.object({
  minQuantity: z.number().int().min(2),
  unitPrice: Tenge,
});
export type ExtraPriceTier = z.infer<typeof ExtraPriceTier>;

/** Paid add-on, e.g. extra copies for guests or a framed canvas. */
export const ProductExtra = z.object({
  id: Slug,
  name: z.string().min(1),
  description: z.string().min(1),
  unitPrice: Tenge,
  maxQuantity: z.number().int().positive().default(1),
  /** Volume prices (see extraUnitPrice): the highest tier the quantity reaches wins. */
  priceTiers: z.array(ExtraPriceTier).optional(),
  /** Express production: days from the approved layout to delivery when this extra is in the order. */
  productionDays: z.number().int().positive().optional(),
});
export type ProductExtra = z.infer<typeof ProductExtra>;

export const Collaboration = z.object({
  enabled: z.boolean(),
  /** What invited people are called in the UI: "друзья", "родные", "коллеги". */
  contributorNoun: z.string().min(1),
  inviteTitle: z.string().min(1),
  inviteDescription: z.string().min(1),
});
export type Collaboration = z.infer<typeof Collaboration>;

/**
 * «Сделать такой же своему человеку»: the online issue (the QR on the back cover) offers its guests a discount
 * by the issue's referral code. The discount comes off the balance after the layout, never off the deposit.
 */
export const Referral = z.object({
  enabled: z.boolean(),
  discount: Tenge.positive(),
});
export type Referral = z.infer<typeof Referral>;

/** What the workspace offers next to the balance payment, once the layout is approved (see balanceUpsell). */
export const BalanceUpsell = z.object({
  /** Extra offered one per friend who wrote in the issue (the guest copy): the quantity starts at their number. */
  perContributor: Slug.optional(),
  /** Yes/no extras offered when the order has none yet (the gift box). */
  toggles: z.array(Slug).default([]),
});
export type BalanceUpsell = z.infer<typeof BalanceUpsell>;

/** The card after the order goes to print: film the moment the hero opens the gift, send it to the studio. */
export const ReactionVideo = z.object({
  /** The gift in the accusative, as in «откроет журнал». */
  gift: z.string().min(1),
  /** What the customer gets for the video. */
  offer: z.string().min(1),
});
export type ReactionVideo = z.infer<typeof ReactionVideo>;

export const Product = z
  .object({
    id: ProductId,
    name: z.string().min(1),
    domain: z.string().min(1),
    tagline: z.string().min(1),
    deposit: Tenge,
    /** Days from approved layout to delivery, shown to customers. */
    productionDays: z.number().int().positive(),
    formats: z.array(ProductFormat).min(1),
    extras: z.array(ProductExtra).default([]),
    steps: z.array(WizardStep).min(1),
    collaboration: Collaboration,
    /** Discount by a referral code from an issue; off when absent. */
    referral: Referral.optional(),

    /** Express production is offered automatically when the event date needs it (an extra with productionDays). */
    balanceUpsell: BalanceUpsell.optional(),
    reactionVideo: ReactionVideo.optional(),
    b2b: z
      .object({
        priceFrom: Tenge,
        description: z.string().min(1),
      })
      .optional(),
  })
  .superRefine((product, ctx) => {
    for (const format of product.formats) {
      if (format.price < product.deposit) {
        ctx.addIssue({
          code: 'custom',
          path: ['formats', format.id],
          message: 'Format price must be at least the deposit',
        });
      }
    }
    const extraIds = new Set(product.extras.map((e) => e.id));
    const upsell = product.balanceUpsell;
    for (const id of [...(upsell?.perContributor ? [upsell.perContributor] : []), ...(upsell?.toggles ?? [])]) {
      if (!extraIds.has(id)) ctx.addIssue({ code: 'custom', path: ['balanceUpsell', id], message: 'Unknown extra' });
    }
    for (const extra of product.extras) {
      for (const tier of extra.priceTiers ?? []) {
        if (tier.minQuantity > extra.maxQuantity || tier.unitPrice >= extra.unitPrice) {
          ctx.addIssue({
            code: 'custom',
            path: ['extras', extra.id, 'priceTiers'],
            message: 'A volume price must be reachable and cheaper than the base price',
          });
        }
      }
    }
    const stepIds = new Set<string>();
    for (const step of product.steps) {
      if (stepIds.has(step.id)) {
        ctx.addIssue({ code: 'custom', path: ['steps', step.id], message: 'Duplicate step id' });
      }
      stepIds.add(step.id);
    }
    if (product.collaboration.enabled && !product.steps.some((s) => s.audience === 'contributor')) {
      ctx.addIssue({
        code: 'custom',
        path: ['collaboration'],
        message: 'Collaboration is enabled but no contributor steps are defined',
      });
    }
  });
export type Product = z.infer<typeof Product>;
export type ProductInput = z.input<typeof Product>;

/** Compact product card for listings. */
export const ProductSummary = z.object({
  id: ProductId,
  name: z.string(),
  domain: z.string(),
  tagline: z.string(),
  deposit: Tenge,
  priceFrom: Tenge,
  priceTo: Tenge,
});
export type ProductSummary = z.infer<typeof ProductSummary>;

export function toProductSummary(p: Product): ProductSummary {
  const prices = p.formats.map((f) => f.price);
  return {
    id: p.id,
    name: p.name,
    domain: p.domain,
    tagline: p.tagline,
    deposit: p.deposit,
    priceFrom: Math.min(...prices),
    priceTo: Math.max(...prices),
  };
}

export function ownerSteps(product: Pick<Product, 'steps'>) {
  return product.steps.filter((s) => s.audience === 'owner');
}

export function contributorSteps(product: Pick<Product, 'steps'>) {
  return product.steps.filter((s) => s.audience === 'contributor');
}

export const isIssueStyle = (field: Field): boolean =>
  (field.type === 'choice' || field.type === 'select') && field.role === 'issueStyle';

/**
 * The product's style question (role `issueStyle`): the first thing the customer picks, before the questionnaire.
 * Undefined for products without one.
 */
export function issueStyleField(product: Pick<Product, 'steps'>) {
  for (const step of ownerSteps(product)) {
    const field = step.fields.find(isIssueStyle);
    if (field && (field.type === 'choice' || field.type === 'select')) return { step, field };
  }
  return undefined;
}

/** The chosen style value, or undefined while it is not chosen (or the product has no style question). */
export function issueStyleOf(product: Pick<Product, 'steps'>, answers: Record<string, Record<string, unknown> | undefined>): string | undefined {
  const target = issueStyleField(product);
  if (!target) return undefined;
  const raw = answers[target.step.id]?.[target.field.id];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' && target.field.options.some((o) => o.value === value) ? value : undefined;
}

/**
 * The tone of the texts the customer chose (the owner-step choice/select field with role `textTone`),
 * as the option the customer saw: label and description. Undefined when the product has no such
 * question or it was left empty.
 */
export function textToneOf(
  product: Pick<Product, 'steps'>,
  answers: Record<string, Record<string, unknown> | undefined>,
): { label: string; description: string } | undefined {
  for (const step of ownerSteps(product)) {
    for (const field of step.fields) {
      if ((field.type !== 'choice' && field.type !== 'select') || field.role !== 'textTone') continue;
      const raw = answers[step.id]?.[field.id];
      const value = Array.isArray(raw) ? raw[0] : raw;
      const option = field.options.find((o) => o.value === value);
      if (option) return { label: option.label, description: option.description ?? '' };
    }
  }
  return undefined;
}
