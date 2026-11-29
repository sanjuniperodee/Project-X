import { formatDeadline, formatDeadlineRelative, heroName, type ProductId } from '@px/contracts';
import { plural } from '@/shared/lib/plural';

/**
 * Texts the owner sends to the group chat: the invite itself and two reminders. Client-safe (the workspace rebuilds
 * them as the answers and contributions change). Plain and friendly: no exclamation spam, at most one emoji.
 */
interface MessageCopy {
  /** First message with the link. `deadline` is the full date («до четверга, 3 декабря, 18:00») or null. */
  invite: (subject: string, link: string, deadline: string | null) => string;
  /** Headline of a reminder: «Журнал про Айгерим». */
  topic: (subject: string) => string;
  /** What one person sends, for counts: 1 история, 2 истории, 5 историй. */
  unit: [string, string, string];
}

const COPY: Record<ProductId, MessageCopy> = {
  glossy: {
    invite: (subject, link, deadline) =>
      `Делаем журнал про ${subject} 🤫 Напишите историю или пожелание, это 5 минут.${deadline ? ` Успейте ${deadline}.` : ''} Только не проговоритесь! ${link}`,
    topic: (subject) => `Журнал про ${subject}`,
    unit: ['история', 'истории', 'историй'],
  },
  shezhire: {
    invite: (subject, link, deadline) =>
      `Собираем шежіре нашей семьи (${subject}). Добавьте, пожалуйста, что помните о старших и фото из своего альбома${deadline ? ` — ${deadline}` : ''}: ${link}`,
    topic: (subject) => `Шежіре нашей семьи (${subject})`,
    unit: ['воспоминание', 'воспоминания', 'воспоминаний'],
  },
  boardgame: {
    invite: (subject, link, deadline) =>
      `Делаем настолку про нас (${subject}) 🎲 Закиньте свою историю, вопрос или мем — лучшие попадут в колоду${deadline ? `. Принимаем ${deadline}` : ''}: ${link}`,
    topic: (subject) => `Настолка про нас (${subject})`,
    unit: ['история', 'истории', 'историй'],
  },
};

export interface InviteMessageInput {
  productId: ProductId;
  subject: string;
  link: string;
  /** Contributions so far. */
  count: number;
  deadline: Date | null;
  now?: Date;
  /** Cover Me's «Кто герой номера» (she, he, pair, group): «про Ерлана», «про Айгерим». */
  heroKind?: string;
}

/** The name as it reads after «про»: the magazine declines it, the other products put it in brackets as is. */
function named({ productId, subject, heroKind }: InviteMessageInput): string {
  return productId === 'glossy' ? heroName(subject, heroKind).acc : subject;
}

export function inviteMessage(input: InviteMessageInput): string {
  const { productId, link, deadline } = input;
  return COPY[productId].invite(named(input), link, deadline ? formatDeadline(deadline) : null);
}

/** «Вторая волна»: who already wrote, waiting for the rest. The date is absolute — the message stays in the chat. */
export function secondWaveMessage(input: InviteMessageInput): string {
  const { productId, link, count, deadline } = input;
  const { topic, unit } = COPY[productId];
  const progress = count > 0 ? `уже ${plural(count, unit)} — спасибо всем, кто написал. Ждём остальных` : `ждём ваши ${unit[1]}`;
  return `${topic(named(input))}: ${progress}, это займёт 5 минут.${deadline ? ` Принимаем ${formatDeadline(deadline)}.` : ''} ${link}`;
}

/** «Последний день»: sent within the last day, so «сегодня/завтра до 18:00» reads right. */
export function lastDayMessage(input: InviteMessageInput & { deadline: Date }): string {
  const { productId, link, count, deadline, now = new Date() } = input;
  const { topic, unit } = COPY[productId];
  const progress = count > 0 ? `Уже ${plural(count, unit)} — ждём и вас.` : 'Пока никто не написал — будьте первыми.';
  return `${topic(named(input))}: последний срок, ${unit[1]} принимаем ${formatDeadlineRelative(deadline, now)}. ${progress} ${link}`;
}

/** wa.me share link: WhatsApp opens with the text and lets the owner pick the chat. */
export function whatsappShare(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
