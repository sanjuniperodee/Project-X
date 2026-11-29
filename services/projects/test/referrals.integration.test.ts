import { Product, type CreatePaymentRequest, type PaymentView, type ProductInput } from '@px/contracts';
import { createEnvelope } from '@px/service-kit';
import { InMemoryEventBus } from '@px/service-kit/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildProjectsApp } from '../src/app';
import { createDatabase, runMigrations } from '../src/infrastructure/db/client';

/** The online issue offers its guests a discount by the issue's code; the new order records who referred it. */
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://px:px@localhost:5432/px_projects_test';

const product = Product.parse({
  id: 'glossy',
  name: 'Test Mag',
  domain: 'test.kz',
  tagline: 'Test',
  deposit: 10_000,
  productionDays: 7,
  formats: [{ id: 'a4-24', name: 'A4', description: 'A4', price: 25_000 }],
  collaboration: { enabled: true, contributorNoun: 'друзья', inviteTitle: 't', inviteDescription: 't' },
  referral: { enabled: true, discount: 3_000 },
  steps: [
    {
      id: 'hero',
      title: 'Hero',
      audience: 'owner',
      fields: [
        { id: 'heroName', type: 'text', label: 'Name', required: true },
        { id: 'heroKind', type: 'text', label: 'Kind' },
      ],
    },
    { id: 'insight', title: 'Insight', audience: 'contributor', fields: [{ id: 'story', type: 'textarea', label: 'Story' }] },
  ],
} satisfies ProductInput);

const payments: CreatePaymentRequest[] = [];
const bus = new InMemoryEventBus();
const database = createDatabase(DATABASE_URL);
let app: Awaited<ReturnType<typeof buildProjectsApp>>;

beforeAll(async () => {
  await database.db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
  await runMigrations(database.db, './drizzle');
  app = await buildProjectsApp({
    db: database.db,
    connectBus: async () => bus,
    catalog: { product: async () => product },
    payments: {
      createPayment: async (request): Promise<PaymentView> => {
        payments.push(request);
        return {
          id: `pay-${payments.length}`,
          projectId: request.projectId,
          kind: request.kind,
          amount: request.amount,
          description: request.description,
          status: 'pending',
          provider: 'test',
          redirectUrl: 'https://pay.test',
          returnUrl: request.returnUrl,
          createdAt: new Date().toISOString(),
          paidAt: null,
        };
      },
    },
    frontendUrl: 'http://localhost:3000',
    logLevel: 'warn',
  });
});

afterAll(async () => {
  await app?.relay.stop();
  await app?.service.app.close();
  await database.close();
});

const http = (method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown) =>
  app.service.app.inject({ method, url, payload: body as object | undefined });

async function settle() {
  for (let round = 0; round < 10; round++) {
    await bus.drain();
    if ((await app.relay.flush()) === 0) return;
  }
}

async function create(phone: string, referralCode?: string) {
  return http('POST', '/projects', {
    productId: 'glossy',
    subject: 'Ерлан',
    selection: { formatId: 'a4-24' },
    customer: { name: 'Динара', phone },
    ...(referralCode === undefined ? {} : { referralCode }),
  });
}

/** Deposit, submit, layout, approval: returns the balance the customer is billed. */
async function payInFull(id: string, editKey: string): Promise<number> {
  await http('PUT', `/projects/${editKey}/steps/hero`, { answers: { heroName: 'Ерлан', heroKind: 'he' } });
  const deposit = await http('POST', `/projects/${editKey}/checkout`, { kind: 'deposit' });
  expect(deposit.statusCode).toBe(200);
  await bus.publish('payments.succeeded', { paymentId: `dep-${id}`, projectId: id, kind: 'deposit', amount: payments.at(-1)!.amount });
  await settle();
  expect((await http('POST', `/projects/${editKey}/submit`)).statusCode).toBe(200);
  await bus.publishEnvelope(
    createEnvelope('layout.generated', {
      projectId: id,
      version: 1,
      pdfUrl: '/api/media/files/x.pdf',
      pages: [{ number: 1, kind: 'cover', widthMm: 210, heightMm: 297, previewUrl: '/api/media/files/x_p001.svg' }],
      template: 'glossy-magazine@1',
      warnings: [],
    }),
  );
  await settle();
  expect((await http('POST', `/projects/${editKey}/layout/approve`, { version: 1 })).statusCode).toBe(200);
  expect((await http('POST', `/projects/${editKey}/checkout`, { kind: 'balance' })).statusCode).toBe(200);
  const balance = payments.at(-1)!;
  expect(balance.kind).toBe('balance');
  await bus.publish('payments.succeeded', { paymentId: `bal-${id}`, projectId: id, kind: 'balance', amount: balance.amount });
  await settle();
  return balance.amount;
}

