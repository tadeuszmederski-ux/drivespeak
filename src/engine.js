// Hands-Free Car Driving Session Engine
// Timed Adaptive Lessons + Periodic Progress Tests + GPS Navigation Auto-Pause/Repeat + Progressive Packs

import { CATEGORIES } from './data/phrases.js';
import {
  loadSettings,
  saveSettings,
  pickNextCard,
  reviewCardSrs,
  getDeckSummary,
  loadTestState,
  recordCompletedLesson,
  buildProgressTestDeck,
  finalizeProgressTest,
  getTestDueStatus,
  proposeLessonDuration,
  checkAndAutoUnlockPacks
} from './srs.js';
import {
  evaluateSpokenAnswer,
  detectVoiceCommand,
  detectSpokenLessonChoice,
  detectNavigationSpeechBleed,
  buildSpokenHint
} from './matcher.js';
import {
  acquireWakeLock,
  releaseWakeLock,
  initMediaSession,
  setMediaSessionActive,
  setExternalAudioInterruptHandlers,
  updateCarDisplayMetadata,
  speakText,
  isSystemSpeechBusy,
  sleepMs,
  listenForSpeech,
  cancelAllSpeechAndMic,
  playListenChime,
  playSuccessChime,
  playRetryChime,
  playNavPauseChime,
  playFinishChime,
  isSpeechRecognitionAvailable
} from './audio.js';

export class HandsFreeEngine {
  constructor({
    onStateChange,
    onDeckUpdate,
    onToast,
    onLessonTimer,
    onLessonComplete,
    onTestComplete,
    onRequestSelfGrade
  }) {
    this.onStateChange = onStateChange;
    this.onDeckUpdate = onDeckUpdate;
    this.onToast = onToast;
    this.onLessonTimer = onLessonTimer;
    this.onLessonComplete = onLessonComplete;
    this.onTestComplete = onTestComplete;
    this.onRequestSelfGrade = onRequestSelfGrade;

    this.settings = loadSettings();
    this.running = false;
    this.isTestMode = false;
    this.pausedForNav = false;
    this.repeatOnResume = false;
    this.navAutoResumeTimer = null;

    this.abortCtrl = null;
    this.currentPick = null;
    this.lastCardId = null;
    this.sessionCount = 0;
    this.pendingAction = null; // 'repeat' | 'hint' | 'skip' | 'start-test'

    // Active test state (preserved across navigation or manual pause so it resumes on exact question!)
    this.activeTestSession = null; // { deck, index, results }

    // Active lesson session tracking
    this.lessonSession = {
      active: false,
      durationMin: this.settings.lessonDurationMin ?? 15,
      targetSec: (this.settings.lessonDurationMin ?? 15) * 60,
      elapsedSec: 0,
      cardsDone: 0,
      scoreSum: 0,
      scoredCount: 0,
      warmupRemaining: 0
    };
    this.tickInterval = null;

    this.uiState = {
      running: false,
      isTestMode: false,
      pausedForNav: false,
      testProgress: null,
      phase: 'idle',
      statusLabel: 'Gotowy do jazdy',
      subLabel: 'Dotknij koła, aby rozpocząć lekcję głośnomówiącą',
      card: null,
      bucket: null,
      revealEn: false,
      spokenTranscript: '',
      scorePct: null,
      hintText: ''
    };

    initMediaSession({
      onPlay: () => { if (!this.running) this.resumeOrStart(); },
      onPause: () => { if (this.running) this.pause(); },
      onNext: () => { if (this.running) this.triggerSkip(); },
      onPrev: () => { if (this.running) this.triggerRepeat(); }
    });

    setExternalAudioInterruptHandlers({
      onInterrupt: (source) => this.handleNavigationInterrupt(source),
      onResume: () => this.handleNavigationAudioRegained()
    });
  }

  updateSettings(partial) {
    this.settings = { ...this.settings, ...partial };
    saveSettings(this.settings);
    if ('lessonDurationMin' in partial && !this.lessonSession.active) {
      this.lessonSession.durationMin = this.settings.lessonDurationMin;
      this.lessonSession.targetSec = this.settings.lessonDurationMin * 60;
      this.emitLessonTimer();
    }
    if (this.onDeckUpdate) this.onDeckUpdate(getDeckSummary(this.settings));
  }

  emit(patch = {}) {
    this.uiState = {
      ...this.uiState,
      ...patch,
      running: this.running,
      isTestMode: this.isTestMode,
      pausedForNav: this.pausedForNav
    };
    if (this.onStateChange) this.onStateChange(this.uiState);
  }

  emitLessonTimer() {
    if (!this.onLessonTimer) return;
    const s = this.lessonSession;
    const remainingSec = s.targetSec > 0 ? Math.max(0, s.targetSec - s.elapsedSec) : null;
    const pct = s.targetSec > 0 ? Math.min(100, Math.round((s.elapsedSec / s.targetSec) * 100)) : 0;
    this.onLessonTimer({
      active: s.active,
      isTestMode: this.isTestMode,
      pausedForNav: this.pausedForNav,
      durationMin: s.durationMin,
      targetSec: s.targetSec,
      elapsedSec: s.elapsedSec,
      remainingSec,
      pct,
      cardsDone: s.cardsDone
    });
  }

  startTicker() {
    this.stopTicker();
    this.tickInterval = setInterval(() => {
      if (!this.running || this.isTestMode || !this.lessonSession.active) return;
      this.lessonSession.elapsedSec += 1;
      this.emitLessonTimer();
    }, 1000);
  }

