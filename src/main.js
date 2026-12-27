// DriveSpeak PWA Main Controller (UI, Timed Lessons, Progress Tests, Adaptive Exercises & Blind Gestures)

import { CATEGORIES } from './data/phrases.js';
import {
  getDeckSummary,
  loadCustomPhrases,
  addCustomPhrase,
  deleteCustomPhrase,
  importCustomBatch,
  exportProgressJson,
  importProgressJson,
  proposeLessonDuration,
  getTestDueStatus,
  loadTestState,
  getCategoryPackStats,
  unlockNextCategoryPack
} from './srs.js';
import { HandsFreeEngine } from './engine.js';
import { speakText } from './audio.js';

const el = (id) => document.getElementById(id);

let deferredInstallPrompt = null;
let toastTimer = null;
let selectedPreStartMin = 15;
let pendingSelfGradeResolver = null;

function showToast(msg) {
  const banner = el('toastBanner');
  banner.textContent = msg;
  banner.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    banner.hidden = true;
  }, 3800);
}

function escapeHtml(s) {
  return String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

function formatSec(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDurationLabel(min) {
  return min === 0 ? 'Bez limitu' : `${min} min`;
}

const engine = new HandsFreeEngine({
  onStateChange: renderCockpitState,
  onDeckUpdate: renderDeckStats,
  onToast: showToast,
  onLessonTimer: renderLessonTimer,
  onLessonComplete: handleLessonComplete,
  onTestComplete: handleTestComplete,
  onRequestSelfGrade: requestSelfGradeFallback
});

// ======================== SELF-GRADE FALLBACK (DESKTOP WITHOUT WEB SPEECH MIC) ========================

function requestSelfGradeFallback() {
  const bar = el('selfGradeBar');
  bar.hidden = false;
  return new Promise((resolve) => {
    pendingSelfGradeResolver = (score) => {
      bar.hidden = true;
      pendingSelfGradeResolver = null;
      resolve(score);
    };
  });
}

document.querySelectorAll('[data-self-score]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (pendingSelfGradeResolver) {
      pendingSelfGradeResolver(Number(btn.dataset.selfScore));
    }
  });
});

// ======================== RENDER COCKPIT & LESSON STRIP ========================

const BUCKET_LABELS = {
  new: ['NOWE ZDANIE', 'bucket-new'],
  review: ['POWTÓRKA SRS', 'bucket-review'],
  retry: ['UTRWALENIE W TRASIE', 'bucket-retry'],
  warmup: ['ROZGRZEWKA PO TEŚCIE', 'bucket-warmup'],
  test: ['🎯 TEST POSTĘPÓW', 'bucket-test'],
  ahead: ['TRENING DODATKOWY', '']
};

const ORB_META = {
  'idle': { icon: '▶', title: 'START JAZDY' },
  'speaking-pl': { icon: '🔊', title: 'LEKTOR PL' },
  'speaking-en': { icon: '🇬🇧', title: 'WZORZEC EN' },
  'listening': { icon: '🎙️', title: 'SŁUCHAM…' },
  'thinking': { icon: '💭', title: 'POMYŚL…' },
  'feedback-good': { icon: '✅', title: 'TRAFIONE' },
  'feedback-retry': { icon: '🔁', title: 'POWTÓRZ' }
};

const MODE_DESCRIPTIONS = {
  active: {
    badge: '🎙️ Tryb Trener (Aktywny)',
    pl: 'Lektor czyta zdanie po polsku → masz czas na namysł → mówisz po angielsku do mikrofonu (program czeka do końca Twojej wypowiedzi).',
    en: 'Press START JAZDY — speak the full sentence at your own pace.'
  },
  shadowing: {
    badge: '🗣️ Tryb Powtarzaj (Shadowing)',
    pl: 'Lektor czyta znaczenie po polsku → odtwarza wzorzec po angielsku → powtarzasz całe zdanie na głos za lektorem.',
    en: 'Listen to the native pattern first, then repeat aloud.'
  },
  passive: {
    badge: '📻 Tryb Radio (Odsłuch bez mikrofonu)',
    pl: 'Tryb jak audio-kurs w radiu (gdy nie chcesz używać mikrofonu): Lektor PL → chwila ciszy na ułożenie w myślach → dwukrotny wzorzec EN → automatycznie kolejne zdanie. Naciśnij START JAZDY!',
    en: 'Hands-free audio-only radio loop — press START JAZDY to play!'
  }
};

