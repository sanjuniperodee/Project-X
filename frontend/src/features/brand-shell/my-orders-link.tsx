'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { ordersSnapshot, subscribeOrders } from '@/shared/lib/my-orders';

/** "My orders" in the header, once this browser opened an order. An icon on phones next to the order button. */
export function MyOrdersLink({ href }: { href: string }) {
  const has = useSyncExternalStore(subscribeOrders, () => ordersSnapshot() !== '[]', () => false);
  if (!has) return null;
  return (
    <Link href={href} aria-label="Мои заказы" className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 px-1 text-[15px] underline-offset-4 hover:underline sm:px-2">
      <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 7h12l-1 13H7L6 7Z" />
        <path d="M9 7a3 3 0 0 1 6 0" />
      </svg>
      <span className="hidden sm:inline">Мои заказы</span>
    </Link>
  );
}
