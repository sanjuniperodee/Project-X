import Image from 'next/image';
import { formatTenge } from '@px/contracts';
import { Faq } from '../_shared/faq';
import type { LandingProps } from '../types';
import { ButtonLink } from '@/shared/ui/button';
import { Container } from '@/shared/ui/container';
import { cn } from '@/shared/lib/cn';
import { Deadline } from './deadline';
import { IssueReader } from './issue-reader';
import { SAMPLE_PAGE_SIZE, samplePage } from './sample-issue';
import { StickyCta } from './sticky-cta';
import { StyleShowcase } from './style-showcase';
import { TryOnCover } from './try-on/try-on';

const CTA = 'Собрать журнал';

/** How questionnaire answers turn into pages: each rubric with the page it produced in the sample issue. */
const RUBRICS = [
  { page: 4, title: 'Досье', answer: 'Дата рождения, город, чем занимается', result: 'Страница-анкета с портретом и знаком зодиака' },
  { page: 5, title: 'Большое интервью', answer: 'Главная история, детство, мечта', result: 'Очерк, который напишет редакция, с цитатой героя' },
  { page: 7, title: 'Любимое', answer: 'Еда, музыка, кино, место, коронная фраза', result: 'Песня играет в плеере, фильм стал билетом, фраза — сообщением' },
  { page: 8, title: 'Хронология', answer: 'Главные годы и фото того времени', result: 'Жизнь в датах: годы на наклейках, снимки на скотче' },
  { page: 9, title: 'Цифры и факты', answer: '«17 стран», «0 опозданий на плов»', result: 'Герой вырезан из фото и стоит среди своих цифр' },
  { page: 11, title: 'Тогда и сейчас', answer: 'Детское фото и пара слов о детстве', result: 'Два полароида рядом: ребёнок и взрослый' },
  { page: 12, title: 'Правила жизни', answer: 'Принципы, по которым живёт герой', result: 'Список на листе из блокнота и большой портрет' },
  { page: 17, title: 'Одним словом', answer: 'Каждый друг пишет одно слово о герое', result: 'Слова на ярлыках вокруг героя' },
] as const;

const STEPS = [
  { title: 'Расскажите о герое', time: '20 минут', text: 'Отвечайте в анкете или голосом: редактор задаёт вопросы, вы просто говорите. Можно частями — всё сохраняется.' },
  { title: 'Позовите друзей', time: '2–3 дня', text: 'Киньте секретную ссылку в общий чат. Друзья пишут истории и шлют фото, герой ничего не знает.' },
  { title: 'Получите макет', time: 'на следующий день', text: 'Редакция пишет тексты и верстает номер. Вы листаете его на сайте и пишете, что поправить.' },
  { title: 'Держите в руках', time: 'печать и доставка', text: 'После вашего «да» печатаем на плотной мелованной бумаге и привозим.' },
];

/** Who the magazine is given to and the style the studio suggests (the same advice as in the questionnaire). */
const OCCASIONS = [
  { who: 'Подруге или другу', when: 'на день рождения', style: '«Глянец» или «Таблоид»', note: 'Если компания любит подшутить над именинником — берите «Таблоид».' },
  { who: 'Маме или бабушке', when: 'на юбилей', style: '«Нежность»', note: 'Тёплые тексты, пудровые цвета, много семейных фото.' },
  { who: 'Мужу, папе, руководителю', when: 'на юбилей или проводы', style: '«Нуар»', note: 'Чёрные страницы, золото, солидно и по-киношному.' },
  { who: 'Паре или команде', when: 'на годовщину, свадьбу, юбилей компании', style: 'любой стиль', note: 'Героем номера могут быть двое, семья или целый отдел.' },
];

function Check() {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className="mt-1 size-4 shrink-0 text-glossy-fuchsia">
      <path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2.2" />
    </svg>
  );
}

function SectionHead({ title, children, className }: { title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('grid gap-6 lg:grid-cols-12', className)}>
      <h2 className="font-display text-[clamp(2.5rem,5.2vw,4.5rem)] leading-[0.95] font-black tracking-tight lg:col-span-7">{title}</h2>
      {children && <p className="max-w-[46ch] self-end text-lg leading-relaxed text-muted lg:col-span-4 lg:col-start-9">{children}</p>}
    </div>
  );
}