function renderCockpitState(st) {
  el('liveDot').classList.toggle('live', st.running);

  const orb = el('btnVoiceOrb');
  const visualPhase = st.pausedForNav ? 'nav-pause' : (st.phase || 'idle');
  orb.className = `voice-orb phase-${visualPhase}`;
  const meta = ORB_META[st.phase] || ORB_META.idle;

  if (st.pausedForNav) {
    el('orbIcon').textContent = '🗺️';
    el('orbTitle').textContent = 'NAWIGACJA…';
  } else {
    el('orbIcon').textContent = st.running && st.phase === 'idle' ? '⏸' : meta.icon;
    if (!st.running && engine.hasActivePausedSession()) {
      el('orbTitle').textContent = st.isTestMode ? 'WZNÓW TEST' : 'WZNÓW (POWTÓRZ)';
    } else {
      el('orbTitle').textContent = meta.title;
    }
  }

  el('statusMain').textContent = st.statusLabel || '';
  el('statusSub').textContent = st.subLabel || '';

  if (st.card) {
    const cat = CATEGORIES.find((c) => c.id === st.card.cat);
    el('cardCatBadge').textContent = `${cat ? `${cat.icon} ${cat.name}` : st.card.cat} • ${st.card.level}`;
    const [bText, bCls] = BUCKET_LABELS[st.bucket] || ['SESJA', ''];
    const bucketEl = el('cardBucketBadge');
    bucketEl.textContent =
      st.isTestMode && st.testProgress
        ? `🎯 TEST ${st.testProgress.index}/${st.testProgress.total}`
        : bText;
    bucketEl.className = `badge-bucket ${bCls}`;

    el('phrasePl').textContent = st.card.pl;
    const enEl = el('phraseEn');
    if (st.revealEn) {
      enEl.textContent = st.card.en;
      enEl.className = 'phrase-en';
    } else if (st.hintText) {
      enEl.textContent = `💡 ${st.hintText}`;
      enEl.className = 'phrase-en hint-only';
    } else {
      enEl.textContent = st.card.en;
      enEl.className = 'phrase-en hidden-answer';
    }
  }

  const tBox = el('transcriptBox');
  if (st.spokenTranscript) {
    tBox.hidden = false;
    const pctBit = st.scorePct != null ? ` (${st.scorePct}%)` : '';
    el('transcriptText').textContent = `„${st.spokenTranscript}”${pctBit}`;
  } else {
    tBox.hidden = true;
  }

  if (st.isTestMode && st.testProgress) {
    const track = el('lessonProgressTrack');
    const fill = el('lessonProgressFill');
    track.hidden = false;
    fill.style.width = `${Math.round((st.testProgress.index / st.testProgress.total) * 100)}%`;
    el('btnTestStatusPill').className = 'strip-pill test-running';
    el('lblTestStatus').textContent = `🎯 Test: ${st.testProgress.index}/${st.testProgress.total}`;
  }
}

function renderLessonTimer(tm) {
  const pill = el('btnLessonTimePill');
  const lbl = el('lblLessonTimer');
  const track = el('lessonProgressTrack');
  const fill = el('lessonProgressFill');

  if (tm.isTestMode) {
    pill.className = 'strip-pill';
    lbl.textContent = '⏱️ Tryb testowy';
    return;
  }

  if (tm.active) {
    pill.className = 'strip-pill active-timer';
    if (tm.targetSec > 0) {
      lbl.textContent = `⏱️ ${formatSec(tm.remainingSec)} • ${tm.cardsDone} zd.`;
      track.hidden = false;
      fill.style.width = `${tm.pct}%`;
    } else {
      lbl.textContent = `⏱️ ${formatSec(tm.elapsedSec)} (ciągła) • ${tm.cardsDone} zd.`;
      track.hidden = true;
    }
  } else {
    pill.className = 'strip-pill';
    const dMin = engine.settings.lessonDurationMin ?? 15;
    lbl.textContent = `⏱️ Lekcja: ${formatDurationLabel(dMin)}`;
    track.hidden = true;
    fill.style.width = '0%';
  }
}

