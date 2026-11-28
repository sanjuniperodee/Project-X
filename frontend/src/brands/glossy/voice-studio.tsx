'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Answers } from '@px/contracts';
import type { VoiceIssueTheme, VoiceOptionArt } from '@/features/voice-studio/ui/extras';
import { useStudioAnswers, VoiceStudio, type VoiceStudioProps } from '@/features/voice-studio/ui/studio';
import { GLOSSY_STYLES, type GlossyStyleId } from './styles';
import { COVER_SIZE, drawCover, type CoverFonts } from './try-on/draw-cover';
import { loadCoverFonts } from './try-on/fonts';
import { GlossyVoicePreview } from './voice-preview';

const isStyle = (value: unknown): value is GlossyStyleId => GLOSSY_STYLES.some((s) => s.id === value);

const SANS = 'var(--font-inter-tight), sans-serif';
const THEMES: Record<GlossyStyleId, VoiceIssueTheme> = {
  vogue: {
    paper: '#ffffff',
    ink: '#0a0a0a',
    muted: '#6b6b6b',
    accent: '#e4007c',
    display: 'var(--font-playfair), serif',
    displayWeight: 900,
    body: SANS,
    masthead: 'COVER ME',
  },
  tabloid: {
    paper: '#ffffff',
    ink: '#111111',
    muted: '#4d4d4d',
    accent: '#e10600',
    display: 'var(--font-oswald), sans-serif',
    displayWeight: 700,
    displayUpper: true,
    body: SANS,
    masthead: 'COVER ME!',
  },
  tender: {
    paper: '#fdfaf7',
    ink: '#3b302c',
    muted: '#8c7d76',
    accent: '#b86f6a',
    display: 'var(--font-cormorant), serif',
    displayWeight: 600,
    displayItalic: true,
    body: SANS,
    masthead: 'cover me',
  },
  noir: {
    paper: '#0f0e0d',
    ink: '#eee7dc',
    muted: '#948a7d',
    accent: '#c9a24a',
    display: 'var(--font-cormorant), serif',
    displayWeight: 600,
    displayUpper: true,
    body: SANS,
    masthead: 'C O V E R  M E',
  },
};

/** The live page wears the style chosen in the conversation (Глянец until one is chosen). */
function glossyIssueTheme(answers: Answers): VoiceIssueTheme {
  const tone = answers.hero?.tone;
  return THEMES[isStyle(tone) ? tone : 'vogue'];
}

let fontsOnce: Promise<CoverFonts> | null = null;

/** A variant of «Стиль номера» as the cover it gives: the hero's name in that style, drawn like the print. */
const StyleCover: VoiceOptionArt = ({ value, label, active }) => {
  const answers = useStudioAnswers();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fonts, setFonts] = useState<CoverFonts | null>(null);
  const name = typeof answers.hero?.heroName === 'string' && answers.hero.heroName.trim() ? answers.hero.heroName.trim() : 'Имя героя';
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
};

const EXTRAS = {
  issueTheme: glossyIssueTheme,
  optionArt: { paths: ['hero.tone'], Art: StyleCover },
};

/** The voice studio of Cover Me: the live cover on the right, styles offered as real covers. */
export function GlossyVoiceStudio(props: VoiceStudioProps) {
  return <VoiceStudio {...props} preview={<GlossyVoicePreview />} extras={EXTRAS} />;
}
