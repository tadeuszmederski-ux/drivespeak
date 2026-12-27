// Car Bluetooth Audio, WebAudio Chimes, Wake Lock, Navigation Interruption Guard, MediaSession, TTS & Continuous ASR

let audioCtx = null;
let wakeLockSentinel = null;
let wakeLockWanted = false;
let silentAudioEl = null;
let activeRecognition = null;
let activeUtterance = null; // Prevents Chromium V8 garbage-collecting SpeechSynthesisUtterance mid-speech!

// Navigation / external audio focus interruption tracking
let mediaSessionWanted = false;
let intentionalAudioPause = false;
let externalInterruptHandlers = {
  onInterrupt: null,
  onResume: null
};

export function setExternalAudioInterruptHandlers({ onInterrupt, onResume } = {}) {
  externalInterruptHandlers.onInterrupt = onInterrupt || null;
  externalInterruptHandlers.onResume = onResume || null;
}

function ensureAudioContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) {
      audioCtx = new Ctx();
      audioCtx.addEventListener('statechange', () => {
        if (!mediaSessionWanted) return;
        if (audioCtx.state === 'interrupted' || (audioCtx.state === 'suspended' && !intentionalAudioPause)) {
          externalInterruptHandlers.onInterrupt?.('audio-context');
        } else if (audioCtx.state === 'running') {
          externalInterruptHandlers.onResume?.('audio-context');
        }
      });
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playToneSequence(notes) {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const { freq, start, dur, gain = 0.14, type = 'sine' } of notes) {
    try {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.exponentialRampToValueAtTime(gain, now + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    } catch {}
  }
}

/** Crisp 2-note chime: "Microphone open — speak now" */
export function playListenChime() {
  playToneSequence([
    { freq: 523.25, start: 0.0, dur: 0.09, gain: 0.14 },
    { freq: 698.46, start: 0.09, dur: 0.13, gain: 0.16 }
  ]);
}

/** Pleasant ascending major chord: "Good answer!" */
export function playSuccessChime() {
  playToneSequence([
    { freq: 523.25, start: 0.0, dur: 0.09, gain: 0.13 },
    { freq: 659.25, start: 0.08, dur: 0.09, gain: 0.14 },
    { freq: 783.99, start: 0.16, dur: 0.18, gain: 0.16 }
  ]);
}

/** Gentle neutral double-tone: "Listen to model / try again" */
export function playRetryChime() {
  playToneSequence([
    { freq: 440.0, start: 0.0, dur: 0.1, gain: 0.11 },
    { freq: 370.0, start: 0.11, dur: 0.14, gain: 0.11 }
  ]);
}

/** Subtle chime when pausing for GPS Navigation */
export function playNavPauseChime() {
  playToneSequence([
    { freq: 587.33, start: 0.0, dur: 0.07, gain: 0.09 },
    { freq: 440.0, start: 0.08, dur: 0.09, gain: 0.09 }
  ]);
}

/** Celebratory 4-note chord: "Lesson or Progress Test finished!" */
export function playFinishChime() {
  playToneSequence([
    { freq: 523.25, start: 0.0, dur: 0.1, gain: 0.13 },
    { freq: 659.25, start: 0.1, dur: 0.1, gain: 0.14 },
    { freq: 783.99, start: 0.2, dur: 0.12, gain: 0.15 },
    { freq: 1046.5, start: 0.33, dur: 0.26, gain: 0.17 }
  ]);
}

// ======================== SCREEN WAKE LOCK ========================

export async function acquireWakeLock() {
  wakeLockWanted = true;
  if (!('wakeLock' in navigator)) return false;
  try {
    if (wakeLockSentinel && !wakeLockSentinel.released) return true;
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
    return true;
  } catch {
    return false;
  }
}

export async function releaseWakeLock() {
  wakeLockWanted = false;
  if (wakeLockSentinel) {
    try {
      await wakeLockSentinel.release();
    } catch {}
    wakeLockSentinel = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wakeLockWanted) {
    acquireWakeLock();
  }
});

// ======================== STEERING WHEEL MEDIA SESSION & ANDROID AUDIOFOCUS WATCHER ========================

function createSilentWavDataUri() {
  // 0.5 sec 8kHz mono 8-bit silent WAV so Android activates AVRCP / steering wheel controls & AudioFocus
  const sampleRate = 8000;
  const numSamples = 4000;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);
  for (let i = 0; i < numSamples; i++) view.setUint8(44 + i, 128);

  let binary = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return 'data:audio/wav;base64,' + btoa(binary);
}

