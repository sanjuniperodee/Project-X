'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  eventDateOf,
  formatTenge,
  isAnswered,
  isEditable,
  issueStyleField,
  issueStyleOf,
  isStepComplete,
  ownerSteps,
  projectContributionDeadline,
  type PaymentKind,
  type Product,
  type ProjectView,
  type StepAnswers,
  type WizardStep,
} from '@px/contracts';
import { browserApi } from '@/shared/api/browser';
import { ApiError } from '@/shared/api/core';
import { cn } from '@/shared/lib/cn';
import { focusAction } from '@/shared/lib/focus';
import { rememberOrder } from '@/shared/lib/my-orders';
import { STYLE_ART } from '@/brands/style-art';
import { Button } from '@/shared/ui/button';
import { Notice } from '@/shared/ui/notice';
import { StepForm } from '../questionnaire/step-form';
import { StylePicker } from '../questionnaire/style-picker';
import { scopeErrors, type Errors } from '../questionnaire/values';
import { Contributions } from './contributions';
import { DraftPreview } from './draft-preview';
import { IssuePreview } from './issue-preview';
import { History } from './history';
import { InvitePanel } from './invite-panel';
import { useBalanceUpsell } from './balance-upsell';
import { LayoutReview } from './layout-review';
import { NextAction } from './next-action';
import { PaymentPanel, useCheckout } from './payment-panel';
import { ReactionVideo } from './reaction-video';
import { StatusTimeline } from './status-timeline';

export interface WorkspaceCopy {
  title: string;
  submitLabel: string;
  submitHint: string;
  draftCardsTitle: string;
}

const POLL_INTERVAL = 2000;
const POLL_ATTEMPTS = 15;

const stepKey = (editKey: string) => `px:step:${editKey}`;

/**
 * Where the customer continues: the step they were on if it is still unfinished, otherwise the next unfinished one
 * after it (then any unfinished one). A finished questionnaire opens where they left it.
 */
function resumeStep(steps: WizardStep[], answers: ProjectView['answers'], last: string | null): string {
  const unfinished = (s: WizardStep) => !isStepComplete(s, answers[s.id]);
  const at = steps.findIndex((s) => s.id === last);
  if (at >= 0 && unfinished(steps[at]!)) return steps[at]!.id;
  const next = steps.slice(at + 1).find(unfinished) ?? steps.find(unfinished);
  return (next ?? steps[Math.max(at, 0)]!).id;
}

