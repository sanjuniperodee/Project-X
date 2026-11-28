'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { ProductId, ProjectPreview, ProjectView } from '@px/contracts';
import { browserApi } from '@/shared/api/browser';
import { ApiError } from '@/shared/api/core';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/button';
import { Notice } from '@/shared/ui/notice';
import { LayoutPages } from './layout-pages';

const READ_AS_SPREADS: Record<ProductId, boolean> = { glossy: true, shezhire: true, boardgame: false };
const NOUN: Record<ProductId, string> = { glossy: 'номера', shezhire: 'книги', boardgame: 'игры' };

/**
 * The issue built from the customer's own answers, before they send the materials: what they fill in is what they
 * see. Before the deposit — what it will be and how to unlock it.
 */
export function IssuePreview({
  editKey,
  project,
  after,
  demoAvailable = true,
  demoBlocker = null,
}: {
  editKey: string;
  project: ProjectView;
  /** Under the pages once they are shown. */
  after?: ReactNode;
  /** The product has demo questions: before the deposit the preview is a demo; otherwise it waits for the deposit. */
  demoAvailable?: boolean;
  /** What the demo still needs before it is worth building (the cover portrait); null when it is ready. */
  demoBlocker?: string | null;
}) {
  const [preview, setPreview] = useState<ProjectPreview | null>(null);
  const [basis, setBasis] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPages, setShowPages] = useState(false);
  const started = useRef(false);
  const noun = NOUN[project.productId];

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const at = project.updatedAt;
    try {
      const next = await browserApi.preview(editKey);
      setPreview(next);
      setBasis(at);
      // The demo is the moment: bring it into view.
      if (next.demo) window.requestAnimationFrame(() => document.getElementById('demo-result')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Превью не собралось. Попробуйте ещё раз через минуту.');
    } finally {
      setLoading(false);
    }
  }, [editKey, project.updatedAt]);

  // The first preview builds by itself as soon as the deposit is in.
  useEffect(() => {
    if (project.status !== 'deposit_paid' || started.current) return;
    started.current = true;
    void load();
  }, [project.status, load]);

  // Before the deposit: a demo — the best pages from the demo answers.
  const demo = project.status === 'draft';
  const outdated = preview && basis !== project.updatedAt;

  if (demo && !demoAvailable) {
    return (
      <section aria-labelledby="preview-title" className="rounded-card border border-dashed border-line bg-surface p-6">
        <h2 id="preview-title" className="font-display text-2xl font-semibold">
          Превью {noun}
        </h2>
        <p className="mt-2 max-w-[62ch] leading-relaxed text-muted">
          После предоплаты здесь появятся страницы из ваших ответов и фото — их можно листать, пока заполняете анкету.
        </p>
      </section>
    );
  }
  if (demo) {
    return (
      <DemoResult
        noun={noun}
        productId={project.productId}
        preview={preview}
        outdated={Boolean(outdated)}
        loading={loading}
        error={error}
        onBuild={() => void load()}
        blocker={demoBlocker}
        after={after}
      />
    );
  }
  return (
    <section aria-labelledby="preview-title" className="rounded-card border border-line bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 id="preview-title" className="font-display text-2xl font-semibold">
            Превью {noun}
          </h2>
          <p className="mt-1 max-w-[62ch] leading-relaxed text-muted">
            Страницы из ваших ответов и фото — как есть. После отправки в работу тексты отредактируют, а макет пришлём на согласование.
          </p>
        </div>
        <Button variant={outdated ? 'primary' : 'secondary'} loading={loading} onClick={() => void load()}>
          {preview ? (outdated ? 'Обновить — есть изменения' : 'Обновить') : 'Показать превью'}
        </Button>
      </div>
      {error && (
        <div className="mt-4">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}
      {loading && !preview && <p className="mt-6 text-muted">Собираем страницы из ваших ответов… обычно это несколько секунд.</p>}
      {preview && preview.warnings.length > 0 && (
        <div className="mt-5">
          <Notice
            tone={preview.fillerPages > 0 ? 'danger' : 'info'}
            title={
              preview.fillerPages > 0
                ? `Отправить пока нельзя: не хватает материала на ${preview.fillerPages} стр. — иначе останутся пустые страницы`
                : `Чтобы ${noun === 'игры' ? 'игра получилась' : noun === 'книги' ? 'книга получилась' : 'номер получился'} насыщеннее`
            }
          >
            <ul className="list-disc space-y-1 pl-5">
              {preview.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Notice>
        </div>
      )}
      {preview && (
        <>
          {/* On phones the pages fold away: they are a long scroll between the last question and the send button. */}
          <Button variant="secondary" className="mt-5 w-full lg:hidden" aria-expanded={showPages} onClick={() => setShowPages((v) => !v)}>
            {showPages ? 'Свернуть страницы' : `Листать страницы (${preview.pages.length})`}
          </Button>
          <div className={cn('mt-6', !showPages && 'hidden lg:block')}>
            <LayoutPages pages={preview.pages} spreads={READ_AS_SPREADS[project.productId]} />
          </div>
          {after && <div className="mt-6">{after}</div>}
        </>
      )}
    </section>
  );
}

/**
 * The demo: a big "build my issue" moment, then the customer's own magazine in 3D (their cover, their words), the
 * locked rest of the issue and one way on — the deposit.
 */
function DemoResult({
  noun,
  productId,
  preview,
  outdated,
  loading,
  error,
  onBuild,
  blocker,
  after,
}: {
  blocker: string | null;
  noun: string;
  productId: ProductId;
  preview: ProjectPreview | null;
  outdated: boolean;
  loading: boolean;
  error: string | null;
  onBuild: () => void;
  after?: ReactNode;
}) {
  const locked = preview?.totalPages ? Math.max(0, preview.totalPages - preview.pages.length) : 0;
  return (
    <section id="demo-result" aria-labelledby="preview-title" className="scroll-mt-4 overflow-hidden rounded-card border-2 border-ink bg-surface">
      <div className="p-5 sm:p-8">
        <h2 id="preview-title" className="font-display text-2xl font-semibold sm:text-3xl">
          {preview ? 'Вот ваш журнал' : `Соберём демо ${noun}`}
        </h2>
        <p className="mt-2 max-w-[62ch] leading-relaxed text-muted">
          {preview
            ? 'Обложка и первые страницы — из ваших ответов, в выбранном стиле. Покрутите журнал и полистайте.'
            : 'Обложка с вашим фото, досье и интервью — из того, что вы ответили выше. Это займёт несколько секунд.'}
        </p>
        {blocker && <p className="mt-4 font-medium text-danger">{blocker}</p>}
        {(!preview || outdated) && (
          <Button size="lg" className="mt-5 w-full sm:w-auto" loading={loading} disabled={Boolean(blocker)} onClick={onBuild}>
            {preview ? 'Пересобрать с новыми ответами' : `Собрать мой ${noun === 'номера' ? 'номер' : noun === 'книги' ? 'книгу' : 'игру'}`}
          </Button>
        )}
        {error && (
          <div className="mt-4">
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
        {loading && !preview && (
          <div aria-live="polite" className="mt-6 flex items-center gap-5">
            <span aria-hidden className="block aspect-[210/297] w-24 shrink-0 animate-pulse rounded-[4px] bg-ink/10" />
            <p className="text-muted">Верстаем обложку, досье и интервью…</p>
          </div>
        )}
      </div>
      {preview && (
        <>
          <div className="border-t border-line bg-bg/60 p-4 sm:p-8">
            <LayoutPages pages={preview.pages} spreads={false} productId={productId} initialMode="3d" />
          </div>
          {locked > 0 && (
            <div className="border-t border-line p-5 sm:p-8">
              <p className="font-semibold">Ещё {locked} {pagesWord(locked)} — после предоплаты</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">Интервью целиком, истории друзей, фотосессия, хронология, игры для гостей.</p>
              <ul aria-hidden className="mt-4 flex gap-2 overflow-hidden">
                {Array.from({ length: Math.min(locked, 12) }, (_, i) => (
                  <li key={i} className="relative aspect-[210/297] w-12 shrink-0 rounded-[3px] bg-ink/[0.07] sm:w-16">
                    <svg viewBox="0 0 24 24" className="absolute inset-0 m-auto size-4 text-ink/30" fill="none" stroke="currentColor" strokeWidth={2}>
                      <rect x="5" y="11" width="14" height="10" rx="2" />
                      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
                    </svg>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {after && <div className="border-t border-line p-5 sm:p-8">{after}</div>}
        </>
      )}
    </section>
  );
}

function pagesWord(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'страница';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'страницы';
  return 'страниц';
}
