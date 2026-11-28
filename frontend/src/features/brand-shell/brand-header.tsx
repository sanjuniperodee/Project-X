import Link from 'next/link';
import type { BrandDefinition } from '@/brands';
import { Container } from '@/shared/ui/container';
import { MarketingOnly } from './marketing-only';

export function BrandHeader({ brand, href }: { brand: BrandDefinition; href: (path: string) => string }) {
  const home = href('/');
  return (
    <header className={brand.chrome.header}>
      <Container wide className="flex h-16 items-center justify-between gap-6 sm:h-20">
        <Link href={home} aria-label={`${brand.name}, на главную`} className="shrink-0">
          <brand.Logo />
        </Link>
        <MarketingOnly>
        {brand.nav && (
          <nav aria-label="Разделы" className="hidden items-center gap-7 text-[15px] lg:flex">
            {brand.nav.map((item) => (
              <Link key={item.anchor} href={`${home}#${item.anchor}`} className="underline-offset-4 hover:underline">
                {item.label}
              </Link>
            ))}
          </nav>
        )}
        <Link
          href={href('/create')}
          className="inline-flex h-11 shrink-0 items-center border-2 border-current px-5 text-[15px] font-semibold whitespace-nowrap transition-colors hover:bg-ink hover:text-bg"
        >
          {brand.cta}
        </Link>
        </MarketingOnly>
      </Container>
    </header>
  );
}
