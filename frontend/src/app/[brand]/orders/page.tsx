import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { findBrand } from '@/brands';
import { MyOrders } from '@/features/my-orders/my-orders';
import { getBrandLinks } from '@/shared/lib/brand-server';
import { Container } from '@/shared/ui/container';

export const metadata: Metadata = { title: 'Мои заказы', robots: { index: false, follow: false } };

export default async function OrdersPage({ params }: { params: Promise<{ brand: string }> }) {
  const brand = findBrand((await params).brand);
  if (!brand) notFound();
  const links = await getBrandLinks(brand.id);
  return (
    <Container wide className="py-10 lg:py-14">
      <header className="mb-8 max-w-2xl sm:mb-10">
        <h1 className="font-display text-3xl leading-tight font-semibold sm:text-5xl">Мои заказы</h1>
        <p className="mt-3 text-lg leading-relaxed text-muted">Демо, анкеты и макеты — продолжайте с того места, где остановились.</p>
      </header>
      <MyOrders createHref={links.href('/create')} />
    </Container>
  );
}