function renderDeckStats(summary) {
  if (!summary) summary = getDeckSummary(engine.settings);
  el('statDue').textContent = summary.dueCount;
  el('statNew').textContent = summary.newCount;
  el('statToday').textContent = summary.stats.todayCount;
  el('lblSpeed').textContent = `Tempo ${Math.round(engine.settings.speechRateEn * 100)}%`;

  // Update periodic test indicator & adaptation pill
  const testDue = summary.testDue || getTestDueStatus(engine.settings);
  const tState = summary.testState || loadTestState();
  const profile = tState.adaptiveProfile;

  el('testDueDot').hidden = !testDue.due;

  if (!engine.isTestMode) {
    const testPill = el('btnTestStatusPill');
    const testLbl = el('lblTestStatus');
    if (testDue.due) {
      testPill.className = 'strip-pill test-due';
      testLbl.textContent = '🎯 Zrób Test Postępów!';
    } else if (profile) {
      testPill.className = 'strip-pill';
      const adaptBit = engine.settings.autoAdaptExercises ? ' • Adaptacja' : '';
      testLbl.textContent = `🧠 ${profile.estimatedLevel} (${profile.overallPct}%)${adaptBit}`;
    } else {
      testPill.className = 'strip-pill';
      testLbl.textContent = '🎯 Test poziomu';
    }
  }

  const banner = el('deckStatsBanner');
  if (banner) {
    banner.innerHTML =
      `Aktywne wyrażenia: <strong>${summary.totalFiltered}</strong> (odblokowane <strong>${summary.totalUnlocked || summary.totalFiltered}</strong> z <strong>${summary.totalAll}</strong> w bazie) • ` +
      `Do powtórki dziś: <strong>${summary.dueCount}</strong> • ` +
      `Opanowane (7+ dni): <strong>${summary.masteredCount}</strong> • ` +
      `Lekcje: <strong>${summary.stats.completedLessons || 0}</strong> • ` +
      `Seria: <strong>${summary.stats.streakDays} 🔥</strong>`;
  }
}

// ======================== PRE-START LESSON DURATION PROPOSER MODAL ========================

function openPreStartModal() {
  const proposal = proposeLessonDuration(engine.settings);
  const testDue = getTestDueStatus(engine.settings);

  selectedPreStartMin = proposal.recommendedMin;

  const callout = el('preStartTestCallout');
  if (testDue.due) {
    callout.hidden = false;
    el('preStartTestReason').textContent = testDue.reason;
  } else {
    callout.hidden = true;
  }

  const estStr = proposal.estPhrases ? ` (~${proposal.estPhrases} zdań)` : '';
  el('proposalBadge').textContent = `${formatDurationLabel(proposal.recommendedMin)}${estStr}`;
  el('proposalReason').textContent = proposal.reason;
  el('chkAskDurationEachTime').checked = engine.settings.askLessonDuration !== false;

  renderDurationPresets(proposal);
  updatePreStartButtons();
  el('modalPreStart').hidden = false;
}

