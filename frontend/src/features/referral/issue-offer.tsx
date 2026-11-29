import { formatTenge, type ReferralOffer } from '@px/contracts';
import { ButtonLink } from '@/shared/ui/button';

export const REFERRAL_OFFER_ID = 'referral-offer';

/** «Скидка 3 000 ₸ — подарок от Айгерим». */
export function referralGiftLine(offer: Pick<ReferralOffer, 'discount' | 'from'>): string {
  return `Скидка ${formatTenge(offer.discount)} — подарок от ${offer.from}`;
}

/**
 * The closing block of an online issue: the guest has just leafed through it, and may make one for their own
 * person with the discount this issue gives. Calm on purpose: one offer, one button, the code already in the link.
 */
export function IssueReferralOffer({ offer, title, cta, href }: { offer: ReferralOffer; title: string; cta: string; href: string }) {
  return (
    <section
      id={REFERRAL_OFFER_ID}
      aria-labelledby={`${REFERRAL_OFFER_ID}-title`}
      className="mt-14 grid gap-6 rounded-card border-2 border-ink p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-10"
    >
      <div className="max-w-[56ch]">
        <p className="inline-block rounded-control bg-accent px-3 py-1.5 text-sm font-semibold text-accent-ink">{referralGiftLine(offer)}</p>
        <h2 id={`${REFERRAL_OFFER_ID}-title`} className="mt-4 font-display text-3xl leading-tight font-semibold sm:text-4xl">
          {title}
        </h2>
        <p className="mt-3 leading-relaxed text-muted">
          Вы отвечаете на вопросы, друзья добавляют истории, мы верстаем и печатаем. Скидка вычитается из оплаты после
          согласования макета.
        </p>
      </div>
      <div className="flex flex-col items-start gap-2.5 lg:items-end">
        <ButtonLink href={href} size="lg">
          {cta}
        </ButtonLink>
        <p className="text-sm text-muted">
          Промокод <span className="font-semibold tracking-wider text-ink">{offer.code}</span> подставится сам
        </p>
      </div>
    </section>
  );
}
