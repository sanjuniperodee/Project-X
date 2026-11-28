'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { cn } from '@/shared/lib/cn';

/**
 * The order button that stays at the bottom of a phone screen once the hero's own button has
 * scrolled away, and steps aside when the closing call to action is on screen.
 */
export function StickyCta({ href, label, note }: { href: string; label: string; note: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const hero = document.getElementById('hero-cta');
    const final = document.getElementById('final-cta');
    if (!hero) return;
    const seen = new Map<Element, boolean>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) seen.set(entry.target, entry.isIntersecting);
      setShown(!seen.get(hero) && !(final && seen.get(final)));
    });
    observer.observe(hero);
    if (final) observer.observe(final);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      aria-hidden={!shown}
      className={cn(
        'fixed inset-x-0 bottom-0 z-40 border-t-2 border-black bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-transform duration-200 lg:hidden',
        shown ? 'translate-y-0' : 'translate-y-full',
      )}
    >
      <div className="flex items-center justify-between gap-4">
        <p className="min-w-0 text-[13px] leading-snug text-muted">{note}</p>
        <Link
          href={href}
          tabIndex={shown ? 0 : -1}
          className="inline-flex h-12 shrink-0 items-center bg-black px-5 text-[15px] font-semibold text-white transition-colors hover:bg-glossy-fuchsia"
        >
          {label}
        </Link>
      </div>
    </div>
  );
}
