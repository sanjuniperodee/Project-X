'use client';

import type { VoiceIssueTheme } from './extras';

/**
 * While the issue is being made: the pages riffle like a magazine in the press, and the
 * answers of the conversation stream past into it.
 */
export function Assembly({ items, theme }: { items: Array<{ label: string; text: string }>; theme: VoiceIssueTheme }) {
  const stream = items.length > 0 ? [...items, ...items] : [];
  return (
    <div className="flex w-full flex-col items-center gap-5">
      <div aria-hidden className="relative h-28 w-20" style={{ perspective: '900px' }}>
        <span className="absolute inset-0 rounded-[4px] shadow-[0_18px_40px_-14px_rgba(0,0,0,0.9)]" style={{ background: theme.paper }} />
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="voice-riffle absolute inset-0 rounded-[4px] border"
            style={{
              background: theme.paper,
              borderColor: `color-mix(in srgb, ${theme.ink} 12%, transparent)`,
              animationDelay: `${i * 0.8}s`,
            }}
          >
            <span className="absolute inset-x-2 top-3 h-1.5 rounded-full" style={{ background: theme.ink, opacity: 0.7 }} />
            <span className="absolute inset-x-2 top-6 h-1 w-1/2 rounded-full" style={{ background: theme.accent }} />
            <span
              className="absolute inset-x-2 top-9 bottom-3 rounded-[2px]"
              style={{
                background: `color-mix(in srgb, ${theme.ink} 10%, transparent)`,
              }}
            />
          </span>
        ))}
      </div>
      {stream.length > 0 && (
        <div className="w-full max-w-2xl overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_18%,#000_82%,transparent)]">
          <ul className="voice-stream flex w-max gap-2.5">
            {stream.map((item, i) => (
              <li key={i} aria-hidden={i >= items.length} className="shrink-0 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm backdrop-blur-md">
                <span className="text-muted">{item.label}: </span>
                <span className="inline-block max-w-[16rem] truncate align-bottom">{item.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
