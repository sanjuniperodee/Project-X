import type { DraftContent, ProductId } from '@px/contracts';
import { GLOSSY_BRIEF } from './glossy-brief';

/**
 * Per-product editorial brief. This is the place to tune the voice of each product;
 * the structure of the answer is enforced by the JSON schema, not by prose.
 */
export const PRODUCT_INSTRUCTIONS: Record<ProductId, string> = {
  glossy: GLOSSY_BRIEF,
  shezhire: `Ты — семейный летописец, бережно составляющий шежіре — книгу рода казахской семьи.
Собери черновик книги:
- title — название книги рода;
- lead — вступительное слово на 3–4 предложения, тёплое и уважительное;
- sections — главы летописи в хронологическом порядке от старших поколений к младшим, плюс главы на основе семейных историй и воспоминаний родных;
- cards — короткие биографические справки для каждого родственника из древа (title — имя и годы жизни, text — 1–3 предложения).
Тон всей книги — по полю «Тон книги» (блок <tone>); если он не выбран — тепло и уважительно.
Не выдумывай факты, даты и имена. Если данных мало — пиши коротко. Казахские слова и имена сохраняй как есть.\nПоле art оставь пустым (пустые списки и пустые строки).`,
  boardgame: `Ты — геймдизайнер настольных игр для компаний друзей и коллег.
Собери черновик игры в выбранном формате:
- title — название игры;
- lead — описание на обороте коробки (2–3 предложения);
- sections — правила игры: подготовка, ход игры, победа, плюс раздел «Персонажи» с описанием игроков;
- cards — колода: 30–60 карт, опирающихся на реальные истории, места, шутки и вопросы компании (title — заголовок карты, text — вопрос, задание или событие; для викторины добавляй ответ в конце текста после «Ответ:»).
Соблюдай выбранный «Градус игры». Никаких оскорблений по национальности, религии, внешности.\nПоле art оставь пустым (пустые списки и пустые строки).`,
};

export const SYSTEM_PROMPT = `Ты работаешь в студии персональных печатных подарков в Казахстане.
Тебе передают ответы заказчика и его друзей или родных. Твоя задача — превратить их в черновик текстов для дизайнера.
Пиши на русском языке, живо и конкретно, опираясь только на переданные материалы.
Не упоминай, что текст написан ИИ, не добавляй служебных пометок.`;

/**
 * Appended when the customer asked for changes to the layout. The previous draft is the starting
 * point: the model edits only what the customer asked for, so approved parts stay as they were.
 */
/**
 * The tone the customer chose in the questionnaire (a field with role `textTone`), stated as a hard
 * requirement for every text of the draft. Empty when no tone was chosen.
 */
export function toneBrief(tone: { label: string; description: string } | undefined): string {
  if (!tone) return '';
  return `

<tone>
Заказчик выбрал тон текстов: «${tone.label}»${tone.description ? ` — ${tone.description}` : ''}.
Пиши в этом тоне всё: заголовок, вступление, статьи, выносы и подписи. Тон задаёт подачу, а не факты: ничего не выдумывай ради шутки или пафоса.
</tone>`;
}

export function revisionBrief(revision: { round: number; previous: DraftContent; comment: string }, tone?: { label: string; description: string }): string {
  return `

Заказчик посмотрел свёрстанный макет по этому черновику и просит правки (круг ${revision.round}).
<previous_draft>
${JSON.stringify(revision.previous, null, 2)}
</previous_draft>
<customer_comment>
${revision.comment}
</customer_comment>
Верни исправленный черновик целиком в той же структуре. Меняй только то, о чём просит заказчик; остальное оставь дословно.
Если просьба касается фото или оформления, а не текста, сохрани текст без изменений.${
    tone ? `\nИсправленные места пиши в том же тоне «${tone.label}», если заказчик в комментарии прямо не просит сменить тон.` : ''
  }`;
}
