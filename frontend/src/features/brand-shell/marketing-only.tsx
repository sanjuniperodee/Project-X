'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/**
 * The landing's navigation and "order one" button: not inside an order's workspace, where the customer already
 * ordered and a second CTA only distracts (or leads to a duplicate order).
 */
export function MarketingOnly({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  return /\/p\/[^/]+/.test(pathname) ? null : <>{children}</>;
}