describe('referral discount', () => {
  it('offers the finished issue’s code to its guests and takes the discount off the referred order’s balance', async () => {
    // The referring issue: Динара made a magazine about Ерлан.
    const createdA = await create('+7 701 234 56 78');
    expect(createdA.statusCode).toBe(201);
    const a = createdA.json() as { id: string; editKey: string; inviteKey: string };
    const code = (await http('GET', `/admin/projects/${a.id}`)).json().referralCode as string;
    expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
    // The code is never the invite key, and the owner's edit key goes nowhere near the issue.
    expect(code).not.toBe(a.inviteKey);

    // Until the issue is printed there is no offer and the code does not work.
    expect((await http('GET', `/invites/${a.inviteKey}/issue`)).json().referral).toBeNull();
    expect((await http('GET', `/projects/referrals/${code}`)).statusCode).toBe(404);
    expect((await create('+7 777 000 11 22', code)).json().error.fields.referralCode).toMatch(/Такого промокода нет/);

    expect(await payInFull(a.id, a.editKey)).toBe(15_000);
    const issue = (await http('GET', `/invites/${a.inviteKey}/issue`)).json();
    expect(issue).toMatchObject({ ready: true, referral: { code, discount: 3_000, from: 'Ерлана' } });
    expect(JSON.stringify(issue)).not.toContain(a.editKey);

    // «Есть промокод?» — typed by hand, in lower case with a dash.
    const typed = `${code.slice(0, 3).toLowerCase()}-${code.slice(3)}`;
    const offer = await http('GET', `/projects/referrals/${typed}`);
    expect(offer.statusCode).toBe(200);
    expect(offer.json()).toEqual({ code, discount: 3_000, from: 'Ерлана' });
    expect((await http('GET', '/projects/referrals/ZZZZZZ')).statusCode).toBe(404);

    // Her own code does not work for Динара, whatever way she writes the number.
    const own = await create('8 (701) 234-56-78', code);
    expect(own.statusCode).toBe(422);
    expect(own.json().error.fields.referralCode).toMatch(/вашего же журнала/);
    expect((await create('+7 777 000 11 22', 'ZZZZZZ')).statusCode).toBe(422);

    // A guest orders with the code: the deposit stays whole, the balance is 3 000 ₸ less.
    const createdB = await create('+7 777 000 11 22', typed);
    expect(createdB.statusCode).toBe(201);
    const b = createdB.json() as { id: string; editKey: string };
    const view = (await http('GET', `/projects/${b.editKey}`)).json();
    expect(view.quote).toMatchObject({ discount: 3_000, total: 22_000, deposit: 10_000, balance: 12_000 });
    expect(await payInFull(b.id, b.editKey)).toBe(12_000);
    expect(payments.filter((p) => p.projectId === b.id).map((p) => [p.kind, p.amount])).toEqual([
      ['deposit', 10_000],
      ['balance', 12_000],
    ]);
    expect((await http('GET', `/projects/${b.editKey}`)).json()).toMatchObject({ status: 'paid', paidAmount: 22_000 });

    // The studio sees who referred the order; the referrer has nobody above it.
    const adminB = (await http('GET', `/admin/projects/${b.id}`)).json();
    expect(adminB.referredBy).toEqual({ id: a.id, subject: 'Ерлан' });
    expect(adminB.referralCode).not.toBe(code);
    expect(adminB.history[0].note).toBe('Заказ создан по рекомендации: Ерлан');
    const list = (await http('GET', '/admin/projects?sort=created')).json().items as Array<{ id: string; total: number; referredBy: unknown }>;
    expect(list.find((item) => item.id === b.id)).toMatchObject({ total: 22_000, referredBy: { id: a.id, subject: 'Ерлан' } });
    expect(list.find((item) => item.id === a.id)?.referredBy).toBeNull();

    // An order without a code (or with an empty field) pays the full price.
    const plain = await create('+7 705 111 22 33', '  ');
    expect(plain.statusCode).toBe(201);
    expect((await http('GET', `/projects/${plain.json().editKey}`)).json().quote).toMatchObject({ total: 25_000, balance: 15_000 });
  });
});
