import type { ComponentType } from 'react';
import type { Answers } from '@px/contracts';

/**
 * What a brand can add to the voice studio. The studio itself is product-agnostic; a brand
 * wraps it (see `BrandDefinition.VoiceStudio`) and passes these in.
 */

/** Palette and type of the live issue page next to the orb, from the answers given so far. */
export interface VoiceIssueTheme {
  paper: string;
  ink: string;
  muted: string;
  accent: string;
  /** CSS font-family of headlines. */
  display: string;
  displayWeight?: number;
  displayItalic?: boolean;
  displayUpper?: boolean;
  /** CSS font-family of the answers set on the page. */
  body: string;
  /** Masthead in the running head of the page. */
  masthead: string;
}

/** Picture of one variant of a choice the editor offers (a mini cover of a style, for example). */
export type VoiceOptionArt = ComponentType<{
  path: string;
  value: string;
  label: string;
  active: boolean;
}>;

export interface VoiceStudioExtras {
  issueTheme?: (answers: Answers) => VoiceIssueTheme;
  /** Pictures for the variants of these choice fields ("step.field"). */
  optionArt?: { paths: string[]; Art: VoiceOptionArt };
}

export const DEFAULT_ISSUE_THEME: VoiceIssueTheme = {
  paper: '#f6f1ea',
  ink: '#16121a',
  muted: 'rgb(22 18 26 / 0.55)',
  accent: 'var(--c-accent)',
  display: 'var(--f-display)',
  displayWeight: 800,
  body: 'var(--f-body)',
  masthead: 'ВЫПУСК',
};
