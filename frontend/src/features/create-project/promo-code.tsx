'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { normalizeReferralCode, type ProductId, type ReferralOffer } from '@px/contracts';
import { referralGiftLine } from '@/features/referral/issue-offer';
import { browserApi } from '@/shared/api/browser';
import { ApiError } from '@/shared/api/core';
import { forgetReferral, recallReferral, rememberReferral } from '@/shared/lib/referral';
import { Button } from '@/shared/ui/button';
import { describedBy, FieldShell, Input } from '@/shared/ui/form';

const UNKNOWN = 'Такого промокода нет — проверьте буквы и цифры';

/**
 * «Есть промокод?» under the order total. The code comes from the issue's link (checked on the server),
 * from this device (a guest who looked around first) or is typed by hand. The discount itself is computed
 * by calculateQuote — this only decides whether there is a valid offer.
 */
export function PromoCode({
  productId,
  initial,
  offer,
  onOffer,
}: {
  productId: ProductId;
  /**
   * The link's `?ref=` (its offer when it is valid, the raw code either way), or a code the server refused at the
   * order with its reason (e.g. the customer's own issue): the form remounts this with a new `key` then.
   */
  initial: { offer: ReferralOffer | null; code: string | null; error?: string };
  offer: ReferralOffer | null;
  onOffer: (offer: ReferralOffer | null) => void;
}) {
  const id = useId();
  const refused = Boolean(initial.code && !initial.offer);
  const [open, setOpen] = useState(refused);
  const [input, setInput] = useState(refused ? initial.code! : '');
  const [error, setError] = useState<string | null>(refused ? (initial.error ?? UNKNOWN) : null);
  const [checking, setChecking] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (initial.offer) {
      rememberReferral(productId, initial.offer.code);
      onOffer(initial.offer);
      return;
    }
    if (initial.code) return;
    const kept = recallReferral(productId);
    if (!kept) return;
    browserApi
      .referralOffer(kept)
      .then(onOffer)
      .catch(() => forgetReferral(productId));
  }, [initial, productId, onOffer]);

  async function apply() {
    const code = normalizeReferralCode(input);
    if (!code) {
      setError(UNKNOWN);
      return;
    }
    setChecking(true);
    try {
      const found = await browserApi.referralOffer(code);
      rememberReferral(productId, found.code);
      setError(null);
      setOpen(false);
      onOffer(found);
    } catch (e) {
      setError(e instanceof ApiError && e.isNotFound ? UNKNOWN : 'Не получилось проверить код. Попробуйте ещё раз.');
    } finally {
      setChecking(false);
    }
  }

  if (offer) {
    return (
      <div className="mt-5 flex items-start justify-between gap-3 rounded-control border border-line p-3 text-sm leading-relaxed">
        <p>
          <span className="font-semibold">{referralGiftLine(offer)}</span>
          <span className="block text-muted">
            Промокод <span className="tracking-wider">{offer.code}</span> · вычтем из оплаты после макета
          </span>
        </p>
        <button
          type="button"
          className="shrink-0 text-muted underline underline-offset-4 hover:text-ink"
          onClick={() => {
            forgetReferral(productId);
            onOffer(null);
          }}
        >
          Убрать
        </button>
      </div>
    );
  }

  if (!open) {
    return (
      <button type="button" className="mt-5 text-sm underline underline-offset-4" onClick={() => setOpen(true)}>
        Есть промокод?
      </button>
    );
  }

  const fieldId = `${id}-code`;
  return (
    <div className="mt-5">
      <FieldShell id={fieldId} label="Промокод" error={error ?? undefined} required>
        <div className="flex gap-2">
          <Input
            id={fieldId}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              // Enter checks the code instead of placing the order.
              if (e.key === 'Enter') {
                e.preventDefault();
                void apply();
              }
            }}
            placeholder="K7MP3Q"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={32}
            className="uppercase"
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy(fieldId, undefined, error ?? undefined)}
          />
          <Button variant="secondary" onClick={() => void apply()} loading={checking} className="h-12 shrink-0">
            Применить
          </Button>
        </div>
      </FieldShell>
    </div>
  );
}