function renderDurationPresets(proposal) {
  const grid = el('durationPresetGrid');
  grid.innerHTML = '';
  for (const p of proposal.presets) {
    const isRec = p.min === proposal.recommendedMin;
    const isSel = p.min === selectedPreStartMin;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dur-chip ${isRec ? 'recommended' : ''} ${isSel ? 'selected' : ''}`;
    btn.innerHTML = `
      <strong>
        <span>${p.label}</span>
        ${isRec ? '<span class="rec-tag">PROPONOWANY</span>' : ''}
      </strong>
      <small>${p.desc}</small>
    `;
    btn.addEventListener('click', () => {
      selectedPreStartMin = p.min;
      renderDurationPresets(proposal);
      updatePreStartButtons();
    });
    grid.appendChild(btn);
  }
}

function updatePreStartButtons() {
  el('lblCustomDur').textContent = formatDurationLabel(selectedPreStartMin);
  el('btnConfirmStartLesson').textContent =
    selectedPreStartMin === 0
      ? '🚗 Start jazdy ciągłej (bez limitu)'
      : `🚗 Start lekcji (${selectedPreStartMin} min)`;
}

el('btnDurMinus').addEventListener('click', () => {
  if (selectedPreStartMin <= 5) selectedPreStartMin = 0;
  else selectedPreStartMin = Math.max(5, selectedPreStartMin - 5);
  renderDurationPresets(proposeLessonDuration(engine.settings));
  updatePreStartButtons();
});

el('btnDurPlus').addEventListener('click', () => {
  selectedPreStartMin = selectedPreStartMin === 0 ? 5 : Math.min(60, selectedPreStartMin + 5);
  renderDurationPresets(proposeLessonDuration(engine.settings));
  updatePreStartButtons();
});

el('chkAskDurationEachTime').addEventListener('change', (e) => {
  engine.updateSettings({ askLessonDuration: e.target.checked });
});

el('btnConfirmStartLesson').addEventListener('click', () => {
  el('modalPreStart').hidden = true;
  engine.startLesson({ durationMin: selectedPreStartMin });
});

el('btnPreStartRunTest').addEventListener('click', () => {
  el('modalPreStart').hidden = true;
  engine.startProgressTest();
});

el('btnVoiceAskDuration').addEventListener('click', async () => {
  const btn = el('btnVoiceAskDuration');
  btn.disabled = true;
  btn.textContent = '🎙️ Słucham odpowiedzi…';
  const choice = await engine.askDurationByVoice();
  btn.disabled = false;
  btn.textContent = '🎙️ Zapytaj mnie głosem (Hands-Free)';

  if (choice === 'test') {
    el('modalPreStart').hidden = true;
    showToast('🎯 Uruchamiam Test Postępów!');
    engine.startProgressTest();
  } else if (typeof choice === 'number') {
    selectedPreStartMin = choice;
    updatePreStartButtons();
    el('modalPreStart').hidden = true;
    showToast(`⏱️ Wybrano czas lekcji: ${formatDurationLabel(choice)}`);
    engine.startLesson({ durationMin: choice });
  } else {
    showToast('Nie usłyszałem liczby minut — wybierz przyciskiem lub spróbuj ponownie.');
  }
});

// ======================== LESSON COMPLETE & TEST COMPLETE HANDLERS ========================

function handleLessonComplete(summary) {
  const avgBit =
    summary.avgPct != null
      ? `<div class="big-score">${summary.avgPct}%</div><div>Średnia skuteczność odpowiedzi</div>`
      : `<div class="big-score">${summary.cardsDone}</div><div>Przećwiczonych zdań</div>`;

  el('lessonDoneStats').innerHTML = `
    ${avgBit}
    <div style="margin-top:8px;color:#94a3b8;font-size:0.88rem">
      Czas lekcji: <strong>${summary.durationMin} min</strong> • Przećwiczono: <strong>${summary.cardsDone} zdań</strong>
    </div>
  `;

  el('lessonDoneTestPrompt').hidden = !summary.testDue?.due;
  el('modalLessonDone').hidden = false;
}

el('btnExtendLesson5').addEventListener('click', () => {
  el('modalLessonDone').hidden = true;
  engine.extendLesson(5);
});

el('btnLessonDoneRunTest').addEventListener('click', () => {
  el('modalLessonDone').hidden = true;
  engine.startProgressTest();
});

function handleTestComplete() {
  renderProgressModal();
  el('modalProgress').hidden = false;
}

// ======================== PROGRESS TEST & ADAPTATION MODAL ========================

function renderProgressModal() {
  const tState = loadTestState();
  const testDue = getTestDueStatus(engine.settings);
  const stats = getDeckSummary(engine.settings).stats;

  el('setAutoAdapt').checked = engine.settings.autoAdaptExercises !== false;
  el('setTestEveryLessons').value = String(engine.settings.testEveryLessons ?? 3);
  el('setTestQuestionCount').value = String(engine.settings.testQuestionCount ?? 8);

  el('progressScheduleBanner').innerHTML =
    `<strong>Status testów:</strong> ${escapeHtml(testDue.reason)}<br/>` +
    `Ukończone lekcje łącznie: <strong>${stats.completedLessons || 0}</strong> • ` +
    `Wykonane testy: <strong>${tState.history.length}</strong>`;

  // 1) Active Adaptive Profile Card
  const adaptBox = el('adaptiveProfileBox');
  const prof = tState.adaptiveProfile;
  if (prof) {
    const tierLabels = {
      support: '🌱 Wsparcie i budowanie bazy',
      balanced: '⚖️ Trening zbalansowany',
      challenge: '🔥 Wyzwanie i płynność (Fluency)'
    };
    const weakNames = (prof.weakCats || [])
      .map((id) => CATEGORIES.find((c) => c.id === id)?.name || id)
      .join(', ');

    adaptBox.innerHTML = `
      <div class="adapt-card">
        <h4>🧠 Aktywny profil ćwiczeń (po teście: ${prof.overallPct}% • Poziom ${prof.estimatedLevel})</h4>
        <div>Tryb trudności: <strong>${tierLabels[prof.tier] || prof.tier}</strong> • Poziomy priorytetowe: <strong>${(prof.focusLevels || []).join(', ')}</strong></div>
        ${weakNames ? `<div>Priorytet tematów (2.6×): <strong>${escapeHtml(weakNames)}</strong></div>` : ''}
        <ul>
          ${(prof.adaptations || []).map((a) => `<li>${escapeHtml(a)}</li>`).join('')}
        </ul>
      </div>
    `;
  } else {
    adaptBox.innerHTML = `
      <div class="guide-box">
        <strong>🎯 Brak wykonanego testu postępów</strong><br/>
        Uruchom pierwszy 3-minutowy Test Postępów powyżej — DriveSpeak oceni Twój poziom mówiony (A2–C1) i automatycznie dopasuje ćwiczenia, tempo oraz słabsze kategorie.
      </div>
    `;
  }

  // 2) Latest Test Breakdown
  const latestBox = el('latestTestDetailBox');
  const latest = tState.history[0];
  if (latest) {
    const dateStr = new Date(latest.dateIso).toLocaleDateString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
    const deltaHtml =
      latest.deltaPct == null
        ? ''
        : latest.deltaPct >= 0
          ? `<span style="color:#10b981;font-weight:800"> (+${latest.deltaPct}% vs poprzedni)</span>`
          : `<span style="color:#f59e0b;font-weight:800"> (${latest.deltaPct}% vs poprzedni)</span>`;

    const lvlPills = Object.entries(latest.byLevel || {})
      .map(
        ([lvl, v]) =>
          `<span class="mini-stat-pill"><strong>${lvl}:</strong> ${v.avgPct}% (${v.count})</span>`
      )
      .join('');

    const catPills = (latest.catScores || [])
      .map((c) => {
        const cat = CATEGORIES.find((x) => x.id === c.catId);
        return `<span class="mini-stat-pill">${cat ? cat.icon : ''} ${escapeHtml(cat ? cat.name : c.catId)}: <strong>${c.avgPct}%</strong></span>`;
      })
      .join('');

    const itemsHtml = (latest.items || [])
      .map(
        (it) => `
        <div class="custom-item">
          <div>
            <strong>${escapeHtml(it.pl)}</strong> <small style="color:#94a3b8">[${it.level}]</small><br/>
            <span style="color:#7dd3fc">Wzorzec: ${escapeHtml(it.en)}</span><br/>
            <small style="color:${it.scorePct >= 75 ? '#10b981' : '#f59e0b'}">
              Twoja odpowiedź: ${escapeHtml(it.spoken || '(brak)')} — <strong>${it.scorePct}%</strong>
            </small>
          </div>
        </div>`
      )
      .join('');

    latestBox.innerHTML = `
      <div class="test-report-card">
        <h4>📊 Ostatni test (${dateStr}) — ${latest.overallPct}% • Poziom ${latest.estimatedLevel}${deltaHtml}</h4>
        <div>Zaliczono poprawnie: <strong>${latest.passedCount} / ${latest.questionCount}</strong> zdań</div>
        <div class="score-pills-row">${lvlPills}</div>
        <div class="score-pills-row">${catPills}</div>
        <details class="batch-details">
          <summary>🔍 Zobacz szczegóły odpowiedzi (${latest.items?.length || 0} zdań)</summary>
          <div class="custom-list" style="margin-top:8px">${itemsHtml}</div>
        </details>
      </div>
    `;
  } else {
    latestBox.innerHTML = '';
  }

  // 3) History Trend
  const histBox = el('testHistoryBox');
  if (tState.history.length > 1) {
    const rows = tState.history
      .slice(0, 8)
      .map((h, idx) => {
        const d = new Date(h.dateIso).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });
        return `
          <div class="history-row">
            <span style="min-width:52px;color:#94a3b8">${idx === 0 ? 'Ostatni' : d}</span>
            <div class="history-bar-wrap">
              <div class="history-bar-fill" style="width:${h.overallPct}%"></div>
            </div>
            <strong>${h.overallPct}% (${h.estimatedLevel})</strong>
          </div>
        `;
      })
      .join('');
    histBox.innerHTML = `<h3>📈 Historia wyników testów</h3><div class="history-list">${rows}</div>`;
  } else {
    histBox.innerHTML = '';
  }
}

el('btnRunTestNow').addEventListener('click', () => {
  el('modalProgress').hidden = true;
  engine.startProgressTest();
});

el('setAutoAdapt').addEventListener('change', (e) => {
  engine.updateSettings({ autoAdaptExercises: e.target.checked });
  renderDeckStats();
});

el('setTestEveryLessons').addEventListener('change', (e) => {
  engine.updateSettings({ testEveryLessons: Number(e.target.value) });
  renderProgressModal();
  renderDeckStats();
});

el('setTestQuestionCount').addEventListener('change', (e) => {
  engine.updateSettings({ testQuestionCount: Number(e.target.value) });
});

// ======================== CONTROLS & BLIND SWIPE GESTURES ========================

function handleStartOrToggle() {
  if (engine.running) {
    engine.pause();
    return;
  }
  if (engine.hasActivePausedSession()) {
    engine.resumeOrStart();
    return;
  }
  const testDue = getTestDueStatus(engine.settings);
  if (engine.settings.askLessonDuration !== false || testDue.due) {
    openPreStartModal();
  } else {
    engine.startLesson({ durationMin: engine.settings.lessonDurationMin });
  }
}

el('btnVoiceOrb').addEventListener('click', handleStartOrToggle);

el('btnLessonTimePill').addEventListener('click', () => {
  if (engine.running) engine.pause();
  openPreStartModal();
});

el('btnTestStatusPill').addEventListener('click', () => {
  if (engine.running) engine.pause();
  renderProgressModal();
  el('modalProgress').hidden = false;
});

el('btnOpenProgress').addEventListener('click', () => {
  if (engine.running) engine.pause();
  renderProgressModal();
  el('modalProgress').hidden = false;
});

el('btnRepeat').addEventListener('click', () => {
  if (!engine.running) handleStartOrToggle();
  else engine.triggerRepeat();
});

el('btnHint').addEventListener('click', () => {
  if (!engine.running) handleStartOrToggle();
  else engine.triggerHint();
});

el('btnSlower').addEventListener('click', () => {
  engine.triggerSlower();
  renderDeckStats();
});

el('btnSkip').addEventListener('click', () => {
  if (!engine.running) handleStartOrToggle();
  else engine.triggerSkip();
});

// Mode bar buttons
document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    engine.updateSettings({ mode });

    if (engine.running && !engine.isTestMode) {
      showToast(
        mode === 'passive'
          ? '📻 Przełączono na Tryb Radio (odsłuch bez mikrofonu)'
          : mode === 'shadowing'
            ? '🗣️ Przełączono na Powtarzanie za lektorem'
            : '🎙️ Przełączono na aktywnego Trenera'
      );
      engine.triggerRepeat();
    } else if (!engine.running && !engine.hasActivePausedSession()) {
      const desc = MODE_DESCRIPTIONS[mode] || MODE_DESCRIPTIONS.active;
      el('cardCatBadge').textContent = desc.badge;
      el('phrasePl').textContent = desc.pl;
      el('phraseEn').textContent = desc.en;
      el('phraseEn').className = 'phrase-en hidden-answer';
      showToast(
        mode === 'passive'
          ? '📻 Wybrano Tryb Radio — naciśnij START JAZDY, aby uruchomić odsłuch!'
          : `${desc.badge} — naciśnij START JAZDY`
      );
    }
  });
});

document.querySelectorAll('.mode-btn').forEach((b) => {
  b.classList.toggle('active', b.dataset.mode === engine.settings.mode);
});

// Blind Car Swipe Gestures on Cockpit (Left = Repeat, Right = Skip, Up = Hint)
let touchStartX = 0;
let touchStartY = 0;
const cockpitZone = el('cockpitZone');

cockpitZone.addEventListener('touchstart', (e) => {
  const t = e.changedTouches?.[0];
  if (!t) return;
  touchStartX = t.clientX;
  touchStartY = t.clientY;
}, { passive: true });

cockpitZone.addEventListener('touchend', (e) => {
  if (!engine.running) return;
  const t = e.changedTouches?.[0];
  if (!t) return;
  const dx = t.clientX - touchStartX;
  const dy = t.clientY - touchStartY;

  if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    if (dx > 0) {
      showToast('⏭️ Następne zdanie');
      engine.triggerSkip();
    } else {
      showToast('🔁 Powtarzam');
      engine.triggerRepeat();
    }
  } else if (dy < -70 && Math.abs(dy) > Math.abs(dx) * 1.3) {
    if (engine.isTestMode) {
      showToast('🎯 W teście brak podpowiedzi');
    } else {
      showToast('💡 Podpowiedź');
      engine.triggerHint();
    }
  }
}, { passive: true });

// Keyboard shortcuts for desktop testing
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  const anyModalOpen = [...document.querySelectorAll('.modal-backdrop')].some((m) => !m.hidden);
  if (anyModalOpen) return;

  if (e.code === 'Space') {
    e.preventDefault();
    handleStartOrToggle();
  } else if (e.code === 'ArrowRight' && engine.running) {
    engine.triggerSkip();
  } else if (e.code === 'ArrowLeft' && engine.running) {
    engine.triggerRepeat();
  } else if (e.key?.toLowerCase() === 'h' && engine.running) {
    engine.triggerHint();
  }
});

// ======================== DECKS & CUSTOM PHRASES MODAL ========================

function renderDecksModal() {
  const packStats = getCategoryPackStats(engine.settings);
  const selCats = new Set(engine.settings.selectedCats);
  const selLvls = new Set(engine.settings.selectedLevels);

  el('chkAutoUnlockPacks').checked = engine.settings.autoUnlockPacks !== false;

  const catGrid = el('categoryChips');
  catGrid.innerHTML = '';
  for (const cat of CATEGORIES) {
    const pst = packStats[cat.id];
    const cardWrap = document.createElement('div');
    cardWrap.className = `cat-chip ${selCats.has(cat.id) ? 'selected' : ''}`;

    const countLabel =
      cat.id === 'custom'
        ? `(${pst.totalCount})`
        : `(${pst.unlockedCount} / ${pst.totalCount})`;

    const stageInfo =
      cat.id === 'custom'
        ? `<small>${cat.desc}</small>`
        : `<small>${cat.desc}</small>
           <div class="cat-pack-meta">Paczka ${pst.stage}/${pst.maxStage} • Poznane: ${pst.learnedCount}/${pst.unlockedCount} (${pst.masteryPct}%)</div>
           <div class="cat-pack-bar"><div style="width:${pst.masteryPct}%"></div></div>`;

    cardWrap.innerHTML = `
      <div class="cat-toggle-area">
        <strong>${cat.icon} ${cat.name} ${countLabel}</strong>
        ${stageInfo}
      </div>
      ${
        pst.hasNextPack
          ? `<button type="button" class="unlock-pack-btn" data-unlock-cat="${cat.id}">➕ Dołóż Paczkę ${pst.stage + 1} (+${pst.nextPackSize} wyrażeń)</button>`
          : cat.id !== 'custom'
            ? `<div class="cat-pack-meta" style="color:#10b981">✅ Wszystkie 3 paczki aktywne (${pst.totalCount} wyrażeń)</div>`
            : ''
      }
    `;

    cardWrap.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-unlock-cat]')) return;
      const next = new Set(engine.settings.selectedCats);
      if (next.has(cat.id) && next.size > 1) next.delete(cat.id);
      else next.add(cat.id);
      engine.updateSettings({ selectedCats: [...next] });
      renderDecksModal();
    });

    const unlockBtn = cardWrap.querySelector('[data-unlock-cat]');
    if (unlockBtn) {
      unlockBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const unlocked = unlockNextCategoryPack(engine.settings, cat.id);
        if (unlocked) {
          engine.settings = unlocked.nextSettings;
          if (!engine.settings.selectedCats.includes(cat.id)) {
            engine.updateSettings({ selectedCats: [...engine.settings.selectedCats, cat.id] });
          }
          showToast(`🎉 Dołożono Paczkę ${unlocked.newStage}/3 (+${unlocked.addedCount} wyrażeń) w kategorii ${unlocked.catName}!`);
          renderDecksModal();
        }
      });
    }

    catGrid.appendChild(cardWrap);
  }

  const lvlRow = el('levelChips');
  lvlRow.innerHTML = '';
  for (const lvl of ['A2', 'B1', 'B2', 'C1']) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lvl-chip ${selLvls.has(lvl) ? 'selected' : ''}`;
    btn.textContent = lvl;
    btn.addEventListener('click', () => {
      const next = new Set(engine.settings.selectedLevels);
      if (next.has(lvl) && next.size > 1) next.delete(lvl);
      else next.add(lvl);
      engine.updateSettings({ selectedLevels: [...next] });
      renderDecksModal();
    });
    lvlRow.appendChild(btn);
  }

  const customWrap = el('customListWrap');
  const customs = loadCustomPhrases();
  customWrap.innerHTML = customs.length
    ? customs
        .slice(0, 30)
        .map(
          (c) => `
        <div class="custom-item">
          <div><strong>${escapeHtml(c.pl)}</strong><br/><span style="color:#7dd3fc">${escapeHtml(c.en)}</span></div>
          <button type="button" data-del="${c.id}" aria-label="Usuń">🗑️</button>
        </div>`
        )
        .join('')
    : '<small style="color:#94a3b8">Brak własnych zdań — dodaj powyżej swoje zwroty z pracy lub rozmów.</small>';

  customWrap.querySelectorAll('[data-del]').forEach((b) => {
    b.addEventListener('click', () => {
      deleteCustomPhrase(b.dataset.del);
      renderDecksModal();
      renderDeckStats();
    });
  });

  renderDeckStats();
}

