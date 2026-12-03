'use client';

import { spellTicket } from './queue';

/* -------------------------------------------------------------------------- */
/* Call announcements: a two-tone chime plus speech, using only browser APIs. */
/* Browsers block audio until the page has had one click or key press.        */
/* -------------------------------------------------------------------------- */

let ctx: AudioContext | null = null;
let speechPrimed = false;
let voicesReady = false;
let chimeSpeechTimer: number | undefined;
let cancelSpeakTimer: number | undefined;
const activeUtterances = new Set<SpeechSynthesisUtterance>();

function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

function ensureVoicesLoaded() {
  if (voicesReady || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  voicesReady = true;
  const synth = window.speechSynthesis;
  synth.getVoices();
  synth.addEventListener?.('voiceschanged', () => {
    synth.getVoices();
  });
}

function primeSpeech() {
  if (speechPrimed || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    ensureVoicesLoaded();
    const synth = window.speechSynthesis;
    if (synth.paused) synth.resume();
    // Speaking a silent utterance inside a user gesture unlocks speechSynthesis
    // for later background/storage-triggered announcements in Chromium and Safari.
    const u = new SpeechSynthesisUtterance('');
    u.volume = 0;
    u.lang = 'en-GB';
    activeUtterances.add(u);
    u.onend = () => {
      activeUtterances.delete(u);
      speechPrimed = true;
    };
    u.onerror = () => {
      activeUtterances.delete(u);
    };
    synth.speak(u);
    speechPrimed = true;
  } catch {
    /* speech is optional */
  }
}

/**
 * Unlocks Web Audio (and Speech Synthesis when triggered from a user gesture).
 * Resolves true when sound can play.
 */
export async function unlockAudio(fromGesture = false): Promise<boolean> {
  try {
    ensureVoicesLoaded();
    if (fromGesture) primeSpeech();
    const c = audioContext();
    if (!c) return false;
    if (c.state === 'suspended') await c.resume();
    return c.state === 'running';
  } catch {
    return false;
  }
}

export function isSpeechPrimed(): boolean {
  return speechPrimed;
}

export function audioReady(): boolean {
  return ctx?.state === 'running';
}

export function playChime() {
  try {
    const c = audioContext();
    if (!c || c.state !== 'running') return;
    [880, 659.25].forEach((freq, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      const start = c.currentTime + i * 0.35;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.3, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(start);
      osc.stop(start + 0.65);
    });
  } catch {
    /* audio is optional */
  }
}

/**
 * The spoken call. A device with a Yoruba voice reads the written Ogu (Egun) /
 * Yoruba greeting; other voices read a phonetic version so it still sounds right.
 * Names are never read out in the waiting room, only ticket and desk.
 */
export function buildCallText(ticketNo: string, deskLabel: string) {
  return {
    display: `Mì kú àbọ̀ / Ẹ káàbọ̀! Ticket ${ticketNo}. Ó ti kan yín báyìí. Please proceed to ${deskLabel}.`,
    spoken: `Mee koo ah-boh. Eh kah-ah-boh! Ticket ${spellTicket(ticketNo)}. Oh tee kahn yeen bah-yee. Please proceed to ${deskLabel}.`,
  };
}

function pickVoice(voices: SpeechSynthesisVoice[]): { voice?: SpeechSynthesisVoice; isYoruba: boolean } {
  const yoruba = voices.find((v) => v.lang.toLowerCase().startsWith('yo'));
  if (yoruba) return { voice: yoruba, isYoruba: true };

  // Explicitly select an English voice (preferring local OS voices for reliability)
  // because <html lang="en-NG"> can cause browsers without an en-NG voice to stay silent.
  const enVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  const ordered = [
    ...enVoices.filter((v) => v.localService),
    ...enVoices.filter((v) => !v.localService),
  ];
  for (const lang of ['en-ng', 'en-gb', 'en-us']) {
    const match = ordered.find((v) => v.lang.toLowerCase() === lang);
    if (match) return { voice: match, isYoruba: false };
  }
  const fallback = ordered[0] ?? voices.find((v) => v.default) ?? voices[0];
  return { voice: fallback, isYoruba: false };
}

function speakAnnouncement(ticketNo: string, deskLabel: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  const synth = window.speechSynthesis;
  const text = buildCallText(ticketNo, deskLabel);

  const enqueue = () => {
    try {
      if (synth.paused) synth.resume();
      const voices = synth.getVoices();
      const { voice, isYoruba } = pickVoice(voices);
      const utterance = new SpeechSynthesisUtterance(isYoruba ? text.display : text.spoken);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = 'en-GB';
      }
      utterance.rate = 0.88;
      utterance.volume = 1;

      // Hold a reference until speech finishes so Chromium does not GC the utterance mid-call.
      activeUtterances.add(utterance);
      const cleanup = () => activeUtterances.delete(utterance);
      utterance.onend = cleanup;
      utterance.onerror = cleanup;

      synth.speak(utterance);
    } catch {
      /* speech is optional */
    }
  };

  if (cancelSpeakTimer !== undefined) {
    window.clearTimeout(cancelSpeakTimer);
    cancelSpeakTimer = undefined;
  }

  // Chromium silently drops a new utterance if speak() is called synchronously after cancel().
  if (synth.speaking || synth.pending) {
    activeUtterances.clear();
    synth.cancel();
    cancelSpeakTimer = window.setTimeout(() => {
      cancelSpeakTimer = undefined;
      enqueue();
    }, 80);
  } else {
    enqueue();
  }
}

export function announceCall(ticketNo: string, deskLabel: string) {
  playChime();
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  if (chimeSpeechTimer !== undefined) {
    window.clearTimeout(chimeSpeechTimer);
  }
  chimeSpeechTimer = window.setTimeout(() => {
    chimeSpeechTimer = undefined;
    speakAnnouncement(ticketNo, deskLabel);
  }, 900);
}
