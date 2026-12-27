// Hands-Free Car Driving Session Engine (Zero-Touch Continuous Loop)

import { CATEGORIES } from './data/phrases.js';
import {
  loadSettings,
  saveSettings,
  pickNextCard,
  reviewCardSrs,
  getDeckSummary
} from './srs.js';
import {
  evaluateSpokenAnswer,
  detectVoiceCommand,
  buildSpokenHint
} from './matcher.js';
import {
  acquireWakeLock,
  releaseWakeLock,
  initMediaSession,
  setMediaSessionActive,
  updateCarDisplayMetadata,
  speakText,
  sleepMs,
  listenForSpeech,
  cancelAllSpeechAndMic,
  playListenChime,
  playSuccessChime,
  playRetryChime,
  isSpeechRecognitionAvailable
} from './audio.js';

export class HandsFreeEngine {
  constructor({ onStateChange, onDeckUpdate, onToast }) {
    this.onStateChange = onStateChange;
    this.onDeckUpdate = onDeckUpdate;
    this.onToast = onToast;

    this.settings = loadSettings();
    this.running = false;
    this.abortCtrl = null;
    this.currentPick = null;
    this.lastCardId = null;
    this.sessionCount = 0;
    this.pendingAction = null; // 'repeat' | 'hint' | 'skip'

    this.uiState = {
      running: false,
      phase: 'idle', // 'idle' | 'speaking-pl' | 'listening' | 'thinking' | 'speaking-en' | 'feedback-good' | 'feedback-retry'
      statusLabel: 'Gotowy do jazdy',
      subLabel: 'Dotknij koła, aby włączyć tryb głośnomówiący',
      card: null,
      bucket: null,
      revealEn: false,
      spokenTranscript: '',
      scorePct: null,
      hintText: ''
    };

    initMediaSession({
      onPlay: () => { if (!this.running) this.start(); },
      onPause: () => { if (this.running) this.pause(); },
      onNext: () => { if (this.running) this.triggerSkip(); },
      onPrev: () => { if (this.running) this.triggerRepeat(); }
    });
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    saveSettings(this.settings);
    if (this.onDeckUpdate) this.onDeckUpdate(getDeckSummary(this.settings));
  }

  emit(patch = {}) {
    this.uiState = { ...this.uiState, ...patch, running: this.running };
    if (this.onStateChange) this.onStateChange(this.uiState);
  }

  toggle() {
    if (this.running) {
      this.pause();
    } else {
      this.start();
    }
  }

  async start() {
    if (this.running) return;

    const firstCheck = pickNextCard(this.settings, this.lastCardId);
    if (!firstCheck) {
      if (this.onToast) this.onToast('Wybierz przynajmniej jedną kategorię i poziom z fiszkami.');
      return;
    }

    if (this.settings.mode !== 'passive' && !isSpeechRecognitionAvailable()) {
      if (this.onToast) {
        this.onToast('Przeglądarka nie obsługuje mikrofonu Web Speech — przełączam na Radio Pasywne (użyj Chrome na HTTPS / Pixel 9 Pro).');
      }
      this.updateSettings({ mode: 'passive' });
    }

    this.running = true;
    this.pendingAction = null;
    await acquireWakeLock();
    setMediaSessionActive(true);

    this.runLoop();
  }

  pause({ speakConfirm = false } = {}) {
    if (!this.running) return;
    this.running = false;
    if (this.abortCtrl) {
      this.abortCtrl.abort();
      this.abortCtrl = null;
    }
    cancelAllSpeechAndMic();
    setMediaSessionActive(false);
    releaseWakeLock();

    this.emit({
      phase: 'idle',
      statusLabel: 'Pauza',
      subLabel: 'Dotknij ekranu lub Play na kierownicy, aby wznowić'
    });

    if (speakConfirm) {
      speakText('Pauza.', { lang: 'pl-PL', rate: 1.05 });
    }
  }

  triggerSkip() {
    if (!this.running) return;
    this.pendingAction = 'skip';
    if (this.abortCtrl) this.abortCtrl.abort();
    cancelAllSpeechAndMic();
  }

  triggerRepeat() {
    if (!this.running) return;
    this.pendingAction = 'repeat';
    if (this.abortCtrl) this.abortCtrl.abort();
    cancelAllSpeechAndMic();
  }

  triggerHint() {
    if (!this.running) return;
    this.pendingAction = 'hint';
    if (this.abortCtrl) this.abortCtrl.abort();
    cancelAllSpeechAndMic();
  }