el('formAddCustom').addEventListener('submit', (e) => {
  e.preventDefault();
  const pl = el('inputCustomPl').value;
  const en = el('inputCustomEn').value;
  const level = el('selectCustomLevel').value;
  const added = addCustomPhrase({ pl, en, level });
  if (added) {
    el('inputCustomPl').value = '';
    el('inputCustomEn').value = '';
    if (!engine.settings.selectedCats.includes('custom')) {
      engine.updateSettings({ selectedCats: [...engine.settings.selectedCats, 'custom'] });
    }
    showToast('⭐ Dodano własne zdanie do puli!');
    renderDecksModal();
  }
});

el('btnImportBatch').addEventListener('click', () => {
  const count = importCustomBatch(el('textareaBatch').value);
  if (count > 0) {
    el('textareaBatch').value = '';
    showToast(`⭐ Zaimportowano ${count} zdań!`);
    renderDecksModal();
  } else {
    showToast('Wpisz linie w formacie: Polski | Angielski');
  }
});

// ======================== SETTINGS MODAL ========================

el('chkAutoUnlockPacks').addEventListener('change', (e) => {
  engine.updateSettings({ autoUnlockPacks: e.target.checked });
});

function syncSettingsInputs() {
  const s = engine.settings;
  el('setAskLessonDuration').checked = s.askLessonDuration !== false;
  el('setAutoPauseForNav').checked = s.autoPauseForNav !== false;
  el('setEnLang').value = s.enLang;
  el('setRateEn').value = s.speechRateEn;
  el('valRateEn').textContent = `${Math.round(s.speechRateEn * 100)}%`;
  el('setPreThinkSec').value = s.preMicThinkSec ?? 1.2;
  el('valPreThinkSec').textContent = `${(s.preMicThinkSec ?? 1.2).toFixed(1)} s`;
  el('setListenSec').value = s.listenWindowSec ?? 14;
  el('valListenSec').textContent = `${s.listenWindowSec ?? 14} s`;
  el('setPostSilenceSec').value = s.postSpeechSilenceSec ?? 3.5;
  el('valPostSilenceSec').textContent = `${(s.postSpeechSilenceSec ?? 3.5).toFixed(1)} s`;
  el('setBtDelay').value = s.btDelayMs;
  el('valBtDelay').textContent = `${s.btDelayMs} ms`;
  el('setPassiveSec').value = s.passiveThinkSec;
  el('valPassiveSec').textContent = `${s.passiveThinkSec} s`;
}

