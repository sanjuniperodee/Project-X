import Anthropic from '@anthropic-ai/sdk';
import { DraftContent, HERO_KINDS, HIGHLIGHT_RUBRICS, MAGAZINE_RUBRICS, textToneOf, type EventPayload } from '@px/contracts';
import { checkStyle, describeIssues, type StyleIssue } from '../domain/style-check';
import { describeProject } from '../prompts/describe';
import { PRODUCT_INSTRUCTIONS, revisionBrief, SYSTEM_PROMPT, toneBrief } from '../prompts/instructions';
import type { DraftGenerator, DraftRequest } from './generator';

/** JSON schema for structured outputs; mirrors the DraftContent contract. */
const DRAFT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'lead', 'sections', 'cards', 'art'],
  properties: {
    title: { type: 'string' },
    lead: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['heading', 'body'],
        properties: { heading: { type: 'string' }, body: { type: 'string' } },
      },
    },
    cards: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'text'],
        properties: { title: { type: 'string' }, text: { type: 'string' } },
      },
    },
    // Art direction: used by Cover Me; other products leave it empty.
    art: {
      type: 'object',
      additionalProperties: false,
      required: ['rubrics', 'tagline', 'horoscope', 'facts', 'quiz', 'hero', 'highlights'],
      properties: {
        rubrics: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['rubric', 'title', 'deck'],
            properties: { rubric: { type: 'string', enum: [...MAGAZINE_RUBRICS] }, title: { type: 'string' }, deck: { type: 'string' } },
          },
        },
        tagline: { type: 'string' },
        horoscope: { type: 'string' },
        facts: { type: 'array', items: { type: 'string' } },
        quiz: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['question', 'options', 'answer'],
            properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer' } },
          },
        },
        hero: {
          type: 'object',
          additionalProperties: false,
          required: ['kind', 'genitive', 'dative', 'accusative', 'prepositional'],
          properties: {
            kind: { type: 'string', enum: [...HERO_KINDS, ''] },
            genitive: { type: 'string' },
            dative: { type: 'string' },
            accusative: { type: 'string' },
            prepositional: { type: 'string' },
          },
        },
        highlights: { type: 'array', items: { type: 'string', enum: [...HIGHLIGHT_RUBRICS] } },
      },
    },
  },
} as const;

export class ClaudeDraftGenerator implements DraftGenerator {
  readonly id: string;
  private readonly client: Anthropic;
  private readonly model: string;

  private readonly onUsage?: (usage: EventPayload<'ai.llm_used'>) => void;
  private readonly onStyleIssues?: (projectId: string, issues: StyleIssue[], stage: 'first' | 'corrected') => void;

  constructor(options: {
    apiKey: string;
    model: string;
    onUsage?: (usage: EventPayload<'ai.llm_used'>) => void;
    /** What the editorial check found in the first answer and what is left after the correction round. */
    onStyleIssues?: (projectId: string, issues: StyleIssue[], stage: 'first' | 'corrected') => void;
  }) {
    this.client = new Anthropic({ apiKey: options.apiKey, maxRetries: 3 });
    this.model = options.model;
    this.onUsage = options.onUsage;
    this.onStyleIssues = options.onStyleIssues;
    this.id = `claude:${options.model}`;
  }

  async generate(request: DraftRequest): Promise<DraftContent> {
    const prompt = draftPrompt(request);
    const first = await this.call(request, [{ role: 'user', content: prompt }], request.revision ? 'revision' : 'draft');
    if (request.product.id !== 'glossy') return first.draft;
    // The magazine is checked against its editorial rules; one round of corrections when something slipped through.
    const issues = checkStyle(first.draft, describeProject(request), { loudTitles: isTabloid(request) });
    this.onStyleIssues?.(request.project.projectId, issues, 'first');
    if (issues.length === 0) return first.draft;
    const corrected = await this.call(
      request,
      [
        { role: 'user', content: prompt },
        { role: 'assistant', content: first.text },
        { role: 'user', content: correctionPrompt(describeIssues(issues)) },
      ],
      'style-correction',
    );
    this.onStyleIssues?.(request.project.projectId, checkStyle(corrected.draft, describeProject(request), { loudTitles: isTabloid(request) }), 'corrected');
    return corrected.draft;
  }

  private async call(
    request: DraftRequest,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    purpose: string,
  ): Promise<{ draft: DraftContent; text: string }> {
    const response = await this.client.beta.messages.create({
      model: this.model,
      max_tokens: 16_000,
      // Server-side fallback keeps generation working if the primary model declines.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        // The magazine is mostly writing with a voice: worth a deeper pass.
        effort: request.product.id === 'glossy' ? 'high' : 'medium',
        format: { type: 'json_schema', schema: DRAFT_JSON_SCHEMA },
      },
      system: SYSTEM_PROMPT,
      messages,
    });

    // The studio's AI spend (/admin/usage): every billed call, refused or not.
    this.onUsage?.({
      service: 'ai',
      purpose,
      model: response.model,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      cacheReadTokens: response.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: response.usage.cache_creation_input_tokens ?? 0,
      projectId: request.project.projectId,
    });
    if (response.stop_reason === 'refusal') {
      throw new Error(`Model declined to generate the draft (${response.stop_details?.category ?? 'no category'})`);
    }
    if (response.stop_reason === 'max_tokens') {
      throw new Error('Draft generation hit max_tokens');
    }
    const text = response.content.find((block) => block.type === 'text');
    if (!text || text.type !== 'text') throw new Error('Model returned no text block');
    return { draft: DraftContent.parse(JSON.parse(text.text)), text: text.text };
  }
}

function isTabloid(request: DraftRequest): boolean {
  return request.project.answers.hero?.tone === 'tabloid';
}

/** The second turn: what the check found, to be fixed in place without touching the rest. */
export function correctionPrompt(issues: string): string {
  return `Редактор проверил черновик по правилам <editorial_rules> и нашёл места, которые выдают текст «от нейросети»:
${issues}

Исправь только эти места и верни черновик целиком в той же структуре. Штамп замени конкретным фактом из материалов или просто убери фразу. Цитату, которой нет в материалах, перескажи без кавычек. Восклицания замени точкой. Остальной текст оставь дословно.`;
}

/** The user message: the product brief, the materials, the chosen tone and, for revisions, the previous draft. */
export function draftPrompt(request: DraftRequest): string {
  const tone = textToneOf(request.product, request.project.answers);
  const revision = request.revision ? revisionBrief(request.revision, tone) : '';
  return `${PRODUCT_INSTRUCTIONS[request.product.id]}\n\n<materials>\n${describeProject(request)}\n</materials>${toneBrief(tone)}${revision}`;
}
