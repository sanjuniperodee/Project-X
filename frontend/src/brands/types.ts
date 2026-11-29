import type { ComponentType } from 'react';
import type { Product, ProductId } from '@px/contracts';
import type { VoiceStudioProps } from '@/features/voice-studio/ui/studio';

export interface LandingProps {
  product: Product;
  /** Builds a link inside this brand (works on the hub path and on the brand's own domain). */
  href: (path: string) => string;
}

/**
 * Presentation of one product. Business data (prices, questionnaire) comes from
 * the catalog service; everything about look and words lives here.
 */
export interface BrandDefinition {
  id: ProductId;
  name: string;
  metadata: { title: string; description: string };
  Logo: ComponentType<{ className?: string }>;
  Landing: ComponentType<LandingProps>;
  /**
   * The voice studio dressed for this brand (a client component wrapping `VoiceStudio` with its
   * live preview and extras); the plain studio when absent.
   */
  VoiceStudio?: ComponentType<VoiceStudioProps>;
  /** Short call to action used in the header and final blocks. */
  cta: string;
  /** Sections of the landing linked from the header (anchors on the brand's home page). */
  nav?: Array<{ label: string; anchor: string }>;
  /** Classes for the site chrome, so app pages wear the brand too. */
  chrome: { header: string; footer: string };
  copy: {
    subjectLabel: string;
    subjectPlaceholder: string;
    subjectHint: string;
    createTitle: string;
    createLead: string;
    workspaceTitle: (subject: string) => string;
    submitLabel: string;
    submitHint: string;
    contributionThanks: string;
    /** Heading above the AI draft's cards (cover lines, relatives, game deck). */
    draftCardsTitle: string;
    /** Heading of the offer at the end of an online issue, when the product gives a referral discount. */
    referralTitle?: string;
  };
}