el('setAskLessonDuration').addEventListener('change', (e) =>
  engine.updateSettings({ askLessonDuration: e.target.checked })
);
el('setAutoPauseForNav').addEventListener('change', (e) =>
  engine.updateSettings({ autoPauseForNav: e.target.checked })
);
el('setEnLang').addEventListener('change', (e) => engine.updateSettings({ enLang: e.target.value }));
el('setRateEn').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valRateEn').textContent = `${Math.round(v * 100)}%`;
  engine.updateSettings({ speechRateEn: v });
});
el('setPreThinkSec').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valPreThinkSec').textContent = `${v.toFixed(1)} s`;
  engine.updateSettings({ preMicThinkSec: v });
});
el('setListenSec').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valListenSec').textContent = `${v} s`;
  engine.updateSettings({ listenWindowSec: v });
});
el('setPostSilenceSec').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valPostSilenceSec').textContent = `${v.toFixed(1)} s`;
  engine.updateSettings({ postSpeechSilenceSec: v });
});
el('setBtDelay').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valBtDelay').textContent = `${v} ms`;
  engine.updateSettings({ btDelayMs: v });
});
el('setPassiveSec').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valPassiveSec').textContent = `${v} s`;
  engine.updateSettings({ passiveThinkSec: v });
});

el('btnTestAudio').addEventListener('click', async () => {
  await speakText('Test głośników samochodu.', { lang: 'pl-PL', rate: 1.05 });
  await speakText('DriveSpeak hands-free audio check.', {
    lang: engine.settings.enLang,
    rate: engine.settings.speechRateEn
  });
});

el('btnExportJson').addEventListener('click', () => {
  const blob = new Blob([exportProgressJson()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `drivespeak-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

el('inputImportJson').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    importProgressJson(text);
    engine.settings = { ...engine.settings };
    renderDeckStats();
    showToast('✅ Przywrócono postępy SRS, testy i własne zdania!');
  } catch {
    showToast('Nieprawidłowy plik kopii JSON.');
  }
});

// Modal open/close
el('btnOpenDecks').addEventListener('click', () => {
  renderDecksModal();
  el('modalDecks').hidden = false;
});
el('btnOpenSettings').addEventListener('click', () => {
  syncSettingsInputs();
  el('modalSettings').hidden = false;
});

document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    el(btn.dataset.close).hidden = true;
  });
});

document.querySelectorAll('.modal-backdrop').forEach((bd) => {
  bd.addEventListener('click', (e) => {
    if (e.target === bd) bd.hidden = true;
  });
});

// ======================== PWA INSTALL & SERVICE WORKER ========================

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  el('btnInstallPwa').hidden = false;
});

el('btnInstallPwa').addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  el('btnInstallPwa').hidden = true;
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Initial render
renderDeckStats();
engine.emitLessonTimer();
