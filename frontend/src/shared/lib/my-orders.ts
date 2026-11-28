import type { ProductId, ProjectStatus } from '@px/contracts';

/** An order this browser opened: enough to list it and send the customer back where they stopped. */
export interface RememberedOrder {
  editKey: string;
  productId: ProductId;
  productName: string;
  subject: string;
  /** The workspace, absolute: brands live on different hosts. */
  url: string;
  status: ProjectStatus;
  /** Questionnaire sections filled in, of `total`, and the one to continue with. */
  done: number;
  total: number;
  resumeTitle: string | null;
  /** The chosen style (value) and the hero's name: the list draws the cover from them. */
  style: string | null;
  heroName: string | null;
  visitedAt: string;
}

const KEY = 'px:my-orders';
const EVENT = 'px:my-orders';
const LIMIT = 30;

export function rememberedOrders(): RememberedOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as RememberedOrder[];
    return Array.isArray(list) ? list.filter((o) => o && typeof o.editKey === 'string') : [];
  } catch {
    return [];
  }
}

function store(list: RememberedOrder[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, LIMIT)));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Storage blocked (private mode): the list simply stays empty; the phone recovery still works.
  }
}

/** Adds or refreshes an order, newest visit first. */
export function rememberOrder(order: RememberedOrder) {
  const rest = rememberedOrders().filter((o) => o.editKey !== order.editKey);
  store([order, ...rest]);
}

export function forgetOrder(editKey: string) {
  store(rememberedOrders().filter((o) => o.editKey !== editKey));
}

/** For useSyncExternalStore: the list changes in this tab (event) or in another one (storage). */
export function subscribeOrders(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** Snapshot for useSyncExternalStore: the raw string, so equal lists are equal snapshots. */
export const ordersSnapshot = () => {
  try {
    return localStorage.getItem(KEY) ?? '[]';
  } catch {
    return '[]';
  }
};