  stopTicker() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  clearNavAutoResume() {
    if (this.navAutoResumeTimer) {
      clearTimeout(this.navAutoResumeTimer);
      this.navAutoResumeTimer = null;
    }
  }

  hasActivePausedSession() {
    return !this.running && (this.lessonSession.active || Boolean(this.activeTestSession));
  }

  // ======================== GPS NAVIGATION AUTO-PAUSE & AUTO-REPEAT ON RESUME ========================

  handleNavigationInterrupt(source = 'nav') {
    if (!this.running || this.settings.autoPauseForNav === false) return;

    this.pausedForNav = true;
    this.repeatOnResume = true; // Guarantee the interrupted phrase repeats from the start!
    this.running = false;
    this.stopTicker();

    if (this.abortCtrl) {
      this.abortCtrl.abort();
      this.abortCtrl = null;
    }
    // Only abort mic; avoid aggressive speechSynthesis.cancel() if system TTS was preempted by Maps
    if (source !== 'tts-preempted') {
      cancelAllSpeechAndMic();
    }
    playNavPauseChime();

    if (this.onToast) {
      this.onToast('🗺️ Komunikat nawigacji — wstrzymano, za chwilę powtórzę zdanie.');
    }

    this.emit({
      phase: 'idle',
      statusLabel: '🗺️ Wstrzymano (Nawigacja GPS)',
      subLabel: 'Po komunikacie automatycznie wznowię i powtórzę to zdanie'
    });
    this.emitLessonTimer();

    // Schedule smart automatic resume watcher once navigation finishes speaking
    this.scheduleNavAutoResume(2800);
  }

  handleNavigationAudioRegained() {
    if (!this.pausedForNav || this.running) return;
    // OS restored AudioFocus -> wait a brief 1.1s buffer and resume repeating the phrase!
    this.scheduleNavAutoResume(1100);
  }

  scheduleNavAutoResume(delayMs = 2600) {
    this.clearNavAutoResume();
    let attempts = 0;
    const checkAndResume = () => {
      if (!this.pausedForNav || this.running) return;
      attempts += 1;
      // If system TTS is still busy speaking a long navigation instruction, wait another 1.2s (up to ~18s)
      if (isSystemSpeechBusy() && attempts < 14) {
        this.navAutoResumeTimer = setTimeout(checkAndResume, 1200);
        return;
      }
      this.pausedForNav = false;
      this.resumeOrStart({ fromNavAutoResume: true });
    };
    this.navAutoResumeTimer = setTimeout(checkAndResume, delayMs);
  }

  /**
   * Manual simulation / quick button for driver or testing ("🗺️ Pauza nawigacji")
   */
  simulateNavigationInterrupt() {
    if (this.running) {
      this.handleNavigationInterrupt('manual-nav');
    }
  }

  // ======================== HANDS-FREE DURATION PROMPT & START / PAUSE ========================

  async askDurationByVoice() {
    if (!isSpeechRecognitionAvailable()) return null;
    const proposal = proposeLessonDuration(this.settings);
    const abortCtrl = new AbortController();
    this.abortCtrl = abortCtrl;
    await speakText(
      `Proponuję ${proposal.recommendedMin} minut lekcji. Powiedz ile minut chcesz ćwiczyć, albo powiedz: ok, lub: test.`,
      { lang: 'pl-PL', rate: 1.05, signal: abortCtrl.signal }
    );
    if (abortCtrl.signal.aborted) return null;
    await sleepMs(this.settings.btDelayMs, abortCtrl.signal);
    playListenChime();
    const res = await listenForSpeech({
      lang: 'pl-PL',
      maxWaitSec: 9,
      postSpeechSilenceSec: 2.2,
      expectedWords: 2,
      signal: abortCtrl.signal
    });
    const choice = detectSpokenLessonChoice(res.transcripts);
    if (choice === 'accept') return proposal.recommendedMin;
    return choice;
  }

  resumeOrStart({ fromNavAutoResume = false } = {}) {
    if (this.running) return;
    this.clearNavAutoResume();
    this.pausedForNav = false;

    if (this.activeTestSession) {
      this.startProgressTest({ resume: true, fromNavAutoResume });
      return;
    }
    if (this.lessonSession.active) {
      this.startLesson({ resume: true, fromNavAutoResume });
    } else {
      this.startLesson({ durationMin: this.settings.lessonDurationMin });
    }
  }