export function Workspace({
  editKey,
  initialProject,
  product,
  copy,
  inviteUrl,
  returnedFrom,
  voiceHref,
}: {
  editKey: string;
  initialProject: ProjectView;
  product: Product;
  copy: WorkspaceCopy;
  inviteUrl: string;
  /** Set when the customer came back from the payment page. */
  returnedFrom: PaymentKind | null;
  /** The voice studio for this project. */
  voiceHref: string;
}) {
  const router = useRouter();
  const [project, setProject] = useState(initialProject);
  const steps = useMemo(() => ownerSteps(product), [product]);
  // The server render opens the first unfinished step; the browser then restores the step the customer was on.
  const [activeId, setActiveId] = useState(() => resumeStep(steps, initialProject.answers, null));
  const restored = useRef(false);
  const [submitErrors, setSubmitErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  /** The customer saw which sections are empty and chose to send anyway. */
  const [skipConfirmed, setSkipConfirmed] = useState(false);
  const [askSkip, setAskSkip] = useState(false);
  const [reopening, setReopening] = useState(false);
  /** After the submit the answers fold into headings; one section opens at a time. */
  const [openAnswer, setOpenAnswer] = useState<string | null>(null);

  const editable = isEditable(project.status);
  // Until when friends write: follows the event date in the answers and express production in the order.
  const contributionDeadline = useMemo(() => projectContributionDeadline(product, project), [product, project]);
  const hasEventDateField = useMemo(
    () => steps.some((s) => s.fields.some((f) => f.type === 'date' && f.role === 'eventDate')),
    [steps],
  );
  const active = steps.find((s) => s.id === activeId) ?? steps[0]!;
  const activeIndex = steps.indexOf(active);
  const completed = steps.filter((s) => isStepComplete(s, project.answers[s.id]));
  const incomplete = steps.filter((s) => !completed.includes(s));

  // The style comes first: until it is chosen the questionnaire shows only the style cards.
  const styleTarget = useMemo(() => issueStyleField(product), [product]);
  const style = issueStyleOf(product, project.answers);
  const [changingStyle, setChangingStyle] = useState(false);
  const [pendingStyle, setPendingStyle] = useState<string | null>(null);
  const [styleError, setStyleError] = useState<string | null>(null);
  const needStyle = editable && Boolean(styleTarget) && (!style || changingStyle);
  const styleMissing = editable && Boolean(styleTarget) && !style;
  // Before the deposit the page is a choice — pay now, or first the demo (a few questions → the first pages), or the
  // full questionnaire. Nothing below the card until the customer picks.
  const [mode, setMode] = useState<'choose' | 'demo' | 'full'>('choose');
  const collapsed = project.status === 'draft' && mode === 'choose';
  const inDemo = project.status === 'draft' && mode === 'demo';
  /** The demo questions, step by step (only the steps that have some). */
  // The photo goes right after the name: the cover with their own face is what makes the demo.
  const demoSteps = useMemo(() => {
    const withDemo = steps.map((s) => ({ ...s, fields: s.fields.filter((f) => f.demo) })).filter((s) => s.fields.length > 0);
    const photo = (s: (typeof withDemo)[number]) => s.fields.some((f) => f.type === 'photos');
    return [...withDemo.slice(0, 1), ...withDemo.slice(1).filter(photo), ...withDemo.slice(1).filter((s) => !photo(s))];
  }, [steps]);
  const demoQuestions = demoSteps.reduce((n, s) => n + s.fields.length, 0);
  // The demo is only as good as its cover: build it once the portrait is in.
  const demoPhoto = demoSteps.flatMap((s) => s.fields.filter((f) => f.type === 'photos').map((f) => ({ step: s.id, field: f })))[0];
  const demoBlocker =
    demoPhoto && !isAnswered(demoPhoto.field, project.answers[demoPhoto.step]?.[demoPhoto.field.id])
      ? 'Добавьте портрет выше — без него обложка будет без фото.'
      : null;
  const checkout = useCheckout(editKey);
  // Next to the balance: copies for the friends who wrote, the gift box, express. The top card and the payment panel
  // show and pay the same selection.
  const upsell = useBalanceUpsell(product, project);
  // Demo forms hold part of a step: merge into the latest saved answers so the rest of the step is kept.
  const latest = useRef(project);
  useEffect(() => {
    latest.current = project;
  }, [project]);

  async function pickStyle(value: string) {
    if (!styleTarget) return;
    setPendingStyle(value);
    setStyleError(null);
    try {
      const { step, field } = styleTarget;
      setProject(await browserApi.saveStep(editKey, step.id, { ...project.answers[step.id], [field.id]: value }));
      setChangingStyle(false);
      focusAction(inDemo ? 'demo' : 'questionnaire', { block: 'start', highlight: false });
    } catch (error) {
      setStyleError(error instanceof ApiError ? error.message : 'Не получилось сохранить стиль. Попробуйте ещё раз.');
    } finally {
      setPendingStyle(null);
    }
  }

  /** Moves to a step and brings the questionnaire's top into view (no jump when it is already in the upper part). */
  const goToStep = useCallback((id: string) => {
    setActiveId(id);
    const top = document.getElementById('questionnaire')?.getBoundingClientRect().top ?? 0;
    if (top < 0 || top > window.innerHeight * 0.35) focusAction('questionnaire', { block: 'start', highlight: false });
  }, []);

  // The page remounts on every refresh (payment polling, coming back later): reopen the step the customer was on,
  // or the next one when they finished it. Then remember each step they open.
  useEffect(() => {
    if (restored.current) {
      try {
        localStorage.setItem(stepKey(editKey), activeId);
      } catch {
        // Storage is blocked: the first unfinished step opens instead.
      }
      return;
    }
    restored.current = true;
    let last: string | null = null;
    try {
      last = localStorage.getItem(stepKey(editKey));
    } catch {
      // Same as above.
    }
    if (last) setActiveId(resumeStep(steps, project.answers, last));
    // Only on mount and on step changes; answers are read as they were when the page opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, editKey, steps]);

  // This order goes into "My orders" on this device, with where the customer stopped.
  useEffect(() => {
    const heroName = project.answers.hero?.heroName;
    rememberOrder({
      editKey,
      productId: project.productId,
      productName: product.name,
      subject: project.subject,
      url: `${window.location.origin}${window.location.pathname}`,
      status: project.status,
      done: completed.length,
      total: steps.length,
      resumeTitle: (steps.find((s) => s.id === resumeStep(steps, project.answers, activeId)) ?? null)?.title ?? null,
      style: style ?? null,
      heroName: typeof heroName === 'string' && heroName.trim() ? heroName.trim() : null,
      visitedAt: new Date().toISOString(),
    });
  }, [editKey, project, product.name, completed.length, steps, activeId, style]);

  /** Opens the step to continue with and scrolls to it. */
  const continueQuestionnaire = useCallback(() => {
    setMode('full');
    setActiveId((current) => resumeStep(steps, project.answers, current));
    focusAction('questionnaire', { block: 'start', highlight: false });
  }, [steps, project.answers]);

  // Keep the active step visible in the scrolling step bar on phones.
  const stepBar = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = stepBar.current;
    const tab = bar?.querySelector<HTMLElement>(`[data-step="${activeId}"]`);
    if (!bar || !tab) return;
    bar.scrollTo({ left: tab.offsetLeft - (bar.clientWidth - tab.clientWidth) / 2, behavior: 'smooth' });
  }, [activeId]);

  // Payment is confirmed asynchronously (provider → payments → event → projects); poll until it lands.
  const awaitingStatus = returnedFrom === 'deposit' ? 'draft' : returnedFrom === 'balance' ? 'awaiting_approval' : null;
  const confirming = awaitingStatus !== null && project.status === awaitingStatus;
  const confirmedStatus = returnedFrom === 'deposit' ? 'deposit_paid' : returnedFrom === 'balance' ? 'paid' : null;
  const [attempts, setAttempts] = useState(0);
  useEffect(() => {
    if (!confirming || attempts >= POLL_ATTEMPTS) return;
    const t = setTimeout(() => {
      setAttempts((a) => a + 1);
      router.refresh();
    }, POLL_INTERVAL);
    return () => clearTimeout(t);
  }, [confirming, attempts, router]);

  // Back from paying the deposit: straight to the step to continue with, not the top of the page.
  const [justPaid, setJustPaid] = useState(false);
  useEffect(() => {
    if (returnedFrom === 'deposit' && project.status === 'deposit_paid') {
      setJustPaid(true);
      continueQuestionnaire();
    }
    // Once, when the deposit lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnedFrom, project.status]);

  // Waiting for the deposit (paid in Kaspi, by the bot's invoice or by the studio): notice it without a reload.
  useEffect(() => {
    if (project.status !== 'draft') return;
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      const fresh = await browserApi.project(editKey).catch(() => null);
      if (fresh && fresh.status !== 'draft') {
        setProject(fresh);
        if (fresh.status === 'deposit_paid') {
          setJustPaid(true);
          continueQuestionnaire();
        }
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [project.status, editKey, continueQuestionnaire]);

  /**
   * Layout decisions move the customer on: approved → the pay button in the card on top (with the offer of extras
   * above it); changes requested → the status at the top.
   */
  const onLayoutChange = useCallback((updated: ProjectView) => {
    setProject(updated);
    if (updated.layout?.status === 'approved' && updated.paidAmount < updated.quote.total) focusAction('pay-balance-top');
    else if (updated.layout?.status === 'changes_requested') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  async function takeBack() {
    if (!window.confirm('Вернуть анкету на доработку? Текущий макет отложим, после правок отправите анкету ещё раз. Сделать это можно только один раз.')) return;
    setReopening(true);
    try {
      const updated = await browserApi.reopen(editKey);
      setProject(updated);
      setSkipConfirmed(false);
      focusAction('questionnaire', { block: 'start' });
    } catch (error) {
      setSubmitMessage(error instanceof ApiError ? error.message : 'Не получилось вернуть анкету. Попробуйте ещё раз.');
    } finally {
      setReopening(false);
    }
  }

  const save = useCallback(
    async (stepId: string, answers: StepAnswers) => {
      const updated = await browserApi.saveStep(editKey, stepId, answers);
      setProject(updated);
    },
    [editKey],
  );
  const saveDemo = useCallback(
    (stepId: string, answers: StepAnswers) => save(stepId, { ...latest.current.answers[stepId], ...answers }),
    [save],
  );
  const startDemo = useCallback(() => {
    setMode('demo');
    focusAction('demo', { block: 'start', highlight: false });
  }, []);

  async function submit(sendAnyway = false) {
    setSubmitMessage(null);
    if (incomplete.length > 0 && !skipConfirmed && !sendAnyway) {
      setAskSkip(true);
      focusAction('submit-card', { block: 'center' });
      return;
    }
    setSubmitting(true);
    try {
      const updated = await browserApi.submit(editKey);
      setProject(updated);
      setSubmitErrors({});
      setAskSkip(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (error) {
      if (error instanceof ApiError) {
        setSubmitErrors(error.fields);
        const firstStep = steps.find((s) => Object.keys(scopeErrors(error.fields, s.id)).length > 0);
        if (firstStep) goToStep(firstStep.id);
        setSubmitMessage(firstStep ? `Не хватает ответов в шаге «${firstStep.title}».` : error.message);
      } else {
        setSubmitMessage('Не получилось отправить. Проверьте интернет и попробуйте ещё раз.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  const stepErrors = useMemo(() => scopeErrors(submitErrors, active.id), [submitErrors, active.id]);

  const styleGate = styleTarget ? (
            <div>
              <p className="text-sm text-muted">{style ? 'Сменить стиль' : `Сначала — ${styleTarget.field.label.toLowerCase()}`}</p>
              <h3 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">Выберите {styleTarget.field.label.toLowerCase()}</h3>
              <p className="mt-2 max-w-[60ch] leading-relaxed text-muted">
                От него зависят шрифты, цвета и обложка. С него начинается номер — дальше вопросы.
              </p>
              <div className="mt-6">
                <StylePicker
                  options={styleTarget.field.options}
                  value={style}
                  pending={pendingStyle}
                  onPick={(value) => void pickStyle(value)}
                  Art={STYLE_ART[product.id]}
                  heroName={typeof project.answers.hero?.heroName === 'string' ? project.answers.hero.heroName : project.subject}
                  label={styleTarget.field.label}
                />
              </div>
              {styleError && (
                <div className="mt-4">
                  <Notice tone="danger">{styleError}</Notice>
                </div>
              )}
              {style && (
                <Button variant="ghost" className="mt-4" onClick={() => setChangingStyle(false)}>
                  Оставить как было
                </Button>
              )}
            </div>
  ) : null;
  const styleChip = styleTarget && style ? (

            <p className="mb-3 flex flex-wrap items-center gap-x-2 text-[15px]">
              <span className="text-muted">{styleTarget.field.label}:</span>
              <span className="font-semibold">{styleTarget.field.options.find((o) => o.value === style)?.label}</span>
              <button type="button" className="underline underline-offset-4" onClick={() => setChangingStyle(true)}>
                изменить
              </button>
            </p>
  ) : null;

  return (
    <div className="flex flex-col gap-8 sm:gap-14">
      <header className="flex flex-col gap-5 sm:gap-8">
        <h1 className="font-display text-3xl leading-tight font-semibold sm:text-5xl">{copy.title}</h1>
        <StatusTimeline
          status={project.status}
          label={
            project.status === 'awaiting_approval' && project.layout?.status === 'approved' && project.paidAmount < project.quote.total
              ? 'Макет согласован — осталось оплатить остаток'
              : undefined
          }
        />
        {confirmedStatus === project.status && confirmedStatus !== 'deposit_paid' && (
          <Notice tone="success" title="Оплата получена">
            Спасибо! Мы прислали подтверждение в WhatsApp.
          </Notice>
        )}
        {confirming && attempts >= POLL_ATTEMPTS && (
          <Notice title="Оплата ещё обрабатывается">
            Если деньги списались, ничего делать не нужно: статус обновится в течение нескольких минут.
          </Notice>
        )}
      </header>

      <NextAction
        editKey={editKey}
        project={project}
        done={completed.length}
        total={steps.length}
        resumeTitle={styleMissing ? 'Стиль номера' : (steps.find((s) => s.id === resumeStep(steps, project.answers, activeId)) ?? active).title}
        styleMissing={styleMissing}
        confirming={confirming && attempts < POLL_ATTEMPTS}
        justPaid={justPaid || confirmedStatus === project.status}
        voiceHref={voiceHref}
        onContinue={continueQuestionnaire}
        demoQuestions={demoQuestions}
        demoStarted={demoSteps.some((s) => s.fields.some((f) => isAnswered(f, project.answers[s.id]?.[f.id])))}
        onDemo={startDemo}
        onReview={() => focusAction('issue-preview', { block: 'start' })}
        upsell={upsell}
      />
      <ReactionVideo product={product} project={project} />

      {/* On phones the voice studio is one line in the card above: this banner would push the questions a screen down. */}
      {editable && (
        <Link
          href={voiceHref}
          className="group hidden flex-wrap items-center sm:flex justify-between gap-x-8 gap-y-3 rounded-card bg-ink px-6 py-5 text-bg transition-opacity hover:opacity-90"
        >
          <span>
            <span className="block font-display text-2xl font-semibold">Не хочется печатать? Расскажите голосом</span>
            <span className="mt-1 block max-w-[62ch] leading-relaxed opacity-75">
              Редактор задаст вопросы вслух и сам заполнит анкету. Фото можно перетащить на экран, макет придёт через пару минут после разговора.
            </span>
          </span>
          <span className="font-semibold underline decoration-2 underline-offset-4">Открыть голосовую студию</span>
        </Link>
      )}
      <LayoutReview editKey={editKey} project={project} onChange={onLayoutChange} />
      {project.canReopen && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-surface p-5">
          <p className="max-w-[60ch] leading-relaxed text-muted">
            Вспомнили что-то важное или хотите заменить фото? Анкету можно один раз вернуть на доработку — текущий макет отложим
            и соберём новый после повторной отправки.
          </p>
          <Button variant="secondary" loading={reopening} onClick={() => void takeBack()}>
            Вернуть анкету на доработку
          </Button>
        </section>
      )}
      {/* Before the first layout the draft shows what the texts will be; after it, the layout says it all. */}
      {project.draft && !project.layout && <DraftPreview draft={project.draft} cardsTitle={copy.draftCardsTitle} />}

      {inDemo && (
        <section id="demo" aria-labelledby="demo-title" className="min-w-0 scroll-mt-6">
          {needStyle && styleTarget ? (
            styleGate
          ) : (
            <>
              <p className="text-sm text-muted">Демо · {demoQuestions} {demoQuestions < 5 ? 'вопроса' : 'вопросов'} · 3 минуты</p>
              <h2 id="demo-title" className="mt-1 font-display text-2xl font-semibold sm:text-3xl">
                {demoQuestions} ответов — и вы увидите свой журнал
              </h2>
              <p className="mt-2 mb-6 max-w-[60ch] leading-relaxed text-muted">
                Добавьте портрет крупным планом — он встанет на обложку. Всё сохранится и после предоплаты перейдёт в полную анкету.
              </p>
              {styleChip}
              <div className="mt-6 flex flex-col gap-10">
                {demoSteps.map((step) => (
                  <div key={step.id}>
                    <h3 className="mb-5 font-display text-xl font-semibold">{step.title}</h3>
                    <StepForm
                      key={`demo:${step.id}:${style ?? ''}`}
                      step={step}
                      saved={project.answers[step.id]}
                      readOnly={false}
                      externalErrors={{}}
                      onSave={(answers) => saveDemo(step.id, answers)}
                    />
                  </div>
                ))}
              </div>
              <div id="issue-preview" className="mt-12 scroll-mt-6">
                <IssuePreview
                  editKey={editKey}
                  project={project}
                  demoBlocker={demoBlocker}
                  after={
                    // One way on from the demo: the deposit. The full questionnaire opens right after it.
                    <div>
                      <h3 className="font-display text-xl font-semibold sm:text-2xl">Нравится? Соберём весь номер</h3>
                      <p className="mt-2 max-w-[60ch] leading-relaxed text-muted">
                        Предоплата {formatTenge(project.quote.deposit)} — и сразу откроются полная анкета, ссылка для друзей и превью всех
                        страниц. Ваши ответы уже там. Остаток — только после того, как одобрите макет.
                      </p>
                      <Button size="lg" className="mt-4 w-full sm:w-auto" loading={checkout.pending === 'deposit'} onClick={() => void checkout.pay('deposit')}>
                        Внести предоплату {formatTenge(project.quote.deposit)}
                      </Button>
                      {checkout.error && (
                        <div className="mt-3">
                          <Notice tone="danger">{checkout.error}</Notice>
                        </div>
                      )}
                    </div>
                  }
                />
              </div>
            </>
          )}
        </section>
      )}

      {!collapsed && !inDemo && (
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <section id="questionnaire" aria-labelledby="questionnaire-title" className="min-w-0 scroll-mt-6">
          <h2 id="questionnaire-title" className="sr-only">
            Анкета
          </h2>
          {needStyle && styleTarget ? (
            styleGate
          ) : editable ? (
            <>
          {styleChip}
          {/* Sticky on the way down a long step: where am I, what is done, jump anywhere. */}
          <nav
            ref={stepBar}
            aria-label="Шаги анкеты"
            className="sticky top-0 z-20 -mx-4 overflow-x-auto bg-bg/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-bg/85 sm:mx-0 sm:px-0 lg:static lg:bg-transparent lg:backdrop-blur-none"
          >
            <ol className="flex min-w-max gap-2 border-b border-line sm:min-w-0 sm:flex-wrap">
              {steps.map((step, i) => {
                const isActive = step.id === active.id;
                const done = completed.includes(step);
                const hasError = Object.keys(scopeErrors(submitErrors, step.id)).length > 0;
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      data-step={step.id}
                      onClick={() => goToStep(step.id)}
                      aria-current={isActive ? 'step' : undefined}
                      className={cn(
                        '-mb-px flex items-center gap-2 border-b-2 px-3 py-3 text-[15px] transition-colors',
                        isActive ? 'border-ink font-semibold' : 'border-transparent text-muted hover:text-ink',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'flex size-6 items-center justify-center rounded-full border text-xs',
                          hasError ? 'border-danger text-danger' : done ? 'border-ink bg-ink text-bg' : 'border-line',
                        )}
                      >
                        {done && !hasError ? '✓' : i + 1}
                      </span>
                      {step.title}
                      <span className="sr-only">{done ? ', заполнен' : ', не заполнен'}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className="mt-6 sm:mt-8">
            {justPaid && (
              <p className="mb-3 text-[15px] font-medium text-success">✓ Предоплата получена — продолжайте с этого раздела.</p>
            )}
            <p className="text-sm text-muted">
              Шаг {activeIndex + 1} из {steps.length}
              {completed.includes(active) && ' · заполнен'}
            </p>
            <h3 className="mt-1 font-display text-2xl font-semibold sm:text-3xl">{active.title}</h3>
            {active.description && <p className="mt-2 max-w-[60ch] leading-relaxed text-muted">{active.description}</p>}
            <div className="mt-8">
              <StepForm
                key={`${active.id}:${style ?? ''}`}
                step={active}
                saved={project.answers[active.id]}
                readOnly={!editable}
                externalErrors={stepErrors}
                onSave={(answers) => save(active.id, answers)}
              />
            </div>
          </div>

          {/* The next step is the main action of every step: filled, large, full width on phones. Back stays quiet. */}
          <div className="mt-10 flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
            {activeIndex > 0 ? (
              <Button variant="ghost" className="self-start" onClick={() => goToStep(steps[activeIndex - 1]!.id)}>
                ← Назад: {steps[activeIndex - 1]!.title}
              </Button>
            ) : (
              <span className="hidden sm:block" />
            )}
            {activeIndex < steps.length - 1 ? (
              <Button size="lg" className="w-full justify-between! gap-6 whitespace-normal! sm:w-auto" onClick={() => goToStep(steps[activeIndex + 1]!.id)}>
                <span className="text-left">
                  <span className="block text-xs font-normal opacity-75">
                    Шаг {activeIndex + 2} из {steps.length}
                  </span>
                  Дальше: {steps[activeIndex + 1]!.title}
                </span>
                <span aria-hidden className="text-2xl leading-none">
                  →
                </span>
              </Button>
            ) : (
              <Button
                size="lg"
                className="w-full justify-between! gap-6 whitespace-normal! sm:w-auto"
                onClick={() => focusAction(project.status === 'draft' ? 'pay-deposit-top' : 'issue-preview', { block: 'center' })}
              >
                {project.status === 'draft' ? 'Готово — к предоплате' : 'Проверить превью и отправить'}
                <span aria-hidden className="text-2xl leading-none">
                  ↓
                </span>
              </Button>
            )}
          </div>
            </>
          ) : (
            // After the submit the answers fold into headings: one section opens at a time, read-only.
            <div className="divide-y divide-line rounded-card border border-line bg-surface">
              <p className="px-5 py-4 text-sm text-muted">Ваши ответы — нажмите на раздел, чтобы посмотреть.</p>
              {steps.map((step) => {
                const open = openAnswer === step.id;
                return (
                  <div key={step.id}>
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenAnswer(open ? null : step.id)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-bg"
                    >
                      <span className="font-medium">{step.title}</span>
                      <span aria-hidden className={cn('text-muted transition-transform', open && 'rotate-180')}>
                        ⌄
                      </span>
                    </button>
                    {open && (
                      <div className="px-5 pb-6">
                        <StepForm step={step} saved={project.answers[step.id]} readOnly externalErrors={{}} onSave={async () => {}} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Fill in → look through the issue built from the answers → send. Before the deposit: how to unlock it. */}
          {editable && !needStyle && !project.layout?.status?.match(/pending|approved/) && (
            <div id="issue-preview" className="mt-12 scroll-mt-16">
              <IssuePreview editKey={editKey} project={project} demoAvailable={demoQuestions > 0} />
            </div>
          )}

          {editable && !needStyle && project.status !== 'draft' && (
            <div id="submit-card" className="mt-8 scroll-mt-16 rounded-card border-2 border-ink p-6">
              <h3 className="font-display text-2xl font-semibold">
                {completed.length === steps.length ? 'Всё готово к отправке' : `Заполнено ${completed.length} из ${steps.length}`}
              </h3>
              <p className="mt-2 max-w-[60ch] leading-relaxed text-muted">
                {`Сначала пролистайте превью выше и поправьте ответы, если нужно. ${copy.submitHint}`}
              </p>
              {incomplete.length > 0 && project.status === 'deposit_paid' && (
                <div className="mt-4">
                  <Notice tone={askSkip ? 'danger' : 'info'} title={askSkip ? 'Не всё заполнено — точно отправить?' : 'Ещё не заполнено'}>
                    <span className="mt-1 flex flex-wrap gap-2">
                      {incomplete.map((step) => (
                        <button
                          key={step.id}
                          type="button"
                          className="inline-flex min-h-10 items-center rounded-full border border-current/30 px-3.5 text-[15px] transition-colors hover:border-current"
                          onClick={() => goToStep(step.id)}
                        >
                          {step.title}
                        </button>
                      ))}
                    </span>
                    <span className="mt-3 block">
                      Чем больше ответов и фото, тем насыщеннее получится результат — пустые разделы заменим другими материалами.
                    </span>
                    {askSkip && (
                      <span className="mt-3 flex flex-wrap gap-3">
                        <Button variant="secondary" onClick={() => goToStep(incomplete[0]!.id)}>
                          Заполнить «{incomplete[0]!.title}»
                        </Button>
                        <Button
                          onClick={() => {
                            setSkipConfirmed(true);
                            setAskSkip(false);
                            void submit(true);
                          }}
                        >
                          Отправить как есть
                        </Button>
                      </span>
                    )}
                  </Notice>
                </div>
              )}
              {submitMessage && (
                <div className="mt-4">
                  <Notice tone="danger">{submitMessage}</Notice>
                </div>
              )}
              <Button
                id="submit-button"
                size="lg"
                className="mt-5 w-full sm:w-auto"
                loading={submitting}
                disabled={project.status !== 'deposit_paid'}
                onClick={() => void submit()}
              >
                {copy.submitLabel}
              </Button>
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-5 lg:sticky lg:top-6">
          {/* Before the deposit the pay button lives in the card on top: no payment form under the questions. */}
          {project.status !== 'draft' && <PaymentPanel editKey={editKey} project={project} confirming={confirming && attempts < POLL_ATTEMPTS} upsell={upsell} />}
          {product.collaboration.enabled && (
            <InvitePanel
              product={product}
              subject={project.subject}
              heroKind={typeof project.answers.hero?.heroKind === 'string' ? project.answers.hero.heroKind : undefined}
              url={inviteUrl}
              contributions={project.contributions}
              deadline={contributionDeadline}
              askEventDate={hasEventDateField && !eventDateOf(product, project.answers)}
              accepting={editable}
            />
          )}
          <History items={project.history} />
        </aside>
      </div>

      )}

      {!collapsed && !inDemo && <Contributions product={product} items={project.contributions} noun={product.collaboration.contributorNoun} />}
    </div>
  );
}
