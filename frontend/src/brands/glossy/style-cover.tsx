'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { GLOSSY_STYLES, type GlossyStyleId } from './styles';
import { COVER_SIZE, drawCover, type CoverFonts } from './try-on/draw-cover';
import { loadCoverFonts } from './try-on/fonts';

const isStyle = (value: unknown): value is GlossyStyleId => GLOSSY_STYLES.some((s) => s.id === value);

let fontsOnce: Promise<CoverFonts> | null = null;

/**
 * A variant of «Стиль номера» as the cover it gives: the hero's name in that style, drawn like the print.
 * Used by the style picker in the workspace and by the voice studio.
 */
export function GlossyStyleCover({ value, label, active, heroName }: { value: string; label: string; active: boolean; heroName?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fonts, setFonts] = useState<CoverFonts | null>(null);
  const name = heroName?.trim() || 'Имя героя';
  const content = useMemo(
    () => ({
      name,
      issueLine: '№ 01',
      lines: [
        { title: 'Большое интервью', text: 'Впервые откровенно' },
        { title: 'Правила жизни', text: 'Принципы, которые работают' },
      ],
      tagline: 'Специальный выпуск',
    }),
    [name],
  );

  useEffect(() => {
    let alive = true;
    fontsOnce ??= loadCoverFonts();
    void fontsOnce.then((loaded) => alive && setFonts(loaded));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fonts || !isStyle(value)) return;
    const width = Math.round((canvas.clientWidth || 160) * Math.min(2, window.devicePixelRatio || 1));
    canvas.width = width;
    canvas.height = Math.round((width * COVER_SIZE.h) / COVER_SIZE.w);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(width / COVER_SIZE.w, 0, 0, width / COVER_SIZE.w, 0, 0);
    drawCover(ctx, value, null, content, fonts);
  }, [fonts, value, content]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`Обложка в стиле «${label}»`}
      className="size-full transition-transform duration-700 ease-out"
      style={{ transform: active ? 'scale(1.04)' : undefined }}
    />
  );
}
