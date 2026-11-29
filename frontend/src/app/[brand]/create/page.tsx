import { notFound } from 'next/navigation';
import { normalizeReferralCode } from '@px/contracts';
import { findBrand } from '@/brands';
import { CreateProjectForm } from '@/features/create-project/create-project-form';
import { api } from '@/shared/api/server';
import { Container } from '@/shared/ui/container';

export default async function CreatePage({
  params,
  searchParams,
}: {
  params: Promise<{ brand: string }>;
  searchParams: Promise<{ ref?: string | string[] }>;
}) {
  const brand = findBrand((await params).brand);
  if (!brand) notFound();
  const { ref } = await searchParams;
  // A referral code from an online issue («?ref=K7MP3Q»): checked here so the price shows the discount right away.
  const code = typeof ref === 'string' ? normalizeReferralCode(ref) : null;
  const [product, offer] = await Promise.all([
    api.product(brand.id),
    code ? api.referralOffer(code).catch(() => null) : null,
  ]);
  const { subjectLabel, subjectPlaceholder, subjectHint } = brand.copy;

  return (
    <Container wide className="py-10 lg:py-16">
      <header className="mb-12 max-w-2xl">
        <h1 className="font-display text-5xl leading-none font-semibold lg:text-6xl">{brand.copy.createTitle}</h1>
        <p className="mt-5 text-lg leading-relaxed text-muted">{brand.copy.createLead}</p>
      </header>
      <CreateProjectForm
        product={product}
        copy={{ subjectLabel, subjectPlaceholder, subjectHint }}
        referral={{ offer, code: typeof ref === 'string' ? ref : null }}
      />
    </Container>
  );
}
