import { isAnswered, isEditable, ownerSteps, templateDraft, type LayoutPreviewPagesRequest, type Product, type ProjectPreview, type ProjectView } from '@px/contracts';
import { AppError, type Logger } from '@px/service-kit';
import type { ProjectService } from './project-service';
import type { CatalogGateway } from './ports';

/** Layout service, private network: page previews of the current answers. */
export interface LayoutPreviewGateway {
  previewPages(request: LayoutPreviewPagesRequest): Promise<Pick<ProjectPreview, 'pages' | 'warnings' | 'fillerPages'>>;
}

/** Previews stay valid until the project changes; a burst of clicks renders once. */
interface Cached {
  updatedAt: string;
  preview: Promise<ProjectPreview>;
}

/**
 * The issue as it will look, before the materials go to the editors: the customer pays the deposit, fills in the
 * questionnaire and sees the pages built from their own answers (texts as written — the model edits them after the
 * submit). Before the deposit only a demo: the first pages, once the customer answered the product's demo questions
 * (products without them show nothing until the deposit).
 */
export class PreviewService {
  private readonly cache = new Map<string, Cached>();

  constructor(
    private readonly projects: ProjectService,
    private readonly catalog: CatalogGateway,
    private readonly layout: LayoutPreviewGateway,
    private readonly log?: Logger,
  ) {}

  /**
   * Minimum content before the submit: the issue must not need filler pages (Cover Me: the guests' wishes).
   * The layout itself counts them on the current answers, so the rule follows the template and the format.
   * If the layout service is down the submit goes through — an outage must not block an order.
   */
  async assertEnoughMaterial(editKey: string): Promise<void> {
    let preview: ProjectPreview;
    try {
      preview = await this.preview(editKey);
    } catch (error) {
      if (error instanceof AppError && error.status < 500) throw error;
      this.log?.warn({ err: error }, 'preview unavailable, submit not checked for filler pages');
      return;
    }
    if (preview.fillerPages === 0) return;
    const hints = preview.warnings.filter((w) => !/^Не хватает материалов/.test(w)).slice(0, 4);
    throw AppError.conflict(
      `Пока материала не хватает на ${preview.fillerPages} ${pages(preview.fillerPages)} — без этого в номере останутся пустые страницы. ` +
        (hints.length ? `Добавьте: ${hints.map((h) => h.replace(/\.$/, '')).join('; ')}.` : 'Добавьте фото и ответы в анкету.'),
    );
  }

  async preview(editKey: string): Promise<ProjectPreview> {
    const project = await this.projects.view(editKey);
    if (!isEditable(project.status)) throw AppError.conflict('Материалы уже в редакции — макет появится в кабинете');
    if (project.status !== 'draft') return this.full(project);

    const product = await this.catalog.product(project.productId);
    const demo = demoFields(product);
    if (!demo.length) throw AppError.conflict('Внесите предоплату, чтобы увидеть превью номера');
    if (!demo.some((f) => isAnswered(f.field, project.answers[f.stepId]?.[f.field.id]))) {
      throw AppError.conflict('Ответьте на демо-вопросы — и мы соберём первые страницы номера');
    }
    const full = await this.full(project);
    return { ...full, pages: demoPages(full.pages), warnings: [], fillerPages: 0, demo: true, totalPages: full.pages.length };
  }

  private full(project: ProjectView): Promise<ProjectPreview> {
    const cached = this.cache.get(project.id);
    if (cached && cached.updatedAt === project.updatedAt) return cached.preview;

    const preview = (async () => {
      const [source, product] = await Promise.all([this.projects.layoutSource(project.id), this.catalog.product(project.productId)]);
      const draft = templateDraft({ product, subject: source.subject, answers: source.answers, contributions: source.contributions });
      const result = await this.layout.previewPages({ source, draft });
      return { ...result, demo: false, generatedAt: new Date().toISOString() };
    })();
    this.cache.set(project.id, { updatedAt: project.updatedAt, preview });
    preview.catch(() => this.cache.delete(project.id));
    if (this.cache.size > 500) this.cache.delete(this.cache.keys().next().value!);
    return preview;
  }
}

/**
 * The demo shows the pages the demo answers fill best, in issue order: the cover (photo, style, name), the dossier,
 * the three words, the interview and a quote. Not the contents or the pages still waiting for material.
 */
const DEMO_PAGES = 5;
const DEMO_KINDS = ['cover', 'dossier', 'words', 'article', 'quote', 'spread', 'tastes'];
/** With little material the issue is mostly placeholders: fill the demo with real pages of the issue instead. */
const DEMO_FILL = ['back', 'letter', 'contents'];

function demoPages(pages: ProjectPreview['pages']): ProjectPreview['pages'] {
  const picked = new Set<ProjectPreview['pages'][number]>();
  for (const kind of DEMO_KINDS) {
    for (const page of pages) {
      if (picked.size >= DEMO_PAGES) break;
      // One page of a kind, two for the interview (its opening spread).
      const same = [...picked].filter((p) => p.kind === kind).length;
      if (page.kind === kind && same < (kind === 'article' ? 2 : 1)) picked.add(page);
    }
  }
  for (const kind of DEMO_FILL) {
    const page = pages.find((p) => p.kind === kind && !picked.has(p));
    if (page && picked.size < DEMO_PAGES) picked.add(page);
  }
  const chosen = pages.filter((p) => picked.has(p));
  return chosen.length ? chosen : pages.filter((p) => p.kind !== 'wishes').slice(0, DEMO_PAGES);
}

function demoFields(product: Product) {
  return ownerSteps(product).flatMap((step) => step.fields.filter((field) => field.demo).map((field) => ({ stepId: step.id, field })));
}

function pages(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'страницу';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'страницы';
  return 'страниц';
}
