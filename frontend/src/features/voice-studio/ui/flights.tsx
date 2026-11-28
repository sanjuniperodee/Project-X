'use client';

import { useLayoutEffect, useRef } from 'react';

/** An answer on its way from the conversation to its slot in the live issue. */
export interface Flight {
  id: number;
  /** Slot to land in (`data-slot`), with the phone strip (`data-slot-fallback`) as a fallback. */
  path: string;
  label: string;
  text: string;
  /** Where it takes off: a chosen variant card, else the line the person said. */
  from?: string;
  /** Place in a volley of answers saved together, to stagger them. */
  delay?: number;
}

const visible = (el: Element | null): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
};

/**
 * One flying answer: a glowing chip that takes off where the answer was given, arcs over the
 * orb and shrinks into its slot. Only transform and opacity are animated.
 */
function FlightChip({ flight, onLanded }: { flight: Flight; onLanded: (flight: Flight) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onLanded);
  useLayoutEffect(() => {
    done.current = onLanded;
  });

  useLayoutEffect(() => {
    const chip = ref.current!;
    const finish = () => done.current(flight);
    const source = (flight.from && document.querySelector(flight.from)) || document.querySelector('[data-flight-source]');
    const slot = document.querySelector(`[data-slot="${CSS.escape(flight.path)}"]`);
    const target = visible(slot) ? slot : document.querySelector('[data-slot-fallback]');
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !visible(target)) {
      finish();
      return;
    }
    const from = visible(source) ? source.getBoundingClientRect() : new DOMRect(window.innerWidth / 2 - 80, window.innerHeight - 220, 160, 40);
    const to = target.getBoundingClientRect();
    const box = chip.getBoundingClientRect();
    const start = {
      x: from.left + from.width / 2 - box.width / 2,
      y: from.top + from.height / 2 - box.height / 2,
    };
    const end = {
      x: to.left + Math.min(to.width, 220) / 2 - box.width / 2,
      y: to.top + Math.min(to.height, 60) / 2 - box.height / 2,
    };
    const mid = { x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) - 120 };
    const scaleEnd = Math.max(0.35, Math.min(1, to.width / box.width));
    const animation = chip.animate(
      [
        {
          transform: `translate(${start.x}px, ${start.y}px) scale(0.6)`,
          opacity: 0,
          filter: 'blur(6px)',
        },
        {
          transform: `translate(${start.x}px, ${start.y - 24}px) scale(1.08)`,
          opacity: 1,
          filter: 'blur(0px)',
          offset: 0.18,
        },
        {
          transform: `translate(${mid.x}px, ${mid.y}px) scale(1)`,
          opacity: 1,
          offset: 0.55,
        },
        {
          transform: `translate(${end.x}px, ${end.y}px) scale(${scaleEnd})`,
          opacity: 0.15,
          filter: 'blur(1px)',
        },
      ],
      {
        duration: 1250,
        delay: (flight.delay ?? 0) * 180,
        easing: 'cubic-bezier(0.45, 0, 0.2, 1)',
        fill: 'both',
      },
    );
    animation.onfinish = finish;
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, [flight]);

  return (
    <div
      ref={ref}
      aria-hidden
      className="fixed top-0 left-0 max-w-[min(320px,80vw)] rounded-full border border-white/60 bg-[#140c26]/90 px-4 py-2 opacity-0 shadow-[0_0_0_1px_var(--c-accent),0_12px_40px_-8px_var(--c-accent)] backdrop-blur-md will-change-transform"
    >
      <p className="text-[10px] tracking-[0.2em] text-muted uppercase">{flight.label}</p>
      <p className="truncate text-sm font-semibold">{flight.text}</p>
    </div>
  );
}

export function FlightLayer({ flights, onLanded }: { flights: Flight[]; onLanded: (flight: Flight) => void }) {
  if (flights.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-40">
      {flights.map((flight) => (
        <FlightChip key={flight.id} flight={flight} onLanded={onLanded} />
      ))}
    </div>
  );
}
