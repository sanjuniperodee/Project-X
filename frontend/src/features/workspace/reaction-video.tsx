import { heroName, isMany, type Product, type ProjectStatus, type ProjectView } from '@px/contracts';
import { SITE } from '@/shared/config/site';
import { buttonClass } from '@/shared/ui/button';

/** From print on: the gift is on its way, the moment it is opened is still ahead. */
const STATUSES: Partial<Record<ProjectStatus, string>> = {
  printing: 'Пока журнал в типографии',
  shipped: 'Журнал уже в пути',
  delivered: 'Журнал у вас',
};

/**
 * «Снимите момент, когда она откроет журнал»: three tips and the studio's thank-you for the video (catalog
 * `reactionVideo`), the button opens WhatsApp with the studio.
 */
export function ReactionVideo({ product, project }: { product: Pick<Product, 'reactionVideo'>; project: Pick<ProjectView, 'status' | 'answers' | 'subject'> }) {
  const config = product.reactionVideo;
  const eyebrow = STATUSES[project.status];
  if (!config || !eyebrow) return null;

  const hero = project.answers.hero;
  const name = heroName(typeof hero?.heroName === 'string' && hero.heroName.trim() ? hero.heroName : project.subject, typeof hero?.heroKind === 'string' ? hero.heroKind : undefined);
  const many = isMany(name);
  const who = name.kind === 'he' ? 'он' : name.kind === 'she' ? 'она' : many ? 'они' : name.nom;
  const opens = many ? 'откроют' : 'откроет';
  const text = `Здравствуйте! Присылаю видео, как ${name.nom} ${opens} ${config.gift} «${project.subject}».`;

  return (
    <section aria-labelledby="reaction-title" className="rounded-card border-2 border-ink bg-surface p-5 sm:p-6">
      <p className="text-xs font-semibold tracking-wide text-muted uppercase">{eyebrow}</p>
      <h2 id="reaction-title" className="mt-1 font-display text-xl font-semibold sm:text-2xl">
        Снимите момент, когда {who} {opens} {config.gift}
      </h2>
      <ol className="mt-3 flex max-w-[62ch] list-decimal flex-col gap-1.5 pl-5 leading-relaxed text-muted">
        <li>Держите телефон вертикально — так видео подойдёт для сторис.</li>
        <li>Включите запись заранее, до того как подарок откроют: первая реакция — самая честная.</li>
        <li>Пусть обложка попадёт в кадр — чтобы было видно, кто на ней.</li>
      </ol>
      <p className="mt-3 max-w-[62ch] font-medium leading-relaxed">{config.offer}</p>
      <a
        href={`https://wa.me/${SITE.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noreferrer"
        className={buttonClass('primary', 'lg', 'mt-4 w-full sm:w-auto')}
      >
        Отправить видео в WhatsApp
      </a>
    </section>
  );
}
