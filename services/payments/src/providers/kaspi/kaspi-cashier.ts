import { AppError } from '@px/service-kit';
import type { KaspiPosClient, KaspiSession } from './kaspi-pos-client';
import { kaspiPhone } from './kaspi-protocol';

const record = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/**
 * Cashier login of kaspi-pos: init → SMS to the cashier phone → code. Kaspi keeps one session per cashier,
 * so Project X has its own Kaspi Pay cashier account and its own kaspi-pos instance.
 */
export class KaspiCashier {
  constructor(private readonly client: KaspiPosClient) {}

  async requestCode(rawPhone: string): Promise<{ processId: string }> {
    const phone = kaspiPhone(rawPhone);
    if (!phone) throw AppError.validation({ phone: 'Номер кассира Kaspi Pay: мобильный номер Казахстана' });
    const init = record(await this.client.call('/api/auth/init', 'auth', { method: 'POST', session: false }));
    const processId = String(init?.processId ?? record(init?.data)?.processId ?? '');
    if (!processId) throw new AppError('unavailable', 'kaspi-pos не начал вход (нет processId)');
    // Login takes the cashier's number as 10 digits without the country code (77076276967 → 7076276967), unlike
    // invoices (11 digits): with 11 Kaspi answers UserPhoneNumberDoesNotBelongToAnyOperator. Same as DoseWear.
    const sent = await this.client.call('/api/auth/send-phone', 'auth', { json: { phoneNumber: phone.slice(1), processId }, session: false });
    // Kaspi answers 200 with an alarm instead of sending the SMS (old app version, blocked number…): surface it.
    assertNoAlarm(sent);
    return { processId };
  }

  async verify(processId: string, otp: string): Promise<KaspiSession> {
    const raw = await this.client.call('/api/auth/verify-otp', 'auth', { json: { processId, otp }, session: false });
    assertNoAlarm(raw);
    const res = record(raw);
    const view = record(res?.view);
    if (view?.code === 'KPEnterLoginPassword' || view?.code === 'KPMobileCall') {
      throw AppError.conflict(`Kaspi просит подтвердить вход в приложении Kaspi Pay (${String(view.code)}). Подтвердите и повторите`);
    }
    const data = record(res?.data) ?? res;
    const tokenSn = String(data?.tokenSN ?? '');
    const vtokenSecret = String(data?.vtokenSecret ?? '');
    if (!tokenSn || !vtokenSecret) throw AppError.validation({ otp: 'Неверный код из SMS' });
    return {
      tokenSn,
      vtokenSecret,
      profileId: Number(data?.profileId ?? 0),
      orgName: String(data?.orgName ?? ''),
      phone: String(data?.phone ?? ''),
      connectedAt: new Date().toISOString(),
    };
  }

  /** null: kaspi-pos is unreachable, so it is unknown whether the session still works. */
  async active(session: KaspiSession): Promise<boolean | null> {
    try {
      return record(await this.client.call('/api/session/check', 'read', { session }))?.active === true;
    } catch (error) {
      return error instanceof AppError && /истекла/.test(error.message) ? false : null;
    }
  }
}

/**
 * Kaspi reports refusals inside a 200 response: `view.onOpenAlarm.error` ({ code, label }) or a top-level `error`.
 * OldVersionToUpdate means kaspi-pos presents an outdated Kaspi Pay version (APP_VERSION in its .env, see
 * deploy/sidecars.sh) — no SMS is sent to any cashier until it is raised.
 */
export function assertNoAlarm(body: unknown): void {
  const root = record(body);
  const alarm = record(record(record(root?.view)?.onOpenAlarm)?.error) ?? record(root?.error);
  if (!alarm) return;
  const code = String(alarm.code ?? '');
  const label = String(alarm.label ?? alarm.message ?? '').trim();
  if (code === 'OldVersionToUpdate') {
    throw new AppError('unavailable', 'Kaspi не пускает устаревшую версию Kaspi Pay: нужно обновить версию в kaspi-pos (APP_VERSION/APP_BUILD). SMS не отправлено.');
  }
  if (code || label) throw AppError.conflict(`Kaspi: ${label || code}`);
}
