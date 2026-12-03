'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Volume2, VolumeX } from 'lucide-react';
import { useNow } from '../_lib/client-state';
import { announceCall, isSpeechPrimed, playChime, unlockAudio } from '../_lib/audio';
import { useQueue } from '../_lib/store';
import {
  deptById,
  deskById,
  formatClock,
  formatDate,
  servingList,
  waitingList,
} from '../_lib/queue';
import { LogoMark, focusRing } from './ui';

/** A call stays highlighted as "Now calling" for this long. */
const FRESH_MS = 20_000;

/**
 * Waiting room TV. Permanently dark, read-only, sized for viewing from across
 * the room. The only interaction is an optional click to allow sound.
 */
export function DisplayView() {
  const state = useQueue();
  const now = useNow();
  const [soundOn, setSoundOn] = useState(false);
  const soundRef = useRef(false);

  const serving = state ? servingList(state.patients) : [];
  const hero = serving[0];
  const others = serving.slice(1, 5);
  const upNext = state ? waitingList(state.patients).slice(0, 6) : [];
  const heroDesk = deskById(hero?.deskId);
  const fresh = hero && now ? now - (hero.calledAt ?? 0) < FRESH_MS : false;

  // Sound needs one click or key press on most browsers (kiosk setups may allow it outright)
  useEffect(() => {
    const syncAudio = async (fromGesture: boolean) => {
      const ok = await unlockAudio(fromGesture);
      soundRef.current = ok;
      setSoundOn(ok);
      if (ok && isSpeechPrimed()) {
        window.removeEventListener('click', onGesture);
        window.removeEventListener('keydown', onGesture);
      }
    };
    const onGesture = () => {
      void syncAudio(true);
    };
    // Kiosk browsers may allow audio straight away; otherwise this resolves false
    void syncAudio(false);
    // click and keydown are full user-activation gestures for both WebAudio and speechSynthesis
    window.addEventListener('click', onGesture);
    window.addEventListener('keydown', onGesture);
    return () => {
      window.removeEventListener('click', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, []);

  async function handleSoundButtonClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.stopPropagation();
    const wasOn = soundRef.current;
    const ok = await unlockAudio(true);
    soundRef.current = ok;
    setSoundOn(ok);
    if (!ok) return;
    if (wasOn) {
      announceCall(
        hero?.ticketNo ?? 'GOPD-014',
        heroDesk?.label ?? (hero ? deptById(hero.department).name : 'Consulting Room 1'),
      );
    } else {
      playChime();
    }
  }

  // Announce each new call or recall once
  const callKey = hero ? `${hero.id}:${hero.calledAt}` : '';
  const lastKey = useRef<string | null>(null);
  const loaded = state !== null;
  useEffect(() => {
    if (!loaded) return;
    if (lastKey.current !== null && callKey && callKey !== lastKey.current && soundRef.current && hero) {
      announceCall(hero.ticketNo, heroDesk?.label ?? deptById(hero.department).name);
    }
    lastKey.current = callKey;
    // hero and heroDesk are derived from callKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callKey, loaded]);

  return (
    <div className="dark flex min-h-dvh flex-col bg-canvas text-ink lg:h-dvh lg:overflow-hidden">
      {/* Top bar */}
      <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line px-4 lg:h-20 lg:px-10 xl:h-24 xl:px-12">
        <div className="flex min-w-0 items-center gap-3 lg:gap-4">
          <LogoMark className="h-8 w-8 lg:h-10 lg:w-10 xl:h-12 xl:w-12" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight sm:text-base lg:text-2xl xl:text-3xl">
              Badagry General Hospital
            </p>
            <p className="truncate text-xs text-muted lg:text-base xl:text-lg">Patient Queue · QCare</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-mono text-xl font-semibold leading-none tabular-nums sm:text-2xl lg:text-4xl xl:text-5xl">
            {now ? formatClock(now, true) : '--:--:--'}
          </p>
          <p className="mt-1 text-xs text-muted lg:mt-1.5 lg:text-sm xl:text-base">
            {now ? formatDate(now) : '\u00a0'}
          </p>
        </div>
      </header>

      <main className="grid flex-1 lg:min-h-0 lg:overflow-hidden lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {/* Now serving */}
        <section
          aria-label="Now serving"
          className="@container flex min-w-0 flex-col border-b border-line p-4 lg:min-h-0 lg:overflow-y-auto lg:border-b-0 lg:border-r lg:p-8 xl:p-10 2xl:p-12"
        >
          <p
            className={`inline-flex h-8 w-fit shrink-0 items-center rounded px-4 text-sm font-semibold uppercase tracking-widest lg:h-10 lg:text-lg xl:h-12 xl:text-xl ${
              fresh ? 'bg-brand text-on-brand' : 'border border-line-strong text-muted'
            }`}
          >
            {fresh ? 'Now calling' : 'Now serving'}
          </p>

          {hero ? (
            <>
              <p
                aria-live="polite"
                className="mt-5 font-mono text-[clamp(3.25rem,14cqw,11.5rem)] font-bold leading-none tracking-tight tabular-nums lg:mt-6 xl:mt-8"
              >
                {hero.ticketNo}
              </p>

              <dl className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:mt-8 lg:gap-6 xl:mt-10 xl:gap-8">
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-widest text-muted lg:text-base xl:text-lg">
                    Department
                  </dt>
                  <dd className="mt-1 text-xl font-semibold lg:mt-2 lg:text-2xl xl:text-3xl 2xl:text-4xl">
                    {deptById(hero.department).name}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-semibold uppercase tracking-widest text-muted lg:text-base xl:text-lg">
                    Proceed to
                  </dt>
                  <dd className="mt-1 flex items-center gap-2 text-xl font-semibold text-brand lg:mt-2 lg:gap-3 lg:text-2xl xl:text-3xl 2xl:text-4xl">
                    <ArrowRight className="h-5 w-5 shrink-0 lg:h-7 lg:w-7 xl:h-8 xl:w-8" aria-hidden="true" />
                    <span>{heroDesk?.label ?? '—'}</span>
                  </dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="mt-5 font-mono text-[clamp(3.25rem,14cqw,11.5rem)] font-bold leading-none text-line-strong lg:mt-6 xl:mt-8">
              ---
            </p>
          )}

          {/* Other active desks */}
          {others.length > 0 && (
            <div className="mt-8 lg:mt-auto lg:pt-6 xl:pt-10">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted lg:text-sm xl:text-base">
                Also serving
              </p>
              <ul className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line xl:mt-4 xl:grid-cols-4">
                {others.map((p) => (
                  <li key={p.id} className="min-w-0 bg-canvas p-3 xl:p-4">
                    <p className="font-mono text-lg font-semibold tabular-nums lg:text-xl xl:text-2xl">{p.ticketNo}</p>
                    <p className="mt-1 text-xs leading-snug text-muted lg:text-sm">{deskById(p.deskId)?.label}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Up next */}
        <section aria-label="Up next" className="flex min-w-0 flex-col p-4 lg:min-h-0 lg:overflow-hidden lg:p-8 xl:p-10 2xl:p-12">
          <h2 className="shrink-0 text-sm font-semibold uppercase tracking-widest text-muted lg:text-lg xl:text-xl">
            Up Next
          </h2>
          {upNext.length === 0 ? (
            <p className="mt-6 text-lg text-muted lg:text-2xl">No one is waiting.</p>
          ) : (
            <ol className="mt-4 divide-y divide-line border-y border-line lg:mt-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
              {upNext.map((p, i) => (
                <li
                  key={p.id}
                  className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-4 py-3.5 lg:grid-cols-[2.5rem_minmax(0,1fr)_auto] lg:py-3.5 xl:py-4 2xl:py-5"
                >
                  <span className="font-mono text-sm tabular-nums text-muted lg:text-base xl:text-xl">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="font-mono text-2xl font-semibold leading-none tabular-nums lg:text-3xl xl:text-4xl 2xl:text-5xl">
                    {p.ticketNo}
                  </span>
                  <span className="text-right text-sm text-muted lg:text-base xl:text-xl">
                    {deptById(p.department).short}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>

      {/* Notice bar */}
      <footer className="relative z-10 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line bg-canvas px-4 py-2 text-xs text-muted lg:min-h-14 lg:px-10 lg:text-base xl:min-h-16 xl:px-12 xl:text-lg">
        <p>Keep your ticket number ready. Emergency and priority patients are seen first.</p>
        <button
          type="button"
          onClick={handleSoundButtonClick}
          aria-label={soundOn ? 'Sound on, click to test voice alert' : 'Click to enable sound'}
          className={`inline-flex shrink-0 items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:text-ink ${focusRing}`}
        >
          {soundOn ? (
            <Volume2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <VolumeX className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{soundOn ? 'Sound on · Test voice' : 'Click to enable sound'}</span>
        </button>
      </footer>
    </div>
  );
}