export function initMediaSession({ onPlay, onPause, onNext, onPrev }) {
  if (!silentAudioEl) {
    silentAudioEl = new Audio(createSilentWavDataUri());
    silentAudioEl.loop = true;
    silentAudioEl.volume = 0.01;

    // Detect OS / Android AudioFocus loss when Google Maps, Waze, Yanosik or phone call interrupts audio!
    silentAudioEl.addEventListener('pause', () => {
      if (mediaSessionWanted && !intentionalAudioPause) {
        externalInterruptHandlers.onInterrupt?.('audiofocus-loss');
      }
    });

    silentAudioEl.addEventListener('play', () => {
      if (mediaSessionWanted && !intentionalAudioPause) {
        externalInterruptHandlers.onResume?.('audiofocus-regain');
      }
    });
  }
  if (!('mediaSession' in navigator)) return;

  const safeSet = (action, handler) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {}
  };

  safeSet('play', () => onPlay && onPlay());
  safeSet('pause', () => onPause && onPause());
  safeSet('nexttrack', () => onNext && onNext());
  safeSet('previoustrack', () => onPrev && onPrev());
}

export function setMediaSessionActive(active, { pauseForMic = false } = {}) {
  mediaSessionWanted = active;
  if (!silentAudioEl) return;
  if (active && !pauseForMic) {
    intentionalAudioPause = false;
    silentAudioEl.play().catch(() => {});
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
  } else {
    intentionalAudioPause = true;
    silentAudioEl.pause();
    if ('mediaSession' in navigator && !active) {
      navigator.mediaSession.playbackState = 'paused';
    }
  }
}

export function updateCarDisplayMetadata({ title, subtitle, category }) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'DriveSpeak Hands-Free',
      artist: subtitle || 'Trener angielskiego',
      album: category || 'DriveSpeak'
    });
  } catch {}
}

// ======================== DUAL-LANGUAGE TTS (PL & EN) ========================

let cachedVoices = [];

function refreshVoices() {
  if ('speechSynthesis' in window) {
    cachedVoices = window.speechSynthesis.getVoices() || [];
  }
}

if ('speechSynthesis' in window) {
  refreshVoices();
  window.speechSynthesis.onvoiceschanged = refreshVoices;
}

function pickBestVoice(langCode) {
  if (!cachedVoices.length) refreshVoices();
  const target = langCode.toLowerCase();
  const prefix = target.split('-')[0];

  // Prefer Google or Microsoft Natural voices on Android / Pixel 9 Pro / Windows Chrome & Edge
  return (
    cachedVoices.find(
      (v) =>
        v.lang.toLowerCase().replace('_', '-') === target &&
        (v.name.toLowerCase().includes('google') || v.name.toLowerCase().includes('natural'))
    ) ||
    cachedVoices.find((v) => v.lang.toLowerCase().replace('_', '-') === target) ||
    cachedVoices.find(
      (v) =>
        v.lang.toLowerCase().startsWith(prefix) &&
        (v.name.toLowerCase().includes('google') || v.name.toLowerCase().includes('natural'))
    ) ||
    cachedVoices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    null
  );
}

export function cancelAllSpeechAndMic() {
  activeUtterance = null;
  if ('speechSynthesis' in window) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {}
  }
  if (activeRecognition) {
    const rec = activeRecognition;
    activeRecognition = null;
    try {
      rec.abort();
    } catch {}
  }
}

/**
 * Speak text in Polish or English.
 * Fixes Windows Chromium bug where synchronous cancel() + speak() swallows audio,
 * prevents V8 GC from dropping utterances, and detects GPS Navigation TTS preemption!
 * Returns: { ok: boolean, interruptedBySystem?: boolean }
 */
export function speakText(text, { lang = 'pl-PL', rate = 1.0, signal } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted || !text) {
      resolve({ ok: false });
      return;
    }
    if (!('speechSynthesis' in window)) {
      setTimeout(() => resolve({ ok: false }), 600);
      return;
    }

    let settled = false;
    let watchdog = null;
    let startDelayTimer = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (watchdog) clearTimeout(watchdog);
      if (startDelayTimer) clearTimeout(startDelayTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (activeUtterance === utter) activeUtterance = null;
      resolve(typeof result === 'boolean' ? { ok: result } : result);
    };

    const onAbort = () => {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {}
      finish({ ok: false, aborted: true });
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const utter = new SpeechSynthesisUtterance(text);
    activeUtterance = utter;
    utter.lang = lang;
    utter.rate = Math.max(0.65, Math.min(1.35, rate));
    const voice = pickBestVoice(lang);
    if (voice) utter.voice = voice;

    utter.onend = () => finish({ ok: true });
    utter.onerror = (ev) => {
      const errCode = ev?.error || '';
      // If NOT aborted by our app, 'interrupted' or 'audio-busy' means Google Maps / Waze / system TTS took over!
      if (!signal?.aborted && (errCode === 'interrupted' || errCode === 'audio-busy')) {
        externalInterruptHandlers.onInterrupt?.('tts-preempted');
        finish({ ok: false, interruptedBySystem: true });
        return;
      }
      finish({ ok: false, error: errCode });
    };

    const launchSpeak = () => {
      if (settled || signal?.aborted) return;
      try {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        const estMs = Math.max(5000, Math.round((text.length * 130) / utter.rate) + 3000);
        watchdog = setTimeout(() => finish({ ok: true }), estMs);
        window.speechSynthesis.speak(utter);
      } catch {
        finish({ ok: false });
      }
    };

    try {
      // Only call cancel() if something is actually speaking/pending, and wait 75ms before speak()
      // so Windows Chrome/Edge doesn't drop the new utterance!
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
        startDelayTimer = setTimeout(launchSpeak, 75);
      } else {
        launchSpeak();
      }
    } catch {
      finish({ ok: false });
    }
  });
}