function Page({ number, alt, sizes, className }: { number: number; alt: string; sizes: string; className?: string }) {
  return <Image src={samplePage(number).src} alt={alt} width={SAMPLE_PAGE_SIZE.width} height={SAMPLE_PAGE_SIZE.height} sizes={sizes} className={cn('h-auto', className)} />;
}

export function GlossyLanding({ product, href }: LandingProps) {
  const guestCopy = product.extras.find((e) => e.id === 'guest-copy');
  const express = product.extras.find((e) => e.id === 'express');
  const expressDays = Number(/(\d+)\s*дн/.exec(express?.description ?? '')?.[1]) || undefined;
  const priceFrom = Math.min(...product.formats.map((f) => f.price));
  const large = product.formats.find((f) => f.recommended) ?? product.formats.at(-1)!;
  const pages = product.formats.map((f) => f.name.match(/\d+/)?.[0]).filter(Boolean).join(' или ');
  const create = href('/create');

  const faq = [
    {
      q: 'Сколько ждать журнал?',
      a: `Макет готов на следующий день после того, как вы отправите материалы. После согласования печать и доставка занимают ${product.productionDays} дней${expressDays ? `, со срочным производством — ${expressDays}` : ''}. Выше на странице можно выбрать дату праздника и увидеть, когда отправить материалы.`,
    },
    {
      q: 'Я не умею писать тексты. Получится?',
      a: 'Писать не нужно. Вы коротко отвечаете на вопросы, как в разговоре, а редакция превращает ответы в интервью, заголовки и подписи. Можно вообще не печатать: голосовой редактор задаёт вопросы вслух и записывает ваши ответы.',
    },
    {
      q: 'Сколько нужно фотографий?',
      a: 'Для номера на 24 страницы хватит 20 снимков с телефона, для 36 страниц лучше от 40. Для обложки нужен один вертикальный портрет, где хорошо видно лицо. Чем больше кадров, тем богаче фотосессия.',
    },
    {
      q: 'Что если мне не понравится макет?',
      a: 'Напишите, что поменять, прямо под страницей макета. Мы пересоберём номер и покажем новую версию — так до трёх раз. Остаток вы платите только за макет, который одобрили.',
    },
    {
      q: 'Как устроена оплата?',
      a: `Сначала предоплата ${formatTenge(product.deposit)}: она запускает работу редакции. Остальное вы платите, когда увидите и одобрите готовый макет. Счёт приходит в приложение Kaspi.kz на номер, который вы укажете в заказе.`,
    },
    {
      q: 'Друзья увидят, что написали другие?',
      a: 'Нет. Каждый видит только свою форму. Все истории собираются у вас и в редакции, а герой узнаёт обо всём, когда откроет журнал.',
    },
    {
      q: 'Какой стиль выбрать?',
      a: '«Глянец» подходит почти всем. «Таблоид» — если компания любит подшучивать над именинником. «Нежность» — для годовщин, мам и бабушек. «Нуар» — для юбилеев, мужчин и всего, что должно выглядеть солидно. Стиль можно поменять, пока анкета не отправлена в редакцию.',
    },
    {
      q: 'Можно сделать журнал про пару или компанию?',
      a: 'Да. Героем номера может быть пара на годовщину свадьбы, семья, команда или компания к юбилею. Анкета та же, просто отвечайте про всех.',
    },
    {
      q: 'А если материалов мало?',
      a: 'Номер собирается из того, что есть: пустых рубрик в нём не будет. Перед отправкой в редакцию вы увидите черновик и подсказки, чего не хватает — например, добавить несколько фото или попросить друзей написать истории.',
    },
  ];

  return (
    <>
      {/* Hero */}
      <section className="border-b-2 border-black">
        <Container wide className="grid items-center gap-12 py-10 lg:grid-cols-12 lg:gap-10 lg:py-14">
          <div className="flex flex-col gap-8 lg:col-span-7">
            <p className="text-sm font-semibold tracking-[0.14em] uppercase">
              <span className="text-glossy-fuchsia">Подарок</span> на день рождения, юбилей и годовщину
            </p>
            <h1 className="font-display text-[clamp(3rem,8vw,8rem)] leading-[0.9] font-black tracking-[-0.035em]">Журнал, где на обложке ваш человек</h1>
            <p className="max-w-[50ch] text-lg leading-relaxed sm:text-xl">
              Настоящий глянец на {pages} страниц про одного человека: его обложка, интервью, правила жизни и истории,
              которые друзья напишут втайне. Вы отвечаете на вопросы — редакция пишет, верстает и печатает.
            </p>
            <div id="hero-cta" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <ButtonLink href={create} size="lg" className="bg-black! text-white! hover:bg-glossy-fuchsia!">
                  {CTA}
                </ButtonLink>
                <a href="#issue" className="text-base font-semibold underline decoration-2 underline-offset-[6px] hover:text-glossy-fuchsia">
                  Листать пример номера
                </a>
              </div>
              <p className="text-sm text-muted">
                от {formatTenge(priceFrom)} · сейчас только предоплата {formatTenge(product.deposit)}
              </p>
            </div>
            <ul className="grid gap-x-8 gap-y-2 border-t-2 border-black pt-5 text-[15px] sm:grid-cols-3">
              {['Макет всего номера — на следующий день', 'Остаток платите после того, как одобрите макет', `Печать и доставка за ${product.productionDays} дней`].map((line) => (
                <li key={line} className="flex gap-2.5 leading-snug">
                  <Check />
                  {line}
                </li>
              ))}
            </ul>
          </div>
          <div className="mx-auto w-full max-w-[440px] lg:col-span-5 lg:mr-0">
            <TryOnCover domain={product.domain} createHref={create} />
          </div>
        </Container>
      </section>

      {/* Sample issue: the product itself, right after the promise */}
      <section id="issue" className="scroll-mt-4 overflow-hidden border-b-2 border-black bg-glossy-smoke">
        <Container wide className="pt-16 pb-10 lg:pt-24">
          <SectionHead title="Вот что получит ваш человек">
            Это настоящий номер на 24 страницы, а не картинка дизайнера. Его собрали из одной анкеты и четырёх историй друзей.
            Листайте.
          </SectionHead>
        </Container>
        <div className="pb-16 lg:pb-24">
          <IssueReader />
        </div>
      </section>

      {/* How it works + the deadline */}
      <section id="how" className="scroll-mt-4 border-b-2 border-black">
        <Container wide className="py-16 lg:py-24">
          <SectionHead title="От анкеты до журнала в руках">Четыре шага. От вас нужны только ответы и фотографии с телефона.</SectionHead>
          <ol className="mt-12 grid gap-px bg-black sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="bg-white p-6 pb-9 sm:p-8">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-6xl leading-none font-black italic">{i + 1}</span>
                  <span className="text-sm font-semibold text-glossy-fuchsia">{i === 3 ? `${product.productionDays} дней` : step.time}</span>
                </div>
                <h3 className="mt-6 text-xl font-semibold">{step.title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{step.text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <Deadline productionDays={product.productionDays} expressDays={expressDays} expressPrice={express?.unitPrice} />
            <div className="flex flex-col justify-between gap-6 bg-black p-6 text-white sm:p-8">
              <div>
                <p className="text-sm font-semibold tracking-[0.12em] text-glossy-fuchsia uppercase">Не хочется печатать?</p>
                <h3 className="mt-4 font-display text-3xl leading-tight font-black sm:text-4xl">Расскажите голосом</h3>
                <p className="mt-3 max-w-[48ch] leading-relaxed text-white/75">
                  Голосовой редактор задаёт вопросы вслух, как в интервью. Вы отвечаете и видите, как ответы встают на
                  страницы будущего номера. Фото добавляете по ходу разговора.
                </p>
              </div>
              <p className="text-sm text-white/60">Режим открывается сразу после оформления заказа — рядом с обычной анкетой.</p>
            </div>
          </div>
        </Container>
      </section>

      {/* Answers → pages */}
      <section id="rubrics" className="scroll-mt-4 border-b-2 border-black">
        <Container wide className="py-16 lg:py-24">
          <SectionHead title="Каждый ответ становится страницей">
            Нет ответа — нет пустой рубрики: номер собирается из того, что вы рассказали. Вот что получается из обычных ответов.
          </SectionHead>
          <ol className="mt-14 grid gap-x-12 md:grid-cols-2">
            {RUBRICS.map((rubric) => (
              <li key={rubric.title} className="flex gap-5 border-t-2 border-black py-6 sm:gap-7">
                <Page number={rubric.page} alt={`Страница «${rubric.title}» из примера номера`} sizes="160px" className="w-28 shrink-0 self-start shadow-[0_12px_26px_-14px_rgba(0,0,0,0.6)] sm:w-36" />
                <div className="min-w-0">
                  <h3 className="font-display text-2xl leading-tight font-black sm:text-3xl">{rubric.title}</h3>
                  <p className="mt-3 leading-snug">
                    <span className="font-semibold text-glossy-fuchsia">Вы пишете:</span> {rubric.answer}
                  </p>
                  <p className="mt-1.5 leading-snug text-muted">
                    <span className="font-semibold text-black">В журнале:</span> {rubric.result}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Friends */}
      <section className="bg-black text-white">
        <Container wide className="grid items-center gap-14 py-16 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-5">
            <h2 className="font-display text-[clamp(2.5rem,5.2vw,4.5rem)] leading-[0.95] font-black tracking-tight">Самое интересное напишут друзья</h2>
            <p className="mt-6 max-w-[46ch] text-lg leading-relaxed text-white/75">
              Вы получаете секретную ссылку для общего чата. Каждый пишет историю, пожелание и одно слово о герое, добавляет
              общие фото. Регистрироваться не нужно, это пять минут с телефона.
            </p>
            <ul className="mt-8 flex flex-col gap-3 text-[15px] text-white/85">
              {['Истории друзей — отдельные страницы номера', 'Пожелания — записки от руки, слова — ярлыки вокруг героя', 'Никто не видит чужих ответов, герой ничего не знает'].map((line) => (
                <li key={line} className="flex gap-2.5">
                  <Check />
                  {line}
                </li>
              ))}
            </ul>
          </div>
          <div className="relative grid gap-6 sm:grid-cols-[1fr_auto] sm:items-center lg:col-span-6 lg:col-start-7">
            <div className="max-w-sm bg-[#1f2c34] p-5 text-[15px] leading-relaxed sm:p-6">
              <p className="text-xs text-white/50">Чат «Др Айгерим 🎉» · 4 участника</p>
              <p className="mt-3 rounded-lg rounded-tl-none bg-[#005c4b] p-3">
                Девочки, делаем Айгерим журнал про неё 🤫 Напишите самую смешную историю с ней, это 5 минут. Ей ни слова!
                <span className="mt-2 block break-all text-[#53bdeb] underline underline-offset-2">coverme.kz/invite/k3J9xQ</span>
              </p>
              <p className="mt-3 w-fit rounded-lg rounded-tl-none bg-[#202c33] p-3 ring-1 ring-white/10">Уже написала! 😂</p>
            </div>
            <Page number={14} alt="Страница друга из примера номера" sizes="230px" className="w-48 rotate-3 justify-self-center shadow-[0_30px_50px_-20px_rgba(228,0,124,0.55)] sm:w-56" />
          </div>
        </Container>
      </section>

      {/* Four styles + who it is for */}
      <section id="styles" className="scroll-mt-4 border-b-2 border-black">
        <Container wide className="py-16 lg:py-24">
          <SectionHead title="Один человек — четыре разных журнала" className="mb-12">
            Это один и тот же номер в четырёх стилях. От стиля зависят шрифты, цвета, обложка и даже голос текстов.
          </SectionHead>
          <StyleShowcase />
          <ul className="mt-16 grid gap-px bg-black sm:grid-cols-2 lg:grid-cols-4">
            {OCCASIONS.map((o) => (
              <li key={o.who} className="flex flex-col bg-white p-6">
                <p className="text-sm text-muted">{o.when}</p>
                <h3 className="mt-1 text-xl leading-snug font-semibold">{o.who}</h3>
                <p className="mt-4 font-display text-xl leading-tight font-black text-glossy-fuchsia">{o.style}</p>
                <p className="mt-2 text-[15px] leading-relaxed text-muted">{o.note}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* Made about this person */}
      <section className="border-b-2 border-black">
        <Container wide className="py-16 lg:py-24">
          <SectionHead title="Не шаблон с подставленным именем">
            Редакция и ИИ читают всё, что рассказали вы и друзья, и оформляют номер под героя: от цвета до заголовков.
          </SectionHead>
          <div className="mt-14 grid gap-px bg-black lg:grid-cols-3">
            <article className="flex flex-col gap-6 bg-white p-6 sm:p-8">
              <h3 className="text-xl font-semibold">Цвет номера — из фото обложки</h3>
              <div className="flex items-center gap-4">
                <Image src="/coverme/cover-portrait.jpg" alt="" width={96} height={144} className="h-28 w-20 object-cover object-[50%_25%]" />
                <span aria-hidden className="text-2xl">→</span>
                <span className="grid size-20 place-items-end bg-[#aa0e2d] p-2 text-xs font-semibold text-white">#AA0E2D</span>
              </div>
              <p className="leading-relaxed text-muted">Красный свитер на обложке — и весь номер получает глубокий красный: надписи, ярлыки, цифры.</p>
            </article>
            <article className="flex flex-col gap-6 bg-white p-6 sm:p-8">
              <h3 className="text-xl font-semibold">Заголовки про вашего человека</h3>
              <ul className="flex flex-col gap-3">
                {[
                  ['Вкусы героя', 'Бешбармак, флэт уайт и Ninety One'],
                  ['Правила жизни', 'Кодекс Айгерим'],
                  ['В цифрах', '17 стран и ни одного опоздания'],
                ].map(([before, after]) => (
                  <li key={before} className="flex flex-col">
                    <span className="text-sm text-muted line-through decoration-glossy-fuchsia">{before}</span>
                    <span className="font-display text-xl leading-snug font-black">{after}</span>
                  </li>
                ))}
              </ul>
            </article>
            <article className="flex flex-col gap-6 bg-white p-6 sm:p-8">
              <h3 className="text-xl font-semibold">Гороскоп, который пишется один раз</h3>
              <Page number={10} alt="Страница гороскопа из примера номера" sizes="160px" className="w-36 shadow-[0_14px_28px_-16px_rgba(0,0,0,0.6)]" />
              <p className="leading-relaxed text-muted">«Юпитер советует купить автодом: маршрут прокладывать не нужно». Про любимые вещи, мечту и привычки героя.</p>
            </article>
          </div>
        </Container>
      </section>

      {/* At the party */}
      <section className="border-b-2 border-black bg-glossy-smoke">
        <Container wide className="py-16 lg:py-24">
          <SectionHead title="Журнал работает и на самом празднике">Его не убирают на полку после первого «вау»: гости играют, листают и забирают с собой.</SectionHead>
          <div className="mt-14 grid gap-8 lg:grid-cols-3">
            <article className="flex gap-5 lg:flex-col">
              <Page number={19} alt="Страница с тестом для гостей" sizes="(min-width: 1024px) 300px, 120px" className="w-28 shrink-0 self-start shadow-[0_20px_40px_-22px_rgba(0,0,0,0.6)] lg:w-56" />
              <div>
                <h3 className="font-display text-2xl leading-tight font-black">Тест «Кто знает героя лучше»</h3>
                <p className="mt-2 leading-relaxed text-muted">Вопросы — из ваших ответов, у каждого три варианта. Ключ напечатан вверх ногами, чтобы никто не подглядел.</p>
              </div>
            </article>
            <article className="flex gap-5 lg:flex-col">
              <Page number={20} alt="Страница с филвордом" sizes="(min-width: 1024px) 300px, 120px" className="w-28 shrink-0 self-start shadow-[0_20px_40px_-22px_rgba(0,0,0,0.6)] lg:w-56" />
              <div>
                <h3 className="font-display text-2xl leading-tight font-black">Филворд из жизни героя</h3>
                <p className="mt-2 leading-relaxed text-muted">Имя, город, слова друзей и любимые вещи спрятаны в квадрате букв. Находят всем столом.</p>
              </div>
            </article>
            <article className="flex gap-5 lg:flex-col">
              <Page number={24} alt="Задняя обложка с QR-кодом" sizes="(min-width: 1024px) 300px, 120px" className="w-28 shrink-0 self-start shadow-[0_20px_40px_-22px_rgba(0,0,0,0.6)] lg:w-56" />
              <div>
                <h3 className="font-display text-2xl leading-tight font-black">Номер в телефоне у каждого гостя</h3>
                <p className="mt-2 leading-relaxed text-muted">
                  На задней обложке QR-код: по нему номер листают онлайн.
                  {guestCopy && (
                    <>
                      {' '}
                      А бумажные экземпляры для гостей стоят <strong className="font-semibold text-black">{formatTenge(guestCopy.unitPrice)}</strong> за штуку.
                    </>
                  )}
                </p>
              </div>
            </article>
          </div>
        </Container>
      </section>

      {/* In hand */}
      <section className="overflow-hidden border-b-2 border-black">
        <Container wide className="grid items-center gap-16 py-16 lg:grid-cols-2 lg:py-24">
          <PrintedMagazine />
          <div>
            <h2 className="font-display text-[clamp(2.5rem,5.2vw,4.5rem)] leading-[0.95] font-black tracking-tight">Как из киоска, только про своего</h2>
            <p className="mt-6 max-w-[48ch] text-lg leading-relaxed text-muted">Печатаем на плотной мелованной бумаге в формате настоящего глянца. Его приятно держать и не стыдно дарить.</p>
            <dl className="mt-10 grid grid-cols-2 gap-x-8 gap-y-6">
              {[
                ['Формат', 'A4, как у глянцевых журналов'],
                ['Страниц', pages],
                ['Бумага', large.specs.find((s) => /бумага/i.test(s)) ?? 'Мелованная'],
                ['Обложка', large.specs.find((s) => /обложк/i.test(s)) ?? 'Мягкая глянцевая'],
              ].map(([term, value]) => (
                <div key={term} className="border-t-2 border-black pt-3">
                  <dt className="text-sm text-muted">{term}</dt>
                  <dd className="mt-1 text-lg font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Container>
      </section>

      {/* Prices */}
      <section id="prices" className="scroll-mt-4 border-b-2 border-black">
        <Container wide className="py-16 lg:py-24">
          <SectionHead title="Цены без сюрпризов">
            В цену входят тексты редакции, вёрстка, правки макета и печать одного экземпляра.
          </SectionHead>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            {product.formats.map((format) => (
              <article key={format.id} className={cn('flex flex-col border-2 border-black p-6 sm:p-10', format.recommended && 'bg-black text-white')}>
                <div className="flex items-start justify-between gap-4">
                  <h3 className="font-display text-3xl leading-tight font-bold sm:text-4xl">{format.name}</h3>
                  {format.recommended && <span className="shrink-0 bg-glossy-fuchsia px-2.5 py-1 text-sm font-semibold">Чаще выбирают</span>}
                </div>
                <p className={cn('mt-3 leading-relaxed', format.recommended ? 'text-white/70' : 'text-muted')}>{format.description}</p>
                <ul className="mt-6 space-y-2">
                  {format.specs.map((spec) => (
                    <li key={spec} className="flex gap-3">
                      <span aria-hidden className="mt-2.5 h-px w-4 shrink-0 bg-current" />
                      {spec}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-10">
                  <div>
                    <p className="font-display text-5xl font-black italic">{formatTenge(format.price)}</p>
                    <p className={cn('mt-2 text-sm', format.recommended ? 'text-white/60' : 'text-muted')}>
                      сейчас {formatTenge(product.deposit)}, остальное после макета
                    </p>
                  </div>
                  <ButtonLink
                    href={create}
                    className={cn(format.recommended ? 'bg-glossy-fuchsia! text-white! hover:bg-white! hover:text-black!' : 'bg-black! text-white! hover:bg-glossy-fuchsia!')}
                  >
                    Выбрать
                  </ButtonLink>
                </div>
              </article>
            ))}
          </div>

          {/* When the money is paid */}
          <ol className="mt-10 grid gap-px bg-black sm:grid-cols-2 lg:grid-cols-4">
            {[
              [formatTenge(product.deposit), 'Предоплата', 'Запускает работу редакции над вашим номером.'],
              ['0 ₸', 'Макет и правки', 'Листаете номер на сайте и просите правки — до трёх кругов.'],
              ['Остаток', 'После вашего «да»', 'Платите через Kaspi, только когда макет нравится.'],
              [`${product.productionDays} дней`, 'Печать и доставка', expressDays ? `Срочно — за ${expressDays} дня.` : 'Привозим готовый журнал.'],
            ].map(([big, title, text], i) => (
              <li key={title} className="bg-white p-6">
                <p className="text-sm text-muted">Шаг {i + 1}</p>
                <p className="mt-2 font-display text-3xl leading-none font-black">{big}</p>
                <h3 className="mt-3 font-semibold">{title}</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-muted">{text}</p>
              </li>
            ))}
          </ol>

          {product.extras.length > 0 && (
            <>
              <h3 className="mt-14 text-sm font-semibold tracking-[0.12em] uppercase">Можно добавить</h3>
              <ul className="mt-5 grid gap-x-10 gap-y-4 sm:grid-cols-3">
                {product.extras.map((extra) => (
                  <li key={extra.id} className="border-t-2 border-black pt-3">
                    <p className="font-semibold">
                      {extra.name} <span className="whitespace-nowrap text-glossy-fuchsia">+{formatTenge(extra.unitPrice)}</span>
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{extra.description}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Container>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-4">
        <Container wide className="grid gap-10 py-16 lg:grid-cols-12 lg:py-24">
          <h2 className="font-display text-[clamp(2.5rem,5.2vw,4.5rem)] leading-none font-black tracking-tight lg:col-span-4">Вопросы</h2>
          <Faq items={faq} className="lg:col-span-8" />
        </Container>
      </section>

      {/* Final call */}
      <section id="final-cta" className="bg-glossy-fuchsia text-white">
        <Container wide className="grid items-end gap-10 py-16 lg:grid-cols-12 lg:py-24">
          <p className="max-w-[14ch] font-display text-[clamp(3rem,7vw,7rem)] leading-[0.9] font-black tracking-tight italic lg:col-span-7">Ваш человек заслуживает обложки</p>
          <div className="flex flex-col items-start gap-5 lg:col-span-5">
            <p className="max-w-[40ch] text-lg leading-relaxed text-white/90">
              Начните с анкеты: это 20 минут и предоплата {formatTenge(product.deposit)}. Макет увидите уже на следующий день после отправки материалов.
            </p>
            <ButtonLink href={create} size="lg" className="bg-black! text-white! hover:bg-white! hover:text-black!">
              {CTA}
            </ButtonLink>
          </div>
        </Container>
      </section>

      <StickyCta href={create} label={CTA} note={`от ${formatTenge(priceFrom)} · предоплата ${formatTenge(product.deposit)}`} />
    </>
  );
}

/** The printed issue in 3D: cover, spine and a stack of page edges. */
function PrintedMagazine() {
  const cover = samplePage(1);
  return (
    <div aria-hidden className="mx-auto w-full max-w-[380px] [perspective:1600px]">
      <div className="relative [transform-style:preserve-3d] [transform:rotateY(-24deg)_rotateX(6deg)]">
        {/* Page edges, slightly offset behind the cover. */}
        <div className="absolute inset-0 translate-x-[6px] translate-y-[3px] bg-[repeating-linear-gradient(90deg,#fff_0_1px,#e8e4e6_1px_2px)] [transform:translateZ(-10px)]" />
        <div className="absolute inset-y-0 left-0 w-3 origin-left bg-black [transform:rotateY(90deg)]" />
        <Image
          src={cover.src}
          alt=""
          width={SAMPLE_PAGE_SIZE.width}
          height={SAMPLE_PAGE_SIZE.height}
          sizes="380px"
          className="relative block h-auto w-full shadow-[30px_40px_60px_-30px_rgba(0,0,0,0.6)]"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/25 via-transparent to-black/10" />
      </div>
    </div>
  );
}
