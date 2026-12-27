// Spaced Repetition System (SM-2 + intra-session car queue + custom phrases + stats)

import { BUILTIN_PHRASES } from './data/phrases.js';

const STORAGE_SRS_KEY = 'drivespeak_srs_v1';
const STORAGE_CUSTOM_KEY = 'drivespeak_custom_v1';
const STORAGE_STATS_KEY = 'drivespeak_stats_v1';
const STORAGE_SETTINGS_KEY = 'drivespeak_settings_v1';

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_SETTINGS = {
  mode: 'active',          // 'active' (PL->Mic->EN), 'shadowing' (PL->EN->Mic), 'passive' (PL->pause->ENx2)
  enLang: 'en-US',         // 'en-US' or 'en-GB'
  speechRateEn: 0.95,      // slightly clearer for car acoustics
  speechRatePl: 1.06,
  btDelayMs: 480,          // Bluetooth A2DP -> HFP switch buffer before opening mic
  listenWindowSec: 8,      // Max seconds waiting for speech
  passiveThinkSec: 4,      // Thinking pause in passive radio mode
  selectedCats: ['travel', 'everyday', 'business', 'audits', 'fluency', 'custom'],
  selectedLevels: ['A2', 'B1', 'B2', 'C1'],
  concisePrompts: true     // Avoid repetitive chatter ("Jak powiesz...") after 1st card
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
}

