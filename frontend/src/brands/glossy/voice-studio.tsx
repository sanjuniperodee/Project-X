'use client';

import type { Answers } from '@px/contracts';
import type { VoiceIssueTheme, VoiceOptionArt } from '@/features/voice-studio/ui/extras';
import { useStudioAnswers, VoiceStudio, type VoiceStudioProps } from '@/features/voice-studio/ui/studio';
import { GLOSSY_STYLES, type GlossyStyleId } from './styles';
import { GlossyStyleCover } from './style-cover';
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

/** A variant of «Стиль номера» as the cover it gives, with the hero's name from the conversation. */
const StyleCover: VoiceOptionArt = (props) => {
  const heroName = useStudioAnswers().hero?.heroName;
  return <GlossyStyleCover {...props} heroName={typeof heroName === 'string' ? heroName : undefined} />;
};

const EXTRAS = {
  issueTheme: glossyIssueTheme,
  optionArt: { paths: ['hero.tone'], Art: StyleCover },
};

/** The voice studio of Cover Me: the live cover on the right, styles offered as real covers. */
export function GlossyVoiceStudio(props: VoiceStudioProps) {
  return <VoiceStudio {...props} preview={<GlossyVoicePreview />} extras={EXTRAS} />;
}