export function isSystemSpeechBusy() {
  return Boolean('speechSynthesis' in window && window.speechSynthesis.speaking);
}

export function sleepMs(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

// ======================== CONTINUOUS SPEECH RECOGNITION (WAITS FOR START & FULL END) ========================

export function isSpeechRecognitionAvailable() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Open microphone for a full spoken English sentence:
 * - Waits patiently up to `maxWaitSec` (e.g. 14s) for the driver to START speaking (restarting automatically
 *   if Chrome's internal 3-4s `no-speech` timeout closes the mic prematurely!).
 * - Uses `continuous = true` so mid-sentence thinking pauses ("I'm stuck in traffic... [pause] ...I'll be there...")
 *   NEVER cut off the driver!
 * - Waits `postSpeechSilenceSec` (e.g. 3.5s, automatically stretched by +1.3s if spoken words < 75% of target sentence length)
 *   after the LAST word before finishing!
 */
export function listenForSpeech({
  lang = 'en-US',
  maxWaitSec = 14,
  postSpeechSilenceSec = 3.5,
  expectedWords = 8,
  onInterim,
  onPhaseHint,
  signal
} = {}) {
  return new Promise((resolve) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || signal?.aborted) {
      resolve({ transcripts: [], error: !SR ? 'unsupported' : 'aborted' });
      return;
    }

    // Pause silent keep-alive audio while mic is open for clean Bluetooth HFP profile switch
    setMediaSessionActive(true, { pauseForMic: true });

    let settled = false;
    let hasStartedSpeaking = false;
    const listenStartedAt = Date.now();
    const initialDeadlineMs = Math.max(6, maxWaitSec) * 1000;
    const maxTotalSpeakingMs = 28000; // generous 28s ceiling once driver is actively speaking

    // Store finalized chunks in sequence + best alternatives for single-utterance accuracy
    const committedPrimaryChunks = [];
    const committedAlt1Chunks = [];
    let currentInterim = '';

    let waitStartTimer = null;
    let postSpeechTimer = null;
    let maxSpeakingTimer = null;
    let recognition = null;
    let stoppingIntentionally = false;

    const buildCombinedTranscripts = () => {
      const fullPrimary = [...committedPrimaryChunks, currentInterim]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' ')
        .trim();

      const fullAlt1 = [...committedAlt1Chunks, currentInterim]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' ')
        .trim();

      const out = [];
      if (fullPrimary) out.push(fullPrimary);
      if (fullAlt1 && fullAlt1 !== fullPrimary) out.push(fullAlt1);
      return out;
    };

    const cleanupAndResolve = (payload) => {
      if (settled) return;
      settled = true;
      stoppingIntentionally = true;
      if (waitStartTimer) clearTimeout(waitStartTimer);
      if (postSpeechTimer) clearTimeout(postSpeechTimer);
      if (maxSpeakingTimer) clearTimeout(maxSpeakingTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (recognition) {
        if (activeRecognition === recognition) activeRecognition = null;
        try {
          recognition.onend = null;
          recognition.onerror = null;
          recognition.onresult = null;
          recognition.abort();
        } catch {}
      }
      if (!signal?.aborted && mediaSessionWanted) {
        setMediaSessionActive(true, { pauseForMic: false });
      }
      resolve(payload);
    };

    const finishWithCollectedSpeech = () => {
      stoppingIntentionally = true;
      try {
        recognition?.stop();
      } catch {}
      // Give Chrome 180ms to flush any trailing final word before resolving
      setTimeout(() => {
        const transcripts = buildCombinedTranscripts();
        cleanupAndResolve({
          transcripts,
          error: transcripts.length ? null : 'no-speech'
        });
      }, 180);
    };

    const onAbort = () => {
      cleanupAndResolve({ transcripts: [], error: 'aborted' });
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    // Timer 1: Wait up to maxWaitSec for the driver to START speaking
    waitStartTimer = setTimeout(() => {
      if (!hasStartedSpeaking) {
        finishWithCollectedSpeech();
      }
    }, initialDeadlineMs);

    const schedulePostSpeechSilenceTimer = () => {
      if (postSpeechTimer) clearTimeout(postSpeechTimer);
      const currentText = buildCombinedTranscripts()[0] || '';
      const spokenWordCount = currentText ? currentText.split(/\s+/).filter(Boolean).length : 0;

      // Short voice command (1 word like "skip", "repeat", "hint", "pause") -> snappier 1.7s response
      const singleWord = currentText.toLowerCase().replace(/[^a-ząćęłńóśźż]/g, '');
      const isLikelyCommand =
        spokenWordCount === 1 &&
        ['skip', 'next', 'repeat', 'again', 'hint', 'help', 'pause', 'stop', 'slower', 'test', 'dalej', 'powtorz', 'powtórz', 'podpowiedz', 'podpowiedź', 'pauza'].includes(singleWord);

      let silenceMs = Math.max(2.0, postSpeechSilenceSec) * 1000;
      if (isLikelyCommand) {
        silenceMs = 1650;
      } else if (expectedWords > 3 && spokenWordCount < Math.ceil(expectedWords * 0.72)) {
        // User has only spoken the beginning of the sentence — give extra thinking time mid-sentence!
        silenceMs += 1350;
      }

      postSpeechTimer = setTimeout(() => {
        finishWithCollectedSpeech();
      }, silenceMs);
    };

    const spawnRecognitionInstance = () => {
      if (settled || signal?.aborted) return;

      const rec = new SR();
      recognition = rec;
      activeRecognition = rec;
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 4;

      // Track which result indices in THIS recognition session have already been committed
      let committedUpToIndex = 0;

      rec.onresult = (event) => {
        if (settled) return;

        if (!hasStartedSpeaking) {
          hasStartedSpeaking = true;
          if (waitStartTimer) {
            clearTimeout(waitStartTimer);
            waitStartTimer = null;
          }
          if (onPhaseHint) onPhaseHint('speaking');
          maxSpeakingTimer = setTimeout(() => {
            finishWithCollectedSpeech();
          }, maxTotalSpeakingMs);
        }

        let interimParts = [];
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          if (res.isFinal) {
            if (i >= committedUpToIndex) {
              const t0 = res[0]?.transcript?.trim();
              const t1 = (res[1]?.transcript || res[0]?.transcript || '').trim();
              if (t0) committedPrimaryChunks.push(t0);
              if (t1) committedAlt1Chunks.push(t1);
              committedUpToIndex = i + 1;
            }
          } else {
            const t = res[0]?.transcript?.trim();
            if (t) interimParts.push(t);
          }
        }

        currentInterim = interimParts.join(' ').trim();
        const preview = buildCombinedTranscripts()[0] || '';
        if (preview && onInterim) {
          onInterim(preview);
        }

        // Every new syllable or finalized word resets the post-speech silence timer!
        schedulePostSpeechSilenceTimer();
      };

      rec.onerror = (event) => {
        if (settled) return;
        const code = event?.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          cleanupAndResolve({ transcripts: [], error: 'not-allowed' });
          return;
        }
        if (code === 'audio-capture') {
          // Microphone temporarily grabbed by another app (e.g. phone call / assistant)
          externalInterruptHandlers.onInterrupt?.('mic-busy');
          cleanupAndResolve({ transcripts: [], error: 'interrupted' });
          return;
        }
        // Note: 'no-speech' from Chrome after ~4s is ignored here so `onend` can seamlessly re-open
        // the mic until the user's full `maxWaitSec` expires!
      };

      rec.onend = () => {
        if (settled || stoppingIntentionally || signal?.aborted) return;

        // If user hasn't started speaking yet and there is still >1.2s left in maxWaitSec, keep listening!
        const elapsed = Date.now() - listenStartedAt;
        if (!hasStartedSpeaking && elapsed + 1200 < initialDeadlineMs) {
          setTimeout(() => spawnRecognitionInstance(), 120);
          return;
        }

        // If user WAS speaking and Chrome cut the stream during a mid-sentence pause while postSpeechTimer is still waiting,
        // flush any interim chunk and re-open so they can finish the second half of their sentence!
        if (hasStartedSpeaking && postSpeechTimer) {
          if (currentInterim) {
            committedPrimaryChunks.push(currentInterim);
            committedAlt1Chunks.push(currentInterim);
            currentInterim = '';
          }
          setTimeout(() => spawnRecognitionInstance(), 120);
          return;
        }

        const transcripts = buildCombinedTranscripts();
        cleanupAndResolve({
          transcripts,
          error: transcripts.length ? null : 'no-speech'
        });
      };

      try {
        ensureAudioContext();
        rec.start();
      } catch {
        cleanupAndResolve({ transcripts: buildCombinedTranscripts(), error: 'start-failed' });
      }
    };

    spawnRecognitionInstance();
  });
}