  async startLesson({ durationMin = this.settings.lessonDurationMin, resume = false, fromNavAutoResume = false } = {}) {
    if (this.running) return;
    this.clearNavAutoResume();
    this.pausedForNav = false;

    const firstCheck = pickNextCard(this.settings, this.lastCardId);
    if (!firstCheck) {
      if (this.onToast) this.onToast('Wybierz przynajmniej jedną kategorię i poziom z fiszkami.');
      return;
    }

    if (this.settings.mode !== 'passive' && !isSpeechRecognitionAvailable()) {
      if (this.onToast) {
        this.onToast('Brak mikrofonu Web Speech w tej przeglądarce — włączam tryb 📻 Radio (odsłuch bez mikrofonu).');
      }
      this.updateSettings({ mode: 'passive' });
    }

    this.isTestMode = false;
    this.activeTestSession = null;

    if (!resume || !this.lessonSession.active) {
      const profile = loadTestState().adaptiveProfile;
      const warmup =
        this.settings.autoAdaptExercises && profile?.warmupShadowingCount
          ? profile.warmupShadowingCount
          : 0;
      this.updateSettings({ lessonDurationMin: durationMin });
      this.lessonSession = {
        active: true,
        durationMin,
        targetSec: durationMin > 0 ? durationMin * 60 : 0,
        elapsedSec: 0,
        cardsDone: 0,
        scoreSum: 0,
        scoredCount: 0,
        warmupRemaining: warmup
      };
      this.currentPick = null;
      this.repeatOnResume = false;
    } else if (this.currentPick) {
      // Always repeat the interrupted card cleanly from the beginning when resuming!
      this.repeatOnResume = true;
    }

    this.running = true;
    this.pendingAction = null;
    await acquireWakeLock();
    setMediaSessionActive(true);
    this.emitLessonTimer();
    this.startTicker();

    this.runLessonLoop({ isResume: resume, fromNavAutoResume });
  }

  extendLesson(extraMin = 5) {
    if (!this.lessonSession) return;
    const baseMin = this.lessonSession.durationMin > 0 ? this.lessonSession.durationMin + extraMin : extraMin;
    this.lessonSession.active = true;
    this.lessonSession.durationMin = baseMin;
    this.lessonSession.targetSec = this.lessonSession.elapsedSec + extraMin * 60;
    this.emitLessonTimer();
    this.startLesson({ resume: true });
  }

