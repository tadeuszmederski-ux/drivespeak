// DriveSpeak PWA Main Controller (UI, Blind Gestures, Decks, Settings & Service Worker)

import { CATEGORIES } from './data/phrases.js';
import {
  getDeckSummary,
  getAllPhrases,
  loadCustomPhrases,
  addCustomPhrase,
  deleteCustomPhrase,
  importCustomBatch,
  exportProgressJson,
  importProgressJson
} from './srs.js';
import { HandsFreeEngine } from './engine.js';
import { speakText } from './audio.js';

const el = (id) => document.getElementById(id);

let deferredInstallPrompt = null;
let toastTimer = null;

function showToast(msg) {
  const banner = el('toastBanner');
  banner.textContent = msg;
  banner.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    banner.hidden = true;
  }, 3600);
}

const engine = new HandsFreeEngine({
  onStateChange: renderCockpitState,
  onDeckUpdate: renderDeckStats,
  onToast: showToast
});

// ======================== RENDER COCKPIT ========================

const BUCKET_LABELS = {
  new: ['NOWE ZDANIE', 'bucket-new'],
  review: ['POWTÓRKA SRS', 'bucket-review'],
  retry: ['UTRWALENIE W TRASIE', 'bucket-retry'],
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

function renderCockpitState(st) {
  el('liveDot').classList.toggle('live', st.running);

  const orb = el('btnVoiceOrb');
  orb.className = `voice-orb phase-${st.phase || 'idle'}`;
  const meta = ORB_META[st.phase] || ORB_META.idle;
  el('orbIcon').textContent = st.running && st.phase === 'idle' ? '⏸' : meta.icon;
  el('orbTitle').textContent = !st.running && st.card ? 'WZNÓW JAZDĘ' : meta.title;

  el('statusMain').textContent = st.statusLabel || '';
  el('statusSub').textContent = st.subLabel || '';

  if (st.card) {
    const cat = CATEGORIES.find((c) => c.id === st.card.cat);
    el('cardCatBadge').textContent = `${cat ? `${cat.icon} ${cat.name}` : st.card.cat} • ${st.card.level}`;
    const [bText, bCls] = BUCKET_LABELS[st.bucket] || ['SESJA', ''];
    const bucketEl = el('cardBucketBadge');
    bucketEl.textContent = bText;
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
}

function renderDeckStats(summary) {
  if (!summary) summary = getDeckSummary(engine.settings);
  el('statDue').textContent = summary.dueCount;
  el('statNew').textContent = summary.newCount;
  el('statToday').textContent = summary.stats.todayCount;
  el('lblSpeed').textContent = `Tempo ${Math.round(engine.settings.speechRateEn * 100)}%`;

  const banner = el('deckStatsBanner');
  if (banner) {
    banner.innerHTML =
      `Aktywna pula: <strong>${summary.totalFiltered}</strong> zdań (z ${summary.totalAll}) • ` +
      `Do powtórki dziś: <strong>${summary.dueCount}</strong> • ` +
      `Opanowane (7+ dni): <strong>${summary.masteredCount}</strong> • ` +
      `Seria dni: <strong>${summary.stats.streakDays} 🔥</strong>`;
  }
}

// ======================== CONTROLS & BLIND SWIPE GESTURES ========================

el('btnVoiceOrb').addEventListener('click', () => engine.toggle());

el('btnRepeat').addEventListener('click', () => {
  if (!engine.running) engine.start();
  else engine.triggerRepeat();
});

el('btnHint').addEventListener('click', () => {
  if (!engine.running) engine.start();
  else engine.triggerHint();
});

el('btnSlower').addEventListener('click', () => {
  engine.triggerSlower();
  renderDeckStats();
});

el('btnSkip').addEventListener('click', () => {
  if (!engine.running) engine.start();
  else engine.triggerSkip();
});

// Mode bar buttons
document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode;
    document.querySelectorAll('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    engine.updateSettings({ mode });
    if (engine.running) {
      engine.triggerRepeat();
    }
  });
});

// Sync initial active mode button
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
    showToast('💡 Podpowiedź');
    engine.triggerHint();
  }
}, { passive: true });

// Keyboard shortcuts for desktop testing (Space = Start/Pause, ArrowRight = Skip, ArrowLeft = Repeat, H = Hint)
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    engine.toggle();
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
  const all = getAllPhrases();
  const selCats = new Set(engine.settings.selectedCats);
  const selLvls = new Set(engine.settings.selectedLevels);

  const catGrid = el('categoryChips');
  catGrid.innerHTML = '';
  for (const cat of CATEGORIES) {
    const count = all.filter((p) => p.cat === cat.id).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-chip ${selCats.has(cat.id) ? 'selected' : ''}`;
    btn.innerHTML = `<strong>${cat.icon} ${cat.name} (${count})</strong><small>${cat.desc}</small>`;
    btn.addEventListener('click', () => {
      const next = new Set(engine.settings.selectedCats);
      if (next.has(cat.id) && next.size > 1) next.delete(cat.id);
      else next.add(cat.id);
      engine.updateSettings({ selectedCats: [...next] });
      renderDecksModal();
    });
    catGrid.appendChild(btn);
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

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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

function syncSettingsInputs() {
  const s = engine.settings;
  el('setEnLang').value = s.enLang;
  el('setRateEn').value = s.speechRateEn;
  el('valRateEn').textContent = `${Math.round(s.speechRateEn * 100)}%`;
  el('setListenSec').value = s.listenWindowSec;
  el('valListenSec').textContent = `${s.listenWindowSec} s`;
  el('setBtDelay').value = s.btDelayMs;
  el('valBtDelay').textContent = `${s.btDelayMs} ms`;
  el('setPassiveSec').value = s.passiveThinkSec;
  el('valPassiveSec').textContent = `${s.passiveThinkSec} s`;
}

el('setEnLang').addEventListener('change', (e) => engine.updateSettings({ enLang: e.target.value }));
el('setRateEn').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valRateEn').textContent = `${Math.round(v * 100)}%`;
  engine.updateSettings({ speechRateEn: v });
});
el('setListenSec').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  el('valListenSec').textContent = `${v} s`;
  engine.updateSettings({ listenWindowSec: v });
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
    showToast('✅ Przywrócono postępy SRS i własne zdania!');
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
