import { isEditable, templateDraft, type LayoutPreviewPagesRequest, type ProjectPreview } from '@px/contracts';
import { AppError, type Logger } from '@px/service-kit';
import type { ProjectService } from './project-service';
import type { CatalogGateway } from './ports';

/** Layout service, private network: page previews of the current answers. */
export interface LayoutPreviewGateway {
  previewPages(request: LayoutPreviewPagesRequest): Promise<Omit<ProjectPreview, 'generatedAt'>>;
}

/** Previews stay valid until the project changes; a burst of clicks renders once. */
interface Cached {
  updatedAt: string;
  preview: Promise<ProjectPreview>;
}

/**
 * The issue as it will look, before the materials go to the editors: the customer pays the deposit, fills in the
 * questionnaire and sees the pages built from their own answers (texts as written — the model edits them after the
 * submit). Before the deposit there is nothing to show: rendering costs the studio server time.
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
    if (project.status === 'draft') throw AppError.conflict('Внесите предоплату, чтобы увидеть превью номера');
    if (!isEditable(project.status)) throw AppError.conflict('Материалы уже в редакции — макет появится в кабинете');

    const cached = this.cache.get(project.id);
    if (cached && cached.updatedAt === project.updatedAt) return cached.preview;

    const preview = (async () => {
      const [source, product] = await Promise.all([this.projects.layoutSource(project.id), this.catalog.product(project.productId)]);
      const draft = templateDraft({ product, subject: source.subject, answers: source.answers, contributions: source.contributions });
      const result = await this.layout.previewPages({ source, draft });
      return { ...result, generatedAt: new Date().toISOString() };
    })();
    this.cache.set(project.id, { updatedAt: project.updatedAt, preview });
    preview.catch(() => this.cache.delete(project.id));
    if (this.cache.size > 500) this.cache.delete(this.cache.keys().next().value!);
    return preview;
  }
}

function pages(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return 'страницу';
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'страницы';
  return 'страниц';
}
