// Car Bluetooth Audio, WebAudio Chimes, Wake Lock, Steering Wheel MediaSession, TTS & SpeechRecognition

let audioCtx = null;
let wakeLockSentinel = null;
let wakeLockWanted = false;
let silentAudioEl = null;
let activeRecognition = null;

function ensureAudioContext() {
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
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

// ======================== STEERING WHEEL MEDIA SESSION ========================

function createSilentWavDataUri() {
  // 0.5 sec 8kHz mono 8-bit silent WAV so Android activates AVRCP / steering wheel controls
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
  if (!silentAudioEl) return;
  if (active && !pauseForMic) {
    silentAudioEl.play().catch(() => {});
    if ('mediaSession' in navigator) {
      navigator.mediaSession.playbackState = 'playing';
    }
  } else {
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

  // Prefer Google natural voices on Android / Pixel 9 Pro / Chrome
  return (
    cachedVoices.find((v) => v.lang.toLowerCase() === target && v.name.toLowerCase().includes('google')) ||
    cachedVoices.find((v) => v.lang.toLowerCase().replace('_', '-') === target) ||
    cachedVoices.find((v) => v.lang.toLowerCase().startsWith(prefix) && v.name.toLowerCase().includes('google')) ||
    cachedVoices.find((v) => v.lang.toLowerCase().startsWith(prefix)) ||
    null
  );
}

export function cancelAllSpeechAndMic() {
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
  if (activeRecognition) {
    try {
      activeRecognition.abort();
    } catch {}
    activeRecognition = null;
  }
}

/**
 * Speak text in Polish or English with an Android Bluetooth watchdog timeout so it never hangs.
 */
export function speakText(text, { lang = 'pl-PL', rate = 1.0, signal } = {}) {
  return new Promise((resolve) => {
    if (signal?.aborted || !text) {
      resolve(false);
      return;
    }
    if (!('speechSynthesis' in window)) {
      setTimeout(() => resolve(false), 600);
      return;
    }

    let settled = false;
    let watchdog = null;

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      if (watchdog) clearTimeout(watchdog);
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve(ok);
    };

    const onAbort = () => {
      try {
        window.speechSynthesis.cancel();
      } catch {}
      finish(false);
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = lang;
      utter.rate = Math.max(0.65, Math.min(1.35, rate));
      const voice = pickBestVoice(lang);
      if (voice) utter.voice = voice;

      utter.onend = () => finish(true);
      utter.onerror = () => finish(false);

      // Watchdog prevents Chrome Android Bluetooth TTS freeze on dropped onend
      const estMs = Math.max(4500, Math.round((text.length * 125) / utter.rate) + 2500);
      watchdog = setTimeout(() => finish(true), estMs);

      window.speechSynthesis.speak(utter);
    } catch {
      finish(false);
    }
  });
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

// ======================== SPEECH RECOGNITION (ASR) ========================

export function isSpeechRecognitionAvailable() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Open microphone for one spoken English response.
 * Automatically pauses silent MediaSession loop during mic capture so Android HFP Bluetooth mic gets clean audio focus.
 */
export function listenForSpeech({
  lang = 'en-US',
  maxWaitSec = 8,
  onInterim,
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

    const recognition = new SR();
    activeRecognition = recognition;
    recognition.lang = lang;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;

    let settled = false;
    let finalAlternatives = [];
    let latestInterim = '';
    let hardTimer = null;
    let silenceAfterSpeechTimer = null;

    const cleanupAndResolve = (payload) => {
      if (settled) return;
      settled = true;
      if (hardTimer) clearTimeout(hardTimer);
      if (silenceAfterSpeechTimer) clearTimeout(silenceAfterSpeechTimer);
      if (signal) signal.removeEventListener('abort', onAbort);
      if (activeRecognition === recognition) activeRecognition = null;
      // Restore silent MediaSession keep-alive if session wasn't aborted
      if (!signal?.aborted) {
        setMediaSessionActive(true, { pauseForMic: false });
      }
      resolve(payload);
    };

    const onAbort = () => {
      try {
        recognition.abort();
      } catch {}
      cleanupAndResolve({ transcripts: [], error: 'aborted' });
    };

    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    const resetHardTimer = (ms) => {
      if (hardTimer) clearTimeout(hardTimer);
      hardTimer = setTimeout(() => {
        try {
          recognition.stop();
        } catch {}
      }, ms);
    };

    resetHardTimer(Math.max(4, maxWaitSec) * 1000);

    recognition.onresult = (event) => {
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          for (let a = 0; a < res.length; a++) {
            const t = res[a]?.transcript?.trim();
            if (t) finalAlternatives.push(t);
          }
        } else {
          const t = res[0]?.transcript?.trim();
          if (t) interimText += (interimText ? ' ' : '') + t;
        }
      }

      if (interimText) {
        latestInterim = interimText;
        if (onInterim) onInterim(interimText);
        // Extend window while driver is actively speaking a longer sentence
        resetHardTimer(4500);
        if (silenceAfterSpeechTimer) clearTimeout(silenceAfterSpeechTimer);
        silenceAfterSpeechTimer = setTimeout(() => {
          try {
            recognition.stop();
          } catch {}
        }, 2300);
      }
    };

    recognition.onerror = (event) => {
      const code = event?.error || 'unknown';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        cleanupAndResolve({ transcripts: [], error: 'not-allowed' });
      } else if (code === 'no-speech') {
        cleanupAndResolve({
          transcripts: latestInterim ? [latestInterim] : [],
          error: latestInterim ? null : 'no-speech'
        });
      } else {
        cleanupAndResolve({
          transcripts: finalAlternatives.length ? finalAlternatives : latestInterim ? [latestInterim] : [],
          error: code
        });
      }
    };

    recognition.onend = () => {
      const transcripts = finalAlternatives.length
        ? finalAlternatives
        : latestInterim
          ? [latestInterim]
          : [];
      cleanupAndResolve({ transcripts, error: transcripts.length ? null : 'no-speech' });
    };

    try {
      ensureAudioContext();
      recognition.start();
    } catch {
      cleanupAndResolve({ transcripts: [], error: 'start-failed' });
    }
  });
}