  triggerSlower() {
    const nextRate = this.settings.speechRateEn <= 0.8 ? 1.0 : Number((this.settings.speechRateEn - 0.12).toFixed(2));
    this.updateSettings({ speechRateEn: nextRate });
    if (this.onToast) {
      this.onToast(`Tempo angielskiego lektora: ${Math.round(nextRate * 100)}%`);
    }
  }

  async runLoop() {
    let greetIntro = this.sessionCount === 0;

    while (this.running) {
      // Pick card unless user requested repeat/hint on current card
      const action = this.pendingAction;
      this.pendingAction = null;

      if (!this.currentPick || (action !== 'repeat' && action !== 'hint')) {
        const next = pickNextCard(this.settings, this.lastCardId);
        if (!next) {
          this.pause();
          return;
        }
        this.currentPick = next;
        this.lastCardId = next.card.id;
      }

      const { card, bucket } = this.currentPick;
      const catMeta = CATEGORIES.find((c) => c.id === card.cat);
      this.abortCtrl = new AbortController();
      const { signal } = this.abortCtrl;

      updateCarDisplayMetadata({
        title: card.pl,
        subtitle: `${catMeta ? catMeta.name : card.cat} • ${card.level}`,
        category: 'DriveSpeak Hands-Free'
      });

      if (greetIntro) {
        greetIntro = false;
        const modeIntro =
          this.settings.mode === 'passive'
            ? 'Tryb radia.'
            : this.settings.mode === 'shadowing'
              ? 'Słuchaj i powtarzaj.'
              : 'Przetłumacz na głos.';
        this.emit({
          phase: 'speaking-pl',
          statusLabel: 'Start sesji…',
          subLabel: modeIntro,
          card,
          bucket,
          revealEn: false,
          spokenTranscript: '',
          scorePct: null,
          hintText: ''
        });
        await speakText(modeIntro, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
        if (!this.running || signal.aborted) continue;
        await sleepMs(250, signal);
      }

      if (this.settings.mode === 'passive') {
        await this.runPassiveTurn(card, bucket, signal);
      } else if (this.settings.mode === 'shadowing') {
        await this.runShadowingTurn(card, bucket, signal, action);
      } else {
        await this.runActiveTurn(card, bucket, signal, action);
      }

      if (!this.running) break;

      // If user triggered skip during the turn, briefly read the English answer or jump right ahead
      if (this.pendingAction === 'skip') {
        this.pendingAction = null;
        this.currentPick = null;
        continue;
      }

      if (this.pendingAction === 'repeat' || this.pendingAction === 'hint') {
        continue;
      }

      this.sessionCount += 1;
      if (this.onDeckUpdate) this.onDeckUpdate(getDeckSummary(this.settings));
      this.currentPick = null;
    }
  }

  async runPassiveTurn(card, bucket, signal) {
    this.emit({
      phase: 'speaking-pl',
      statusLabel: '🇵🇱 Lektor PL',
      subLabel: 'Pomyśl po angielsku…',
      card,
      bucket,
      revealEn: false,
      spokenTranscript: '',
      scorePct: null,
      hintText: ''
    });

    await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
    if (signal.aborted || !this.running) return;

    this.emit({
      phase: 'thinking',
      statusLabel: '💭 Pomyśl w głowie…',
      subLabel: `Odpowiedź za ${this.settings.passiveThinkSec} s`
    });
    await sleepMs(this.settings.passiveThinkSec * 1000, signal);
    if (signal.aborted || !this.running) return;

    updateCarDisplayMetadata({
      title: card.en,
      subtitle: card.pl,
      category: 'DriveSpeak Radio'
    });

    this.emit({
      phase: 'speaking-en',
      statusLabel: '🇬🇧 Wzorzec EN (1/2)',
      subLabel: 'Słuchaj i powtarzaj na głos',
      revealEn: true
    });
    await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
    if (signal.aborted || !this.running) return;

    await sleepMs(1100, signal);
    if (signal.aborted || !this.running) return;

    this.emit({
      phase: 'speaking-en',
      statusLabel: '🇬🇧 Wzorzec EN (2/2)',
      subLabel: 'Wolniejsze utrwalenie'
    });
    await speakText(card.en, {
      lang: this.settings.enLang,
      rate: Math.max(0.75, this.settings.speechRateEn - 0.1),
      signal
    });
    if (signal.aborted || !this.running) return;

    await sleepMs(1200, signal);
  }

  async runShadowingTurn(card, bucket, signal, initialAction) {
    if (initialAction !== 'hint') {
      this.emit({
        phase: 'speaking-pl',
        statusLabel: '🇵🇱 Znaczenie',
        subLabel: 'Za chwilę usłyszysz wzorzec EN',
        card,
        bucket,
        revealEn: true,
        spokenTranscript: '',
        scorePct: null,
        hintText: ''
      });
      await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (signal.aborted || !this.running) return;
      await sleepMs(380, signal);
    }

    this.emit({
      phase: 'speaking-en',
      statusLabel: '🇬🇧 Posłuchaj wzorca',
      subLabel: 'Zaraz powtórzysz na głos',
      revealEn: true
    });
    await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
    if (signal.aborted || !this.running) return;

    await sleepMs(this.settings.btDelayMs, signal);
    if (signal.aborted || !this.running) return;

    const handled = await this.listenAndEvaluateOnce(card, signal, { isShadowing: true });
    if (!handled || signal.aborted || !this.running) return;
    await sleepMs(1000, signal);
  }

  async runActiveTurn(card, bucket, signal, initialAction) {
    let hintWords = '';
    if (initialAction === 'hint') {
      hintWords = buildSpokenHint(card.en);
      this.emit({
        phase: 'speaking-en',
        statusLabel: '💡 Podpowiedź',
        subLabel: `${hintWords}…`,
        card,
        bucket,
        revealEn: false,
        hintText: `${hintWords}…`
      });
      await speakText('Podpowiedź:', { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (signal.aborted || !this.running) return;
      await speakText(hintWords, { lang: this.settings.enLang, rate: 0.9, signal });
      if (signal.aborted || !this.running) return;
    } else {
      this.emit({
        phase: 'speaking-pl',
        statusLabel: bucket === 'retry' ? '🔁 Powtórka z trasy' : '🇵🇱 Przetłumacz na głos',
        subLabel: 'Po sygnale powiedz po angielsku',
        card,
        bucket,
        revealEn: false,
        spokenTranscript: '',
        scorePct: null,
        hintText: ''
      });

      await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (signal.aborted || !this.running) return;
    }

    // Bluetooth A2DP -> HFP switch buffer before opening microphone
    await sleepMs(this.settings.btDelayMs, signal);
    if (signal.aborted || !this.running) return;

    await this.listenAndEvaluateOnce(card, signal, { isShadowing: false });
    if (signal.aborted || !this.running) return;

    await sleepMs(1050, signal);
  }

  async listenAndEvaluateOnce(card, signal, { isShadowing = false } = {}) {
    playListenChime();
    this.emit({
      phase: 'listening',
      statusLabel: '🎙️ Mów teraz po angielsku…',
      subLabel: 'Komendy: "repeat", "hint", "skip", "pause"'
    });

    const micRes = await listenForSpeech({
      lang: this.settings.enLang,
      maxWaitSec: this.settings.listenWindowSec,
      onInterim: (txt) => {
        this.emit({ spokenTranscript: txt });
      },
      signal
    });

    if (signal.aborted || !this.running) return false;

    if (micRes.error === 'not-allowed') {
      if (this.onToast) {
        this.onToast('Brak dostępu do mikrofonu — zezwól na mikrofon w pasku adresu Chrome.');
      }
      await speakText('Brak dostępu do mikrofonu. Zezwól na mikrofon w przeglądarce.', {
        lang: 'pl-PL',
        rate: 1.05
      });
      this.pause();
      return false;
    }

    // 1) Check hands-free voice commands!
    const cmd = detectVoiceCommand(micRes.transcripts);
    if (cmd === 'pause') {
      this.pause({ speakConfirm: true });
      return false;
    }
    if (cmd === 'repeat') {
      this.pendingAction = 'repeat';
      return false;
    }
    if (cmd === 'hint') {
      this.pendingAction = 'hint';
      return false;
    }
    if (cmd === 'slower') {
      this.triggerSlower();
      this.pendingAction = 'repeat';
      return false;
    }
    if (cmd === 'skip') {
      this.emit({
        phase: 'speaking-en',
        statusLabel: '⏭️ Pominięto — posłuchaj wzorca',
        subLabel: card.en,
        revealEn: true
      });
      await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
      return true;
    }

    // 2) Evaluate spoken English sentence
    const evalRes = evaluateSpokenAnswer(micRes.transcripts, card);
    updateCarDisplayMetadata({
      title: card.en,
      subtitle: card.pl,
      category: `Wynik: ${evalRes.scorePct}%`
    });

    if (evalRes.status === 'perfect' || evalRes.status === 'good') {
      playSuccessChime();
      const srsUpdated = reviewCardSrs(card.id, evalRes.srsGrade);
      const nextDays = srsUpdated.intervalDays;

      this.emit({
        phase: 'feedback-good',
        statusLabel: evalRes.status === 'perfect' ? `✅ Świetnie! (${evalRes.scorePct}%)` : `✅ Dobrze! (${evalRes.scorePct}%)`,
        subLabel: `Następna powtórka SRS za ${nextDays} ${nextDays === 1 ? 'dzień' : 'dni'}`,
        spokenTranscript: evalRes.bestTranscript,
        scorePct: evalRes.scorePct,
        revealEn: true
      });

      const praise = evalRes.status === 'perfect' ? 'Świetnie!' : 'Dobrze!';
      await speakText(praise, { lang: 'pl-PL', rate: 1.1, signal });
      if (signal.aborted || !this.running) return false;

      if (!isShadowing) {
        await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
      }
      return true;
    }

    // 3) Close or Missed / Driver was busy on the road -> read model + offer 1 instant shadowing repeat!
    playRetryChime();
    const wasSilent = !evalRes.bestTranscript;

    this.emit({
      phase: 'feedback-retry',
      statusLabel: wasSilent
        ? '🔊 Posłuchaj i powtórz'
        : evalRes.status === 'close'
          ? `🟡 Blisko (${evalRes.scorePct}%) — powtórz`
          : `🔁 Posłuchaj wzorca (${evalRes.scorePct}%)`,
      subLabel: 'Zaraz mikrofon otworzy się na powtórzenie',
      spokenTranscript: evalRes.bestTranscript || '(cisza / manewr na drodze)',
      scorePct: wasSilent ? null : evalRes.scorePct,
      revealEn: true
    });

    const cuePl = evalRes.status === 'close' ? 'Blisko. Powtórz:' : 'Posłuchaj i powtórz:';
    await speakText(cuePl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
    if (signal.aborted || !this.running) return false;

    const slowRate = Math.max(0.76, this.settings.speechRateEn - 0.08);
    await speakText(card.en, { lang: this.settings.enLang, rate: slowRate, signal });
    if (signal.aborted || !this.running) return false;

    // If we were already in shadowing mode, don't double-prompt mic — log SRS and keep flowing smoothly
    if (isShadowing) {
      reviewCardSrs(card.id, evalRes.status === 'close' ? 3 : 1);
      return true;
    }

    // Give driver ONE immediate shadowing repeat opportunity!
    await sleepMs(this.settings.btDelayMs, signal);
    if (signal.aborted || !this.running) return false;

    playListenChime();
    this.emit({
      phase: 'listening',
      statusLabel: '🗣️ Powtórz teraz za lektorem…',
      subLabel: card.en,
      revealEn: true
    });

    const retryMic = await listenForSpeech({
      lang: this.settings.enLang,
      maxWaitSec: Math.max(5, this.settings.listenWindowSec - 1),
      onInterim: (txt) => this.emit({ spokenTranscript: txt }),
      signal
    });

    if (signal.aborted || !this.running) return false;

    const retryCmd = detectVoiceCommand(retryMic.transcripts);
    if (retryCmd === 'pause') {
      this.pause({ speakConfirm: true });
      return false;
    }

    const retryEval = evaluateSpokenAnswer(retryMic.transcripts, card);
    if (retryEval.scorePct >= 72) {
      playSuccessChime();
      // If first try was "close" and repeat succeeded -> grade 3 (12h-1d); if 1st try missed -> grade 1 (re-verify in 2.5 min!)
      const finalGrade = evalRes.status === 'close' ? 3 : 1;
      reviewCardSrs(card.id, finalGrade);

      this.emit({
        phase: 'feedback-good',
        statusLabel: `👍 Powtórzone! (${retryEval.scorePct}%)`,
        subLabel: finalGrade === 1 ? 'Wróci jeszcze za chwilę na trasie' : 'Zapisano w powtórkach SRS',
        spokenTranscript: retryEval.bestTranscript,
        scorePct: retryEval.scorePct
      });
      await speakText('Dobrze.', { lang: 'pl-PL', rate: 1.1, signal });
    } else {
      reviewCardSrs(card.id, 1);
      this.emit({
        phase: 'speaking-en',
        statusLabel: '🔁 Wróci za chwilę na trasie',
        subLabel: 'Utrwalamy wzorzec',
        spokenTranscript: retryEval.bestTranscript || evalRes.bestTranscript || '(cisza)'
      });
      await speakText(card.en, { lang: this.settings.enLang, rate: slowRate, signal });
    }

    return true;
  }
}
