'use client';

import type { ProductId } from '@px/contracts';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cn } from '@/shared/lib/cn';
import { rememberReferral } from '@/shared/lib/referral';
import { buttonClass } from '@/shared/ui/button';
import { REFERRAL_OFFER_ID } from './issue-offer';

/**
 * Phone only: a slim bar with the offer once the guest has scrolled into the pages, out of the way again when
 * the offer block itself is on screen. Also keeps the code on the device, so it is still there if the guest
 * looks around the site first and orders later.
 */
export function IssueStickyOffer({
  productId,
  code,
  note,
  label,
  href,
  topId,
}: {
  productId: ProductId;
  code: string;
  note: string;
  label: string;
  href: string;
  /** The element whose leaving the screen shows the bar (the issue's header). */
  topId: string;
}) {
  const [shown, setShown] = useState(false);

  useEffect(() => rememberReferral(productId, code), [productId, code]);

  useEffect(() => {
    const top = document.getElementById(topId);
    const offer = document.getElementById(REFERRAL_OFFER_ID);
    if (!top) return;
    const seen = new Map<Element, boolean>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
      setShown(!seen.get(top) && !(offer && seen.get(offer)));
    });
    observer.observe(top);
    if (offer) observer.observe(offer);
    return () => observer.disconnect();
  }, [topId]);

  return (
    <div
      aria-hidden={!shown}
      inert={!shown}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-bg px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-transform duration-200 lg:hidden',
        shown ? 'translate-y-0' : 'translate-y-full',
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <p className="min-w-0 text-[13px] leading-snug text-muted">{note}</p>
        <Link href={href} className={buttonClass('primary', 'md', 'shrink-0')}>
          {label}
        </Link>
      </div>
    </div>
  );
}