  pause({ speakConfirm = false } = {}) {
    this.clearNavAutoResume();
    this.pausedForNav = false;
    if (!this.running) return;
    this.running = false;
    this.repeatOnResume = true; // Repeat current sentence when user resumes!
    this.stopTicker();
    if (this.abortCtrl) {
      this.abortCtrl.abort();
      this.abortCtrl = null;
    }
    cancelAllSpeechAndMic();
    setMediaSessionActive(false);
    releaseWakeLock();

    this.emit({
      phase: 'idle',
      statusLabel: this.isTestMode ? 'Test wstrzymany' : 'Pauza w lekcji',
      subLabel: 'Po wznowieniu powtórzę bieżące zdanie od początku'
    });
    this.emitLessonTimer();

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
    if (this.isTestMode) {
      if (this.onToast) this.onToast('🎯 W trakcie Testu Postępów podpowiedzi są wyłączone.');
      return;
    }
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

  async checkAutoPackExpansion(signal) {
    const { unlocked, nextSettings } = checkAndAutoUnlockPacks(this.settings);
    if (unlocked.length > 0) {
      this.settings = nextSettings;
      if (this.onDeckUpdate) this.onDeckUpdate(getDeckSummary(this.settings));
      for (const u of unlocked) {
        const msg = `🎉 Dołożono Paczkę ${u.newStage}/3 (+${u.addedCount} nowych wyrażeń) w kategorii: ${u.catName}!`;
        if (this.onToast) this.onToast(msg);
        if (this.running && !signal?.aborted) {
          await speakText(`Brawo! Dokładam kolejną paczkę wyrażeń w kategorii ${u.catName}.`, {
            lang: 'pl-PL',
            rate: 1.06,
            signal
          });
        }
      }
    }
  }

  // ======================== PERIODIC PROGRESS TEST LOOP ========================

  async startProgressTest({ resume = false, fromNavAutoResume = false } = {}) {
    if (this.running) {
      this.pause();
    }
    this.clearNavAutoResume();
    this.pausedForNav = false;

    if (!resume || !this.activeTestSession) {
      const deck = buildProgressTestDeck(this.settings, this.settings.testQuestionCount || 8);
      if (!deck.length) {
        if (this.onToast) this.onToast('Brak zdań do utworzenia testu.');
        return;
      }
      this.activeTestSession = {
        deck,
        index: 0,
        results: []
      };
    }

    const session = this.activeTestSession;
    const { deck } = session;

    this.isTestMode = true;
    this.running = true;
    this.pendingAction = null;
    this.stopTicker();

    await acquireWakeLock();
    setMediaSessionActive(true);
    this.emitLessonTimer();

    const speechSupported = isSpeechRecognitionAvailable();
    this.abortCtrl = new AbortController();

    if (!resume) {
      this.emit({
        phase: 'speaking-pl',
        isTestMode: true,
        testProgress: { index: 1, total: deck.length },
        statusLabel: `🎯 Test Postępów (${deck.length} zdań)`,
        subLabel: speechSupported
          ? 'Bez podpowiedzi — mów spokojnie całe zdanie po sygnale'
          : 'Tryb samooceny (brak mikrofonu Web Speech w tej przeglądarce)',
        card: deck[0],
        bucket: 'test',
        revealEn: false,
        spokenTranscript: '',
        scorePct: null,
        hintText: ''
      });

      const introRes = await speakText(
        `Test postępów. ${deck.length} zdań bez podpowiedzi. Zaczynamy.`,
        { lang: 'pl-PL', rate: this.settings.speechRatePl, signal: this.abortCtrl.signal }
      );
      if (introRes?.interruptedBySystem) return;
    } else if (fromNavAutoResume) {
      const resumeCue = await speakText('Powtarzam pytanie testowe.', {
        lang: 'pl-PL',
        rate: 1.06,
        signal: this.abortCtrl.signal
      });
      if (resumeCue?.interruptedBySystem) return;
    }

    while (this.running && this.isTestMode && session.index < deck.length) {
      const i = session.index;
      const card = deck[i];
      this.pendingAction = null;

      this.abortCtrl = new AbortController();
      const { signal } = this.abortCtrl;

      updateCarDisplayMetadata({
        title: card.pl,
        subtitle: `Test ${i + 1}/${deck.length} • Poziom ${card.level}`,
        category: 'DriveSpeak — Test Postępów'
      });

      this.emit({
        phase: 'speaking-pl',
        testProgress: { index: i + 1, total: deck.length },
        statusLabel: `🎯 Pytanie ${i + 1} z ${deck.length} (${card.level})`,
        subLabel: 'Posłuchaj i przetłumacz spokojnie całe zdanie',
        card,
        bucket: 'test',
        revealEn: false,
        spokenTranscript: '',
        scorePct: null,
        hintText: ''
      });

      const plSpeak = await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (!this.running || plSpeak?.interruptedBySystem) return;

      if (signal.aborted) {
        if (this.pendingAction === 'repeat') {
          this.pendingAction = null;
          continue;
        }
        if (this.pendingAction === 'skip') {
          this.pendingAction = null;
          reviewCardSrs(card.id, 1, Date.now(), { isTest: true });
          session.results.push({ card, scorePct: 0, transcript: '(pominięto)' });
          session.index += 1;
          continue;
        }
        continue;
      }

      let evalRes = null;

      if (speechSupported) {
        const thinkWaitMs = Math.round((this.settings.preMicThinkSec ?? 1.2) * 1000) + this.settings.btDelayMs;
        await sleepMs(thinkWaitMs, signal);
        if (!this.running) return;
        if (signal.aborted) {
          if (this.pendingAction === 'repeat') { this.pendingAction = null; continue; }
          if (this.pendingAction === 'skip') {
            this.pendingAction = null;
            reviewCardSrs(card.id, 1, Date.now(), { isTest: true });
            session.results.push({ card, scorePct: 0, transcript: '(pominięto)' });
            session.index += 1;
          }
          continue;
        }

        playListenChime();
        this.emit({
          phase: 'listening',
          statusLabel: `🎙️ Odpowiedź ${i + 1}/${deck.length} (czekam na start)…`,
          subLabel: 'Mów spokojnie całe zdanie (lub "repeat" / "skip" / "pause")'
        });

        const expectedWords = card.en.split(/\s+/).filter(Boolean).length;
        const micRes = await listenForSpeech({
          lang: this.settings.enLang,
          maxWaitSec: Math.max(10, this.settings.listenWindowSec),
          postSpeechSilenceSec: this.settings.postSpeechSilenceSec ?? 3.5,
          expectedWords,
          onInterim: (txt) => this.emit({ spokenTranscript: txt }),
          onPhaseHint: (ph) => {
            if (ph === 'speaking') {
              this.emit({
                statusLabel: `🎙️ Słucham odpowiedzi ${i + 1}/${deck.length}…`,
                subLabel: 'Mów spokojnie do końca zdania — czekam aż skończysz'
              });
            }
          },
          signal
        });

        if (!this.running || micRes.error === 'interrupted') return;
        if (signal.aborted) {
          if (this.pendingAction === 'repeat') { this.pendingAction = null; continue; }
          if (this.pendingAction === 'skip') {
            this.pendingAction = null;
            reviewCardSrs(card.id, 1, Date.now(), { isTest: true });
            session.results.push({ card, scorePct: 0, transcript: '(pominięto)' });
            session.index += 1;
          }
          continue;
        }

        // Check if GPS navigation audio bled into the microphone!
        if (this.settings.autoPauseForNav !== false && detectNavigationSpeechBleed(micRes.transcripts, card)) {
          this.handleNavigationInterrupt('nav-speech-bleed');
          return;
        }

        const cmd = detectVoiceCommand(micRes.transcripts);
        if (cmd === 'pause') {
          this.pause({ speakConfirm: true });
          return;
        }
        if (cmd === 'repeat') {
          continue;
        }
        if (cmd === 'hint') {
          await speakText('W teście brak podpowiedzi. Spróbuj powiedzieć całe zdanie.', {
            lang: 'pl-PL',
            rate: 1.06,
            signal
          });
          continue;
        }
        if (cmd === 'skip') {
          evalRes = { scorePct: 0, status: 'miss', bestTranscript: '(pominięto)', srsGrade: 1 };
        } else {
          evalRes = evaluateSpokenAnswer(micRes.transcripts, card);
        }
      } else {
        this.emit({
          phase: 'thinking',
          statusLabel: `💭 Pomyśl i powiedz na głos (${i + 1}/${deck.length})`,
          subLabel: 'Za chwilę porównasz odpowiedź z wzorcem'
        });
        await sleepMs(3400, signal);
        if (!this.running || signal.aborted) continue;

        this.emit({
          phase: 'speaking-en',
          statusLabel: '🇬🇧 Sprawdź swój wynik z wzorcem',
          revealEn: true
        });
        const fbSpeak = await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
        if (!this.running || fbSpeak?.interruptedBySystem) return;

        const selfScore = this.onRequestSelfGrade
          ? await this.onRequestSelfGrade(card, i + 1, deck.length)
          : 80;
        const grade = selfScore >= 85 ? 5 : selfScore >= 65 ? 3 : 1;
        evalRes = {
          scorePct: selfScore,
          status: selfScore >= 78 ? 'good' : selfScore >= 55 ? 'close' : 'miss',
          bestTranscript: '(samoocena bez mikrofonu)',
          srsGrade: grade
        };
      }

      reviewCardSrs(card.id, evalRes.srsGrade, Date.now(), { isTest: true });
      session.results.push({
        card,
        scorePct: evalRes.scorePct,
        transcript: evalRes.bestTranscript
      });

      if (evalRes.scorePct >= 75) {
        playSuccessChime();
        this.emit({
          phase: 'feedback-good',
          statusLabel: `✅ Zaliczono (${evalRes.scorePct}%)`,
          subLabel: card.en,
          spokenTranscript: evalRes.bestTranscript,
          scorePct: evalRes.scorePct,
          revealEn: true
        });
        await speakText('Zaliczone.', { lang: 'pl-PL', rate: 1.12, signal });
      } else {
        playRetryChime();
        this.emit({
          phase: 'feedback-retry',
          statusLabel: `📝 Wzorzec (${evalRes.scorePct}%)`,
          subLabel: 'Zapamiętaj poprawną wersję — trafi do najbliższej lekcji',
          spokenTranscript: evalRes.bestTranscript || '(brak odpowiedzi)',
          scorePct: evalRes.scorePct,
          revealEn: true
        });
        if (speechSupported) {
          await speakText(card.en, {
            lang: this.settings.enLang,
            rate: Math.max(0.82, this.settings.speechRateEn - 0.05),
            signal
          });
        }
      }

      if (!this.running) return;
      await sleepMs(900, signal);
      session.index += 1;
    }

    if (!this.running || session.results.length < deck.length) {
      return;
    }

    const finalResults = session.results;
    this.activeTestSession = null;

    const outcome = finalizeProgressTest(finalResults, this.settings);
    if (outcome?.updatedSettingsPatch) {
      this.updateSettings(outcome.updatedSettingsPatch);
    } else if (this.onDeckUpdate) {
      this.onDeckUpdate(getDeckSummary(this.settings));
    }

    playFinishChime();
    const rec = outcome.record;
    const deltaSpeech =
      rec.deltaPct == null
        ? ''
        : rec.deltaPct > 0
          ? ` Postęp o ${rec.deltaPct} procent.`
          : rec.deltaPct < 0
            ? ` Wynik o ${Math.abs(rec.deltaPct)} procent niższy niż ostatnio.`
            : ' Wynik taki sam jak ostatnio.';
    const adaptSpeech = this.settings.autoAdaptExercises
      ? ' Ćwiczenia na kolejne lekcje zostały automatycznie dostosowane.'
      : '';

    this.emit({
      phase: 'feedback-good',
      statusLabel: `🏆 Wynik testu: ${rec.overallPct}% (${rec.estimatedLevel})`,
      subLabel: `${rec.passedCount}/${rec.questionCount} zaliczonych • Ćwiczenia zaktualizowane`
    });

    await speakText(
      `Koniec testu! Twój wynik to ${rec.overallPct} procent, poziom ${rec.estimatedLevel}.${deltaSpeech}${adaptSpeech}`,
      { lang: 'pl-PL', rate: 1.04 }
    );

    this.running = false;
    this.isTestMode = false;
    setMediaSessionActive(false);
    releaseWakeLock();

    this.emit({
      phase: 'idle',
      isTestMode: false,
      testProgress: null,
      statusLabel: `Ostatni test: ${rec.overallPct}% (${rec.estimatedLevel})`,
      subLabel: 'Dotknij koła, aby rozpocząć dostosowaną lekcję'
    });
    this.emitLessonTimer();

    if (this.onTestComplete) {
      this.onTestComplete(outcome);
    }
  }

  // ======================== TIMED ADAPTIVE LESSON LOOP ========================

  async runLessonLoop({ isResume = false, fromNavAutoResume = false } = {}) {
    let greetIntro = !isResume;
    let announceResumeRepeat = isResume && this.repeatOnResume && Boolean(this.currentPick);

    while (this.running && !this.isTestMode) {
      if (
        this.lessonSession.active &&
        this.lessonSession.targetSec > 0 &&
        this.lessonSession.elapsedSec >= this.lessonSession.targetSec &&
        !this.pendingAction &&
        !this.repeatOnResume
      ) {
        await this.finishTimedLesson();
        return;
      }

      const action = this.pendingAction;
      this.pendingAction = null;

      if (action === 'start-test') {
        await this.startProgressTest();
        return;
      }

      const mustKeepCurrentCard =
        this.currentPick && (action === 'repeat' || action === 'hint' || this.repeatOnResume);
      this.repeatOnResume = false;

      if (!mustKeepCurrentCard) {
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
        category:
          this.lessonSession.durationMin > 0
            ? `DriveSpeak • Lekcja ${this.lessonSession.durationMin} min`
            : 'DriveSpeak Hands-Free'
      });

      if (greetIntro) {
        greetIntro = false;
        const durBit =
          this.lessonSession.durationMin > 0
            ? `Lekcja ${this.lessonSession.durationMin} minut. `
            : '';
        const modeIntro =
          this.settings.mode === 'passive'
            ? `${durBit}Tryb radia bez mikrofonu. Słuchaj po polsku, ułóż w myślach i posłuchaj wzorca.`
            : this.settings.mode === 'shadowing'
              ? `${durBit}Tryb powtarzania za lektorem.`
              : `${durBit}Przetłumacz spokojnie na głos.`;
        this.emit({
          phase: 'speaking-pl',
          statusLabel: 'Start lekcji…',
          subLabel: modeIntro,
          card,
          bucket,
          revealEn: false,
          spokenTranscript: '',
          scorePct: null,
          hintText: ''
        });
        const introRes = await speakText(modeIntro, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
        if (!this.running || introRes?.interruptedBySystem) return;
        if (signal.aborted) continue;
        await sleepMs(260, signal);
      } else if (announceResumeRepeat) {
        announceResumeRepeat = false;
        this.emit({
          phase: 'speaking-pl',
          statusLabel: fromNavAutoResume ? '🗺️ Wznowiono po nawigacji' : '▶️ Wznowiono lekcję',
          subLabel: 'Powtarzam ostatnie zdanie od początku',
          card,
          bucket,
          revealEn: false,
          spokenTranscript: '',
          scorePct: null,
          hintText: ''
        });
        const cueRes = await speakText('Powtarzam zdanie.', {
          lang: 'pl-PL',
          rate: 1.07,
          signal
        });
        if (!this.running || cueRes?.interruptedBySystem) return;
        if (signal.aborted) continue;
        await sleepMs(200, signal);
      }

      const profile = loadTestState().adaptiveProfile;
      const useAdaptiveWarmup =
        this.settings.autoAdaptExercises &&
        this.settings.mode === 'active' &&
        bucket === 'new' &&
        this.lessonSession.warmupRemaining > 0 &&
        !action;

      const useAdaptiveAutoHint =
        this.settings.autoAdaptExercises &&
        profile?.autoHintOnRetry &&
        this.settings.mode === 'active' &&
        bucket === 'retry' &&
        !action;

      if (this.settings.mode === 'passive') {
        await this.runPassiveTurn(card, bucket, signal);
      } else if (this.settings.mode === 'shadowing' || useAdaptiveWarmup) {
        if (useAdaptiveWarmup) {
          this.lessonSession.warmupRemaining -= 1;
        }
        await this.runShadowingTurn(card, useAdaptiveWarmup ? 'warmup' : bucket, signal, action);
      } else {
        await this.runActiveTurn(
          card,
          bucket,
          signal,
          useAdaptiveAutoHint ? 'auto-hint' : action
        );
      }

      if (!this.running) break;

      if (this.pendingAction === 'start-test') {
        this.pendingAction = null;
        await this.startProgressTest();
        return;
      }

      if (this.pendingAction === 'skip') {
        this.pendingAction = null;
        this.currentPick = null;
        continue;
      }

      if (this.pendingAction === 'repeat' || this.pendingAction === 'hint') {
        continue;
      }

      this.sessionCount += 1;
      this.lessonSession.cardsDone += 1;
      this.emitLessonTimer();
      await this.checkAutoPackExpansion(signal);
      if (this.onDeckUpdate) this.onDeckUpdate(getDeckSummary(this.settings));
      this.currentPick = null;
    }
  }

  async finishTimedLesson() {
    this.stopTicker();
    const s = this.lessonSession;
    const avgPct = s.scoredCount > 0 ? Math.round(s.scoreSum / s.scoredCount) : null;
    const actualMin = Math.max(1, Math.round(s.elapsedSec / 60));

    recordCompletedLesson({
      durationMin: s.durationMin || actualMin,
      practicedCount: s.cardsDone
    });

    const testDue = getTestDueStatus(this.settings);
    if (this.onDeckUpdate) this.onDeckUpdate(getDeckSummary(this.settings));

    playFinishChime();

    const avgSpeech = avgPct != null ? `, średnia skuteczność ${avgPct} procent` : '';
    const testSpeech = testDue.due
      ? ' Czas na krótki test postępów — możesz go uruchomić teraz.'
      : '';

    this.emit({
      phase: 'feedback-good',
      statusLabel: `🏁 Koniec lekcji (${s.durationMin} min)!`,
      subLabel: `Przećwiczono ${s.cardsDone} zdań${avgPct != null ? ` • Średnio ${avgPct}%` : ''}`
    });

    await speakText(
      `Koniec dzisiejszej lekcji! Przećwiczyłeś ${s.cardsDone} zdań${avgSpeech}.${testSpeech}`,
      { lang: 'pl-PL', rate: 1.04 }
    );

    this.running = false;
    s.active = false;
    this.currentPick = null;
    setMediaSessionActive(false);
    releaseWakeLock();

    this.emit({
      phase: 'idle',
      statusLabel: 'Lekcja ukończona',
      subLabel: testDue.due
        ? '🎯 Zalecany krótki Test Postępów przed kolejną trasą'
        : 'Świetna robota w trasie!'
    });
    this.emitLessonTimer();

    if (this.onLessonComplete) {
      this.onLessonComplete({
        durationMin: s.durationMin || actualMin,
        cardsDone: s.cardsDone,
        avgPct,
        testDue
      });
    }
  }

  /**
   * 📻 RADIO MODE (Hands-free audio-course loop without opening the microphone):
   * 1. Reads Polish phrase
   * 2. Counts down `passiveThinkSec` seconds so driver translates mentally (or out loud without mic check)
   * 3. Reads English model twice (normal speed + slower consolidation speed)
   */
  async runPassiveTurn(card, bucket, signal) {
    this.emit({
      phase: 'speaking-pl',
      statusLabel: '📻 Radio • Lektor PL',
      subLabel: 'Posłuchaj zdania po polsku…',
      card,
      bucket,
      revealEn: false,
      spokenTranscript: '',
      scorePct: null,
      hintText: ''
    });

    const plRes = await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
    if (signal.aborted || !this.running || plRes?.interruptedBySystem) return;

    const thinkTotal = Math.max(2, Number(this.settings.passiveThinkSec || 4));
    for (let left = thinkTotal; left >= 1; left--) {
      this.emit({
        phase: 'thinking',
        statusLabel: `💭 Ułóż w myślach po angielsku… (${left} s)`,
        subLabel: 'Tryb 📻 Radio (bez mikrofonu) — zaraz usłyszysz wzorzec EN'
      });
      await sleepMs(1000, signal);
      if (signal.aborted || !this.running) return;
    }

    updateCarDisplayMetadata({
      title: card.en,
      subtitle: card.pl,
      category: 'DriveSpeak Radio'
    });

    this.emit({
      phase: 'speaking-en',
      statusLabel: '🇬🇧 Radio • Wzorzec EN (1/2)',
      subLabel: 'Posłuchaj poprawnej wersji (możesz powtórzyć na głos)',
      revealEn: true
    });
    const en1 = await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
    if (signal.aborted || !this.running || en1?.interruptedBySystem) return;

    await sleepMs(1200, signal);
    if (signal.aborted || !this.running) return;

    this.emit({
      phase: 'speaking-en',
      statusLabel: '🇬🇧 Radio • Wzorzec EN (2/2 — wolniej)',
      subLabel: 'Wolniejsze powtórzenie utrwalające'
    });
    const en2 = await speakText(card.en, {
      lang: this.settings.enLang,
      rate: Math.max(0.75, this.settings.speechRateEn - 0.1),
      signal
    });
    if (signal.aborted || !this.running || en2?.interruptedBySystem) return;

    // Mark gentle SRS progression (grade 3) in Radio mode so cards rotate instead of repeating the same unseen ones!
    reviewCardSrs(card.id, 3);

    await sleepMs(1300, signal);
  }

  async runShadowingTurn(card, bucket, signal, initialAction) {
    if (initialAction !== 'hint') {
      this.emit({
        phase: 'speaking-pl',
        statusLabel: bucket === 'warmup' ? '🌱 Rozgrzewka po teście' : '🇵🇱 Znaczenie',
        subLabel: 'Za chwilę usłyszysz wzorzec EN do powtórzenia',
        card,
        bucket,
        revealEn: true,
        spokenTranscript: '',
        scorePct: null,
        hintText: ''
      });
      const plRes = await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (signal.aborted || !this.running || plRes?.interruptedBySystem) return;
      await sleepMs(380, signal);
    }

    this.emit({
      phase: 'speaking-en',
      statusLabel: '🇬🇧 Posłuchaj wzorca',
      subLabel: 'Zaraz powtórzysz spokojnie na głos',
      revealEn: true
    });
    const enRes = await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
    if (signal.aborted || !this.running || enRes?.interruptedBySystem) return;

    await sleepMs(this.settings.btDelayMs + 350, signal);
    if (signal.aborted || !this.running) return;

    const handled = await this.listenAndEvaluateOnce(card, signal, { isShadowing: true });
    if (!handled || signal.aborted || !this.running) return;
    await sleepMs(1050, signal);
  }

  async runActiveTurn(card, bucket, signal, initialAction) {
    if (initialAction === 'hint') {
      const hintWords = buildSpokenHint(card.en);
      this.emit({
        phase: 'speaking-en',
        statusLabel: '💡 Podpowiedź',
        subLabel: `${hintWords}…`,
        card,
        bucket,
        revealEn: false,
        hintText: `${hintWords}…`
      });
      const h1 = await speakText('Podpowiedź:', { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (signal.aborted || !this.running || h1?.interruptedBySystem) return;
      const h2 = await speakText(hintWords, { lang: this.settings.enLang, rate: 0.9, signal });
      if (signal.aborted || !this.running || h2?.interruptedBySystem) return;
    } else if (initialAction === 'auto-hint') {
      const hintWords = buildSpokenHint(card.en);
      this.emit({
        phase: 'speaking-pl',
        statusLabel: '🔁 Utrwalenie z podpowiedzią',
        subLabel: `Start: ${hintWords}…`,
        card,
        bucket,
        revealEn: false,
        spokenTranscript: '',
        scorePct: null,
        hintText: `${hintWords}…`
      });
      const p1 = await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (signal.aborted || !this.running || p1?.interruptedBySystem) return;
      await sleepMs(260, signal);
      const p2 = await speakText(hintWords, { lang: this.settings.enLang, rate: 0.88, signal });
      if (signal.aborted || !this.running || p2?.interruptedBySystem) return;
    } else {
      this.emit({
        phase: 'speaking-pl',
        statusLabel: bucket === 'retry' ? '🔁 Powtórka z trasy' : '🇵🇱 Przetłumacz na głos',
        subLabel: 'Posłuchaj po polsku — dostaniesz czas na namysł',
        card,
        bucket,
        revealEn: false,
        spokenTranscript: '',
        scorePct: null,
        hintText: ''
      });

      const plRes = await speakText(card.pl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
      if (signal.aborted || !this.running || plRes?.interruptedBySystem) return;
    }

    // Calm pre-mic thinking buffer + Bluetooth A2DP -> HFP switch buffer before chime
    const preThinkMs = Math.round((this.settings.preMicThinkSec ?? 1.2) * 1000);
    if (preThinkMs > 0) {
      this.emit({
        phase: 'thinking',
        statusLabel: '💭 Chwila na ułożenie zdania…',
        subLabel: 'Za moment usłyszysz sygnał mikrofonu'
      });
      await sleepMs(preThinkMs, signal);
      if (signal.aborted || !this.running) return;
    }

    await sleepMs(this.settings.btDelayMs, signal);
    if (signal.aborted || !this.running) return;

    await this.listenAndEvaluateOnce(card, signal, { isShadowing: false });
    if (signal.aborted || !this.running) return;

    await sleepMs(1100, signal);
  }

  async listenAndEvaluateOnce(card, signal, { isShadowing = false } = {}) {
    playListenChime();
    const waitSec = this.settings.listenWindowSec ?? 14;
    this.emit({
      phase: 'listening',
      statusLabel: '🎙️ Mów po angielsku (masz czas na namysł)…',
      subLabel: `Czekam do ${waitSec} s na start i do końca Twojej wypowiedzi`
    });

    const expectedWords = card.en.split(/\s+/).filter(Boolean).length;
    const micRes = await listenForSpeech({
      lang: this.settings.enLang,
      maxWaitSec: waitSec,
      postSpeechSilenceSec: this.settings.postSpeechSilenceSec ?? 3.5,
      expectedWords,
      onInterim: (txt) => {
        this.emit({ spokenTranscript: txt });
      },
      onPhaseHint: (ph) => {
        if (ph === 'speaking') {
          this.emit({
            statusLabel: '🎙️ Słucham… mów spokojnie całe zdanie',
            subLabel: 'Nie śpiesz się — poczekam aż dokończysz wypowiedź'
          });
        }
      },
      signal
    });

    if (signal.aborted || !this.running || micRes.error === 'interrupted') return false;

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

    // 0) Check if GPS Navigation voice bled into the microphone!
    if (this.settings.autoPauseForNav !== false && detectNavigationSpeechBleed(micRes.transcripts, card)) {
      this.handleNavigationInterrupt('nav-speech-bleed');
      return false;
    }

    // 1) Check hands-free voice commands!
    const cmd = detectVoiceCommand(micRes.transcripts);
    if (cmd === 'pause') {
      this.pause({ speakConfirm: true });
      return false;
    }
    if (cmd === 'test') {
      this.pendingAction = 'start-test';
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
    this.lessonSession.scoreSum += evalRes.scorePct;
    this.lessonSession.scoredCount += 1;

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
      const prRes = await speakText(praise, { lang: 'pl-PL', rate: 1.1, signal });
      if (signal.aborted || !this.running || prRes?.interruptedBySystem) return false;

      if (!isShadowing) {
        const enRes = await speakText(card.en, { lang: this.settings.enLang, rate: this.settings.speechRateEn, signal });
        if (enRes?.interruptedBySystem) return false;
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
      subLabel: 'Zaraz mikrofon otworzy się na spokojne powtórzenie',
      spokenTranscript: evalRes.bestTranscript || '(cisza / manewr na drodze)',
      scorePct: wasSilent ? null : evalRes.scorePct,
      revealEn: true
    });

    const cuePl = evalRes.status === 'close' ? 'Blisko. Powtórz:' : 'Posłuchaj i powtórz:';
    const cRes = await speakText(cuePl, { lang: 'pl-PL', rate: this.settings.speechRatePl, signal });
    if (signal.aborted || !this.running || cRes?.interruptedBySystem) return false;

    const slowRate = Math.max(0.76, this.settings.speechRateEn - 0.08);
    const mRes = await speakText(card.en, { lang: this.settings.enLang, rate: slowRate, signal });
    if (signal.aborted || !this.running || mRes?.interruptedBySystem) return false;

    if (isShadowing) {
      reviewCardSrs(card.id, evalRes.status === 'close' ? 3 : 1);
      return true;
    }

    await sleepMs(this.settings.btDelayMs + 350, signal);
    if (signal.aborted || !this.running) return false;

    playListenChime();
    this.emit({
      phase: 'listening',
      statusLabel: '🗣️ Powtórz teraz spokojnie za lektorem…',
      subLabel: card.en,
      revealEn: true
    });

    const retryMic = await listenForSpeech({
      lang: this.settings.enLang,
      maxWaitSec: Math.max(10, this.settings.listenWindowSec - 2),
      postSpeechSilenceSec: this.settings.postSpeechSilenceSec ?? 3.5,
      expectedWords,
      onInterim: (txt) => this.emit({ spokenTranscript: txt }),
      signal
    });

    if (signal.aborted || !this.running || retryMic.error === 'interrupted') return false;

    if (this.settings.autoPauseForNav !== false && detectNavigationSpeechBleed(retryMic.transcripts, card)) {
      this.handleNavigationInterrupt('nav-speech-bleed');
      return false;
    }

    const retryCmd = detectVoiceCommand(retryMic.transcripts);
    if (retryCmd === 'pause') {
      this.pause({ speakConfirm: true });
      return false;
    }

    const retryEval = evaluateSpokenAnswer(retryMic.transcripts, card);
    if (retryEval.scorePct >= 72) {
      playSuccessChime();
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