export function loadCustomPhrases() {
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveCustomPhrases(list) {
  try {
    localStorage.setItem(STORAGE_CUSTOM_KEY, JSON.stringify(list));
  } catch {}
}

export function addCustomPhrase({ pl, en, level = 'B1' }) {
  const cleanPl = String(pl || '').trim();
  const cleanEn = String(en || '').trim();
  if (!cleanPl || !cleanEn) return null;
  const list = loadCustomPhrases();
  const item = {
    id: `cu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    cat: 'custom',
    level,
    pl: cleanPl,
    en: cleanEn,
    accepted: []
  };
  list.unshift(item);
  saveCustomPhrases(list);
  return item;
}

export function deleteCustomPhrase(id) {
  const list = loadCustomPhrases().filter((x) => x.id !== id);
  saveCustomPhrases(list);
}

/**
 * Bulk import lines formatted as: "Polskie zdanie | English sentence"
 */
export function importCustomBatch(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let added = 0;
  const list = loadCustomPhrases();
  for (const line of lines) {
    const parts = line.split(/\s*[|;\t—–]\s*/);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      list.unshift({
        id: `cu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}-${added}`,
        cat: 'custom',
        level: 'B1',
        pl: parts[0].trim(),
        en: parts[1].trim(),
        accepted: parts.slice(2).map((s) => s.trim()).filter(Boolean)
      });
      added++;
    }
  }
  if (added > 0) saveCustomPhrases(list);
  return added;
}

export function getAllPhrases() {
  return [...loadCustomPhrases(), ...BUILTIN_PHRASES];
}

export function loadSrsState() {
  try {
    const raw = localStorage.getItem(STORAGE_SRS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSrsState(state) {
  try {
    localStorage.setItem(STORAGE_SRS_KEY, JSON.stringify(state));
  } catch {}
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadStats() {
  try {
    const raw = localStorage.getItem(STORAGE_STATS_KEY);
    const base = { totalReviews: 0, totalCorrect: 0, streakDays: 0, lastDay: null, todayCount: 0 };
    if (!raw) return base;
    const parsed = { ...base, ...JSON.parse(raw) };
    if (parsed.lastDay !== todayKey()) {
      parsed.todayCount = 0;
    }
    return parsed;
  } catch {
    return { totalReviews: 0, totalCorrect: 0, streakDays: 0, lastDay: null, todayCount: 0 };
  }
}

function recordStatReview(grade) {
  const stats = loadStats();
  const today = todayKey();
  if (stats.lastDay !== today) {
    if (stats.lastDay) {
      const prev = new Date(stats.lastDay);
      const curr = new Date(today);
      const diffDays = Math.round((curr - prev) / DAY_MS);
      stats.streakDays = diffDays === 1 ? stats.streakDays + 1 : 1;
    } else {
      stats.streakDays = 1;
    }
    stats.lastDay = today;
    stats.todayCount = 0;
  }
  stats.totalReviews += 1;
  stats.todayCount += 1;
  if (grade >= 3) stats.totalCorrect += 1;
  try {
    localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
  } catch {}
  return stats;
}

/**
 * Apply SM-2 Spaced Repetition update for a card.
 * grade:
 *   5 = perfect 1st try
 *   4 = good 1st try
 *   3 = close / shadowed on 2nd try
 *   1 = missed / silence (re-queued shortly inside the current drive!)
 */
export function reviewCardSrs(cardId, grade, nowMs = Date.now()) {
  const all = loadSrsState();
  const prev = all[cardId] || {
    reps: 0,
    intervalDays: 0,
    ease: 2.5,
    dueAt: 0,
    lapses: 0,
    seen: 0,
    lastGrade: 0
  };

  let { reps, intervalDays, ease, lapses } = prev;
  let dueAt = nowMs;

  if (grade >= 3) {
    if (reps === 0) {
      intervalDays = grade === 5 ? 2 : 1;
    } else if (reps === 1) {
      intervalDays = grade === 5 ? 5 : 3;
    } else {
      const mult = grade === 3 ? Math.max(1.2, ease * 0.8) : ease;
      intervalDays = Math.max(1, Math.round(intervalDays * mult));
    }
    reps += 1;
    ease = Math.max(1.3, ease + (0.1 - (5 - grade) * (0.08 + (5 - grade) * 0.02)));
    // Grade 3 on a new/shaky card gets reviewed sooner (12h), Grade 4/5 full intervalDays
    dueAt = grade === 3 && reps <= 1
      ? nowMs + Math.round(0.5 * DAY_MS)
      : nowMs + intervalDays * DAY_MS;
  } else {
    // Missed or driver was busy on the road -> short intra-session retry in 2.5 minutes!
    reps = 0;
    intervalDays = 0;
    lapses += 1;
    ease = Math.max(1.3, ease - 0.15);
    dueAt = nowMs + 150 * 1000;
  }

  const updated = {
    reps,
    intervalDays,
    ease: Number(ease.toFixed(2)),
    dueAt,
    lapses,
    seen: (prev.seen || 0) + 1,
    lastGrade: grade,
    updatedAt: nowMs
  };

  all[cardId] = updated;
  saveSrsState(all);
  recordStatReview(grade);
  return updated;
}

/**
 * Pick the next best card for hands-free driving:
 * 1. Intra-session retry cards whose 2.5-min cooldown has elapsed (not the exact last card)
 * 2. Due SRS review cards (most overdue first)
 * 3. Unseen new cards (shuffled slightly within level/category so every drive feels fresh)
 * 4. If all filtered cards are already reviewed in the future, pick earliest-due card for extra practice
 */
export function pickNextCard(settings, lastCardId = null, nowMs = Date.now()) {
  const cats = new Set(settings.selectedCats || DEFAULT_SETTINGS.selectedCats);
  const levels = new Set(settings.selectedLevels || DEFAULT_SETTINGS.selectedLevels);

  const pool = getAllPhrases().filter(
    (p) => cats.has(p.cat) && levels.has(p.level || 'B1')
  );
  if (pool.length === 0) return null;

  const srs = loadSrsState();
  const candidates = pool.length > 1 ? pool.filter((p) => p.id !== lastCardId) : pool;

  const dueRetries = [];
  const dueReviews = [];
  const newCards = [];
  const futureCards = [];

  for (const card of candidates) {
    const st = srs[card.id];
    if (!st) {
      newCards.push(card);
    } else if (st.dueAt <= nowMs) {
      if (st.reps === 0 && st.lapses > 0) {
        dueRetries.push({ card, dueAt: st.dueAt });
      } else {
        dueReviews.push({ card, dueAt: st.dueAt });
      }
    } else {
      futureCards.push({ card, dueAt: st.dueAt });
    }
  }

  if (dueRetries.length > 0) {
    dueRetries.sort((a, b) => a.dueAt - b.dueAt);
    return { card: dueRetries[0].card, bucket: 'retry', srsInfo: srs[dueRetries[0].card.id] };
  }

  if (dueReviews.length > 0) {
    dueReviews.sort((a, b) => a.dueAt - b.dueAt);
    return { card: dueReviews[0].card, bucket: 'review', srsInfo: srs[dueReviews[0].card.id] };
  }

  if (newCards.length > 0) {
    // Pick from top slice with slight randomness so categories interleave nicely
    const slice = newCards.slice(0, Math.min(8, newCards.length));
    const picked = slice[Math.floor(Math.random() * slice.length)];
    return { card: picked, bucket: 'new', srsInfo: null };
  }

  futureCards.sort((a, b) => a.dueAt - b.dueAt);
  const fallback = futureCards[0].card;
  return { card: fallback, bucket: 'ahead', srsInfo: srs[fallback.id] };
}

export function getDeckSummary(settings) {
  const cats = new Set(settings.selectedCats || DEFAULT_SETTINGS.selectedCats);
  const levels = new Set(settings.selectedLevels || DEFAULT_SETTINGS.selectedLevels);
  const all = getAllPhrases();
  const filtered = all.filter((p) => cats.has(p.cat) && levels.has(p.level || 'B1'));
  const srs = loadSrsState();
  const now = Date.now();

  let dueCount = 0;
  let newCount = 0;
  let masteredCount = 0;

  for (const p of filtered) {
    const st = srs[p.id];
    if (!st) {
      newCount++;
    } else {
      if (st.dueAt <= now) dueCount++;
      if (st.intervalDays >= 7) masteredCount++;
    }
  }

  return {
    totalFiltered: filtered.length,
    totalAll: all.length,
    dueCount,
    newCount,
    masteredCount,
    stats: loadStats()
  };
}

export function exportProgressJson() {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      srs: loadSrsState(),
      custom: loadCustomPhrases(),
      stats: loadStats(),
      settings: loadSettings()
    },
    null,
    2
  );
}

export function importProgressJson(jsonStr) {
  const data = JSON.parse(jsonStr);
  if (data.srs && typeof data.srs === 'object') saveSrsState(data.srs);
  if (Array.isArray(data.custom)) saveCustomPhrases(data.custom);
  if (data.settings && typeof data.settings === 'object') saveSettings({ ...DEFAULT_SETTINGS, ...data.settings });
  if (data.stats && typeof data.stats === 'object') {
    localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(data.stats));
  }
}
