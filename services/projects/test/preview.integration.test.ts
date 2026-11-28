import { Product, type CreatePaymentRequest, type PaymentView, type ProductInput } from '@px/contracts';
import { InMemoryEventBus } from '@px/service-kit/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { buildProjectsApp } from '../src/app';
import type { LayoutPreviewPagesRequest } from '@px/contracts';
import { createDatabase, runMigrations } from '../src/infrastructure/db/client';

const DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://px:px@localhost:5432/px_projects_test';

const product = Product.parse({
  id: 'glossy',
  name: 'Test Mag',
  domain: 'test.kz',
  tagline: 'Test',
  deposit: 10_000,
  productionDays: 7,
  formats: [{ id: 'basic', name: 'Basic', description: 'Basic', price: 25_000 }],
  extras: [{ id: 'copy', name: 'Copy', description: 'Copy', unitPrice: 5_000, maxQuantity: 3 }],
  collaboration: { enabled: true, contributorNoun: 'друзья', inviteTitle: 't', inviteDescription: 't' },
  steps: [
    {
      id: 'hero',
      title: 'Hero',
      audience: 'owner',
      fields: [
        { id: 'name', type: 'text', label: 'Name', required: true },
        { id: 'party', type: 'date', label: 'Party', role: 'eventDate' },
      ],
    },
    {
      id: 'insight',
      title: 'Insight',
      audience: 'contributor',
      fields: [{ id: 'story', type: 'textarea', label: 'Story', required: true }],
    },
  ],
} satisfies ProductInput);

/** Same product with a demo question: before the deposit it shows the first pages. */
const withDemo = Product.parse({
  ...product,
  steps: product.steps.map((s) => (s.id === 'hero' ? { ...s, fields: s.fields.map((f) => (f.id === 'name' ? { ...f, demo: true } : f)) } : s)),
});
let current: Product = product;

const payments: CreatePaymentRequest[] = [];
const bus = new InMemoryEventBus();
const database = createDatabase(DATABASE_URL);
let app: Awaited<ReturnType<typeof buildProjectsApp>>;
const renders: LayoutPreviewPagesRequest[] = [];
let fillerPages = 0;

beforeAll(async () => {
  await database.db.execute(sql`drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;`);
  await runMigrations(database.db, './drizzle');
  app = await buildProjectsApp({
    db: database.db,
    connectBus: async () => bus,
    catalog: { product: async () => current },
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
          redirectUrl: `https://pay.test/${payments.length}`,
          returnUrl: request.returnUrl,
          createdAt: new Date().toISOString(),
          paidAt: null,
        };
      },
    },
    frontendUrl: 'http://localhost:3000',
    layout: {
      previewPages: async (request: LayoutPreviewPagesRequest) => {
        renders.push(request);
        return {
          pages: [{ number: 1, kind: 'cover', widthMm: 210, heightMm: 297, previewUrl: '/api/media/files/preview_x_p001.svg' }],
          warnings: fillerPages ? ['Не хватает материалов на 3 страницы', 'Нет фото для разворотов «Фотосессии»: добавьте 6–10 фото'] : [],
          fillerPages,
        };
      },
    },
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

it('shows the issue from the current answers between the deposit and the submit', async () => {
  const created = (
    await http('POST', '/projects', {
      productId: 'glossy',
      subject: 'Айгерим',
      selection: { formatId: 'basic', extras: {} },
      customer: { name: 'Динара', phone: '+7 701 234 56 78' },
    })
  ).json();
  const { editKey, id } = created;

  const early = await http('POST', `/projects/${editKey}/preview`);
  expect(early.statusCode).toBe(409);
  expect(early.json().error.message).toBe('Внесите предоплату, чтобы увидеть превью номера');

  await bus.publish('payments.succeeded', { paymentId: 'pay-1', projectId: id, kind: 'deposit', amount: 10_000 });
  await app.relay.flush();
  await bus.drain();
  await http('PUT', `/projects/${editKey}/steps/hero`, { answers: { name: 'Айгерим' } });

  const first = await http('POST', `/projects/${editKey}/preview`);
  expect(first.statusCode).toBe(200);
  expect(first.json().pages).toHaveLength(1);
  expect(renders).toHaveLength(1);
  expect(renders[0]!.draft.sections).toEqual([{ heading: 'Hero', body: 'Name: Айгерим' }]);

  // Unchanged answers: the same preview, no second render.
  await http('POST', `/projects/${editKey}/preview`);
  expect(renders).toHaveLength(1);

  await http('PUT', `/projects/${editKey}/steps/hero`, { answers: { name: 'Айгерим Сапарова' } });
  await http('POST', `/projects/${editKey}/preview`);
  expect(renders).toHaveLength(2);
  expect(renders[1]!.draft.sections[0]!.body).toBe('Name: Айгерим Сапарова');

  // Minimum content: while the layout still needs filler pages the materials cannot be sent.
  fillerPages = 3;
  await http('PUT', `/projects/${editKey}/steps/hero`, { answers: { name: 'Айгерим Сапарова-Ким' } });
  const blocked = await http('POST', `/projects/${editKey}/submit`);
  expect(blocked.statusCode).toBe(409);
  expect(blocked.json().error.message).toBe(
    'Пока материала не хватает на 3 страницы — без этого в номере останутся пустые страницы. Добавьте: Нет фото для разворотов «Фотосессии»: добавьте 6–10 фото.',
  );
  fillerPages = 0;
  await http('PUT', `/projects/${editKey}/steps/hero`, { answers: { name: 'Айгерим Сапарова' } });

  await http('POST', `/projects/${editKey}/submit`);
  const late = await http('POST', `/projects/${editKey}/preview`);
  expect(late.statusCode).toBe(409);

  // Once after the submit the customer may take the questionnaire back.
  expect((await http('GET', `/projects/${editKey}`)).json()).toMatchObject({ status: 'in_design', canReopen: true });
  const back = await http('POST', `/projects/${editKey}/reopen`);
  expect(back.statusCode).toBe(200);
  expect(back.json()).toMatchObject({ status: 'deposit_paid', canReopen: false, draft: null });
  expect((await http('PUT', `/projects/${editKey}/steps/hero`, { answers: { name: 'Айгерим С.' } })).statusCode).toBe(200);
  expect((await http('POST', `/projects/${editKey}/submit`)).json().status).toBe('in_design');
  const again = await http('POST', `/projects/${editKey}/reopen`);
  expect(again.statusCode).toBe(409);
  expect(again.json().error.message).toMatch(/только один раз/);
});

it('before the deposit shows a demo once the demo questions are answered', async () => {
  current = withDemo;
  try {
    const { editKey } = (
      await http('POST', '/projects', {
        productId: 'glossy',
        subject: 'Асель',
        selection: { formatId: 'basic', extras: {} },
        customer: { name: 'Динара', phone: '+7 701 234 56 79' },
      })
    ).json();
    const empty = await http('POST', `/projects/${editKey}/preview`);
    expect(empty.statusCode).toBe(409);
    expect(empty.json().error.message).toBe('Ответьте на демо-вопросы — и мы соберём первые страницы номера');

    await http('PUT', `/projects/${editKey}/steps/hero`, { answers: { name: 'Асель' } });
    const demo = await http('POST', `/projects/${editKey}/preview`);
    expect(demo.statusCode).toBe(200);
    expect(demo.json()).toMatchObject({ demo: true, totalPages: 1, fillerPages: 0, warnings: [] });
    expect(demo.json().pages).toHaveLength(1);
  } finally {
    current = product;
  }
});
