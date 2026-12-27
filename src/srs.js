// Spaced Repetition System (SM-2 + intra-session car queue + custom phrases + stats)

import { BUILTIN_PHRASES, CATEGORIES, MAX_PACK_STAGE } from './data/phrases.js';

const STORAGE_SRS_KEY = 'drivespeak_srs_v1';
const STORAGE_CUSTOM_KEY = 'drivespeak_custom_v1';
const STORAGE_STATS_KEY = 'drivespeak_stats_v1';
const STORAGE_SETTINGS_KEY = 'drivespeak_settings_v1';
const STORAGE_TESTS_KEY = 'drivespeak_tests_v1';

const DAY_MS = 24 * 60 * 60 * 1000;
const LEVEL_ORDER = ['A2', 'B1', 'B2', 'C1'];

export const DEFAULT_UNLOCKED_PACKS = {
  travel: 1,
  everyday: 1,
  business: 1,
  audits: 1,
  fluency: 1
};

export const DEFAULT_SETTINGS = {
  mode: 'active',              // 'active' (PL->Mic->EN), 'shadowing' (PL->EN->Mic), 'passive' (PL->pause->ENx2)
  enLang: 'en-US',             // 'en-US' or 'en-GB'
  speechRateEn: 0.95,          // slightly clearer for car acoustics
  speechRatePl: 1.05,
  btDelayMs: 500,              // Bluetooth A2DP -> HFP switch buffer before opening mic
  preMicThinkSec: 1.2,         // Calm thinking pause after PL sentence before opening mic
  listenWindowSec: 14,         // Generous seconds waiting for driver to START speaking
  postSpeechSilenceSec: 3.5,   // Seconds of silence after last word to be sure driver FINISHED speaking
  passiveThinkSec: 4,          // Thinking pause in passive radio mode
  autoPauseForNav: true,       // Auto-pause on GPS navigation audio & repeat interrupted sentence on resume
  selectedCats: ['travel', 'everyday', 'business', 'audits', 'fluency', 'custom'],
  selectedLevels: ['A2', 'B1', 'B2', 'C1'],
  unlockedPacks: { ...DEFAULT_UNLOCKED_PACKS },
  autoUnlockPacks: true,       // Automatically add next pack of ~18 expressions after learning ~65% of active pack
  concisePrompts: true,
  lessonDurationMin: 15,       // Default single lesson length in minutes (0 = unlimited)
  askLessonDuration: true,     // Propose & ask for lesson duration before starting a drive
  testEveryLessons: 3,         // Propose a periodic progress test every N lessons (0 = manual only)
  testQuestionCount: 8,        // Number of phrases in a periodic progress test
  autoAdaptExercises: true,    // Automatically adapt difficulty, weak categories, tempo & support after tests
  speechTimingV2: true
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, unlockedPacks: { ...DEFAULT_UNLOCKED_PACKS } };
    const parsed = JSON.parse(raw);
    const merged = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      unlockedPacks: { ...DEFAULT_UNLOCKED_PACKS, ...(parsed.unlockedPacks || {}) }
    };
    // Migrate earlier v1 short 8s timeout to generous v2 14s start + 3.5s end-of-utterance timing
    if (!parsed.speechTimingV2) {
      if (!parsed.listenWindowSec || parsed.listenWindowSec <= 9) {
        merged.listenWindowSec = 14;
      }
      merged.postSpeechSilenceSec = 3.5;
      merged.preMicThinkSec = 1.2;
      merged.speechTimingV2 = true;
      saveSettings(merged);
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS, unlockedPacks: { ...DEFAULT_UNLOCKED_PACKS } };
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

export function getUnlockedStage(settings, catId) {
  if (catId === 'custom') return MAX_PACK_STAGE;
  return Math.min(MAX_PACK_STAGE, Math.max(1, Number(settings?.unlockedPacks?.[catId] || 1)));
}

export function isCardUnlocked(card, settings) {
  if (card.cat === 'custom') return true;
  const stage = getUnlockedStage(settings, card.cat);
  return (card.pack || 1) <= stage;
}

export function getUnlockedPhrases(settings) {
  return getAllPhrases().filter((p) => isCardUnlocked(p, settings));
}

/**
 * Return per-category breakdown of active/unlocked expressions vs total expressions in library,
 * learned count, and whether another expansion pack can be unlocked.
 */
export function getCategoryPackStats(settings) {
  const all = getAllPhrases();
  const srs = loadSrsState();
  const result = {};

  for (const cat of CATEGORIES) {
    const catAll = all.filter((p) => p.cat === cat.id);
    const stage = getUnlockedStage(settings, cat.id);
    const catUnlocked = catAll.filter((p) => isCardUnlocked(p, settings));
    const learnedCount = catUnlocked.filter((p) => (srs[p.id]?.reps || 0) >= 1).length;
    const nextStageCards = catAll.filter((p) => (p.pack || 1) === stage + 1);

    result[cat.id] = {
      catId: cat.id,
      stage,
      maxStage: cat.id === 'custom' ? 1 : MAX_PACK_STAGE,
      unlockedCount: catUnlocked.length,
      totalCount: catAll.length,
      learnedCount,
      masteryPct: catUnlocked.length > 0 ? Math.round((learnedCount / catUnlocked.length) * 100) : 0,
      hasNextPack: cat.id !== 'custom' && stage < MAX_PACK_STAGE && nextStageCards.length > 0,
      nextPackSize: nextStageCards.length
    };
  }
  return result;
}

/**
 * Manually unlock the next pack (+18 expressions) for a specific category.
 */
export function unlockNextCategoryPack(settings, catId) {
  const current = getUnlockedStage(settings, catId);
  if (catId === 'custom' || current >= MAX_PACK_STAGE) return null;
  const nextStage = current + 1;
  const addedCount = BUILTIN_PHRASES.filter((p) => p.cat === catId && (p.pack || 1) === nextStage).length;
  const nextUnlocked = { ...(settings.unlockedPacks || DEFAULT_UNLOCKED_PACKS), [catId]: nextStage };
  const nextSettings = { ...settings, unlockedPacks: nextUnlocked };
  saveSettings(nextSettings);
  const catMeta = CATEGORIES.find((c) => c.id === catId);
  return {
    nextSettings,
    catId,
    catName: catMeta ? catMeta.name : catId,
    newStage: nextStage,
    addedCount
  };
}

/**
 * Automatically check if any active category reached >= 65% learned phrases in its current unlocked stage
 * (or scored >= 78% in a Progress Test) and automatically add the next pack of expressions!
 */
export function checkAndAutoUnlockPacks(settings, { highScoreCatIds = [] } = {}) {
  if (settings?.autoUnlockPacks === false) return { unlocked: [], nextSettings: settings };

  const packStats = getCategoryPackStats(settings);
  const highSet = new Set(highScoreCatIds);
  let workingSettings = {
    ...settings,
    unlockedPacks: { ...DEFAULT_UNLOCKED_PACKS, ...(settings.unlockedPacks || {}) }
  };
  const unlocked = [];

  for (const cat of CATEGORIES) {
    if (cat.id === 'custom') continue;
    const st = packStats[cat.id];
    if (!st || !st.hasNextPack) continue;

    if (st.masteryPct >= 65 || (highSet.has(cat.id) && st.masteryPct >= 30)) {
      const res = unlockNextCategoryPack(workingSettings, cat.id);
      if (res) {
        workingSettings = res.nextSettings;
        unlocked.push(res);
      }
    }
  }

  return { unlocked, nextSettings: workingSettings };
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
    const base = {
      totalReviews: 0,
      totalCorrect: 0,
      streakDays: 0,
      lastDay: null,
      todayCount: 0,
      completedLessons: 0,
      totalMinutesDriven: 0
    };
    if (!raw) return base;
    const parsed = { ...base, ...JSON.parse(raw) };
    if (parsed.lastDay !== todayKey()) {
      parsed.todayCount = 0;
    }
    return parsed;
  } catch {
    return {
      totalReviews: 0,
      totalCorrect: 0,
      streakDays: 0,
      lastDay: null,
      todayCount: 0,
      completedLessons: 0,
      totalMinutesDriven: 0
    };
  }
}

export function loadTestState() {
  try {
    const raw = localStorage.getItem(STORAGE_TESTS_KEY);
    const base = {
      lessonsSinceLastTest: 0,
      reviewsSinceLastTest: 0,
      adaptiveProfile: null,
      history: []
    };
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return {
      ...base,
      ...parsed,
      history: Array.isArray(parsed?.history) ? parsed.history : []
    };
  } catch {
    return {
      lessonsSinceLastTest: 0,
      reviewsSinceLastTest: 0,
      adaptiveProfile: null,
      history: []
    };
  }
}

export function saveTestState(testState) {
  try {
    localStorage.setItem(STORAGE_TESTS_KEY, JSON.stringify(testState));
  } catch {}
}

function recordStatReview(grade, { countTowardsTestTrigger = true } = {}) {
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

  if (countTowardsTestTrigger) {
    const tState = loadTestState();
    tState.reviewsSinceLastTest = (tState.reviewsSinceLastTest || 0) + 1;
    saveTestState(tState);
  }
  return stats;
}

export function recordCompletedLesson({ durationMin = 0, practicedCount = 0 } = {}) {
  const stats = loadStats();
  stats.completedLessons = (stats.completedLessons || 0) + 1;
  stats.totalMinutesDriven = Math.round((stats.totalMinutesDriven || 0) + Math.max(1, durationMin));
  try {
    localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
  } catch {}

  if (practicedCount >= 3) {
    const tState = loadTestState();
    tState.lessonsSinceLastTest = (tState.lessonsSinceLastTest || 0) + 1;
    saveTestState(tState);
  }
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
export function reviewCardSrs(cardId, grade, nowMs = Date.now(), { isTest = false } = {}) {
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
    // Missed or driver was busy on the road -> short intra-session retry (or immediate post-test priority!)
    reps = 0;
    intervalDays = 0;
    lapses += 1;
    ease = Math.max(1.3, ease - 0.15);
    dueAt = isTest ? nowMs + 30 * 1000 : nowMs + 150 * 1000;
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
  recordStatReview(grade, { countTowardsTestTrigger: !isTest });
  return updated;
}

/**
 * Compute adaptive selection weight for a phrase based on latest Progress Test profile.
 */
function computeAdaptiveWeight(card, profile, settings) {
  if (!profile || !settings.autoAdaptExercises) return 1.0;
  let weight = 1.0;
  if (Array.isArray(profile.weakCats) && profile.weakCats.includes(card.cat)) {
    weight *= 2.6;
  }
  if (Array.isArray(profile.focusLevels) && profile.focusLevels.includes(card.level)) {
    weight *= 2.1;
  }
  return weight;
}

function pickWeightedRandom(items, weightFn) {
  if (items.length === 1) return items[0];
  const weights = items.map(weightFn);
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (total <= 0) return items[Math.floor(Math.random() * items.length)];
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Pick the next best card for hands-free driving (incorporating Test Adaptive Profile!):
 * 1. Intra-session retry cards whose cooldown has elapsed (not the exact last card)
 * 2. Due SRS review cards (prioritizing weak categories from test + most overdue)
 * 3. Unseen new cards (weighted toward focus levels and weak categories from the latest test)
 * 4. If all filtered cards are already reviewed in the future, pick earliest-due / weak-cat card for extra practice
 */
export function pickNextCard(settings, lastCardId = null, nowMs = Date.now()) {
  const cats = new Set(settings.selectedCats || DEFAULT_SETTINGS.selectedCats);
  const levels = new Set(settings.selectedLevels || DEFAULT_SETTINGS.selectedLevels);

  const pool = getUnlockedPhrases(settings).filter(
    (p) => cats.has(p.cat) && levels.has(p.level || 'B1')
  );
  if (pool.length === 0) return null;

  const srs = loadSrsState();
  const profile = loadTestState().adaptiveProfile;
  const candidates = pool.length > 1 ? pool.filter((p) => p.id !== lastCardId) : pool;

  const dueRetries = [];
  const dueReviews = [];
  const newCards = [];
  const futureCards = [];

  for (const card of candidates) {
    const st = srs[card.id];
    const adaptW = computeAdaptiveWeight(card, profile, settings);
    if (!st) {
      newCards.push({ card, adaptW });
    } else if (st.dueAt <= nowMs) {
      if (st.reps === 0 && st.lapses > 0) {
        dueRetries.push({ card, dueAt: st.dueAt, adaptW });
      } else {
        dueReviews.push({ card, dueAt: st.dueAt, adaptW });
      }
    } else {
      futureCards.push({ card, dueAt: st.dueAt, adaptW });
    }
  }

  if (dueRetries.length > 0) {
    dueRetries.sort((a, b) => a.dueAt - b.dueAt);
    return { card: dueRetries[0].card, bucket: 'retry', srsInfo: srs[dueRetries[0].card.id] };
  }

  if (dueReviews.length > 0) {
    // Prioritize weak-category overdue cards first, then oldest dueAt
    dueReviews.sort((a, b) => {
      if (b.adaptW !== a.adaptW) return b.adaptW - a.adaptW;
      return a.dueAt - b.dueAt;
    });
    return { card: dueReviews[0].card, bucket: 'review', srsInfo: srs[dueReviews[0].card.id] };
  }

  if (newCards.length > 0) {
    // Sort by adaptive weight first, then take top slice and sample weighted so lessons feel varied yet targeted
    newCards.sort((a, b) => b.adaptW - a.adaptW);
    const slice = newCards.slice(0, Math.min(12, newCards.length));
    const picked = pickWeightedRandom(slice, (item) => item.adaptW).card;
    return { card: picked, bucket: 'new', srsInfo: null };
  }

  futureCards.sort((a, b) => {
    if (b.adaptW !== a.adaptW) return b.adaptW - a.adaptW;
    return a.dueAt - b.dueAt;
  });
  const fallback = futureCards[0].card;
  return { card: fallback, bucket: 'ahead', srsInfo: srs[fallback.id] };
}

// ======================== LESSON DURATION PROPOSAL & PERIODIC TEST MODULE ========================

/**
 * Propose an optimal single-lesson duration based on due SRS backlog, today's activity & latest test result.
 */
export function proposeLessonDuration(settings) {
  const summary = getDeckSummary(settings);
  const tState = loadTestState();
  const profile = tState.adaptiveProfile;

  let recommendedMin = 15;
  let reason = '';

  if (summary.dueCount >= 18) {
    recommendedMin = 25;
    reason = `Masz ${summary.dueCount} zdań do powtórki SRS — 25 min pozwoli spokojnie zamknąć zaległości i utrwalić trudniejsze zwroty.`;
  } else if (summary.dueCount >= 8) {
    recommendedMin = 15;
    reason = `Masz ${summary.dueCount} powtórek na dziś — 15 min to idealna porcja na powtórki oraz 5–7 nowych zdań w trasie.`;
  } else if (summary.stats.todayCount >= 16) {
    recommendedMin = 10;
    reason = `Dziś przećwiczyłeś już ${summary.stats.todayCount} zdań! Proponuję krótką 10-minutową dogrywkę bez przemęczania koncentracji.`;
  } else if (profile && profile.tier === 'support') {
    recommendedMin = 10;
    reason = `Po ostatnim teście (${profile.overallPct}%) krótsze, skupione lekcje po 10–12 min najlepiej utrwalą bazę bez przeciążenia.`;
  } else if (profile && profile.tier === 'challenge') {
    recommendedMin = 20;
    reason = `Świetna forma w testach (${profile.overallPct}% • ${profile.estimatedLevel}) — proponuję 20 min intensywnego treningu płynności.`;
  } else {
    recommendedMin = settings.lessonDurationMin > 0 ? settings.lessonDurationMin : 15;
    reason = `Optymalna lekcja w aucie: ${recommendedMin} min (~${Math.round(recommendedMin * 1.2)} zdań) — wysoka koncentracja i pełna pętla powtórek.`;
  }

  const estPhrases = recommendedMin === 0 ? null : Math.max(5, Math.round(recommendedMin * 1.2));

  return {
    recommendedMin,
    estPhrases,
    reason,
    presets: [
      { min: 10, label: '10 min', desc: 'Krótki dojazd (~12 zdań)' },
      { min: 15, label: '15 min', desc: 'Standard w trasie (~18 zdań)' },
      { min: 20, label: '20 min', desc: 'Pełny trening (~24 zdania)' },
      { min: 30, label: '30 min', desc: 'Dłuższa trasa (~36 zdań)' },
      { min: 0, label: 'Bez limitu', desc: 'Ciągła jazda do zatrzymania' }
    ]
  };
}

/**
 * Determine whether it's time to propose a periodic Progress Test.
 */
export function getTestDueStatus(settings) {
  const tState = loadTestState();
  const everyLessons = Number(settings.testEveryLessons ?? 3);
  const stats = loadStats();

  if (everyLessons <= 0) {
    return {
      due: false,
      lessonsSince: tState.lessonsSinceLastTest,
      reviewsSince: tState.reviewsSinceLastTest,
      lastTest: tState.history[0] || null,
      reason: 'Testy okresowe wyłączone (dostępne ręcznie).'
    };
  }

  const hasNeverTested = tState.history.length === 0;
  if (hasNeverTested && (stats.totalReviews >= 12 || stats.completedLessons >= 2)) {
    return {
      due: true,
      isFirstTest: true,
      lessonsSince: tState.lessonsSinceLastTest,
      reviewsSince: tState.reviewsSinceLastTest,
      lastTest: null,
      reason: 'Czas na Twój pierwszy Test Postępów (~3 min), aby ocenić poziom i dopasować ćwiczenia!'
    };
  }

  const reviewThreshold = everyLessons * 10;
  if (tState.lessonsSinceLastTest >= everyLessons || tState.reviewsSinceLastTest >= reviewThreshold) {
    return {
      due: true,
      isFirstTest: false,
      lessonsSince: tState.lessonsSinceLastTest,
      reviewsSince: tState.reviewsSinceLastTest,
      lastTest: tState.history[0] || null,
      reason: `Minęły ${Math.max(tState.lessonsSinceLastTest, Math.floor(tState.reviewsSinceLastTest / 10))} lekcje od ostatniego sprawdzenia (${tState.reviewsSinceLastTest} ćwiczeń) — sprawdźmy postępy!`
    };
  }

  const lessonsLeft = Math.max(1, everyLessons - tState.lessonsSinceLastTest);
  return {
    due: false,
    isFirstTest: hasNeverTested,
    lessonsSince: tState.lessonsSinceLastTest,
    reviewsSince: tState.reviewsSinceLastTest,
    lessonsLeft,
    lastTest: tState.history[0] || null,
    reason: hasNeverTested
      ? `Pierwszy automatyczny test za ok. ${lessonsLeft} ${lessonsLeft === 1 ? 'lekcję' : 'lekcje'} (lub uruchom teraz).`
      : `Kolejny test kontrolny za ${lessonsLeft} ${lessonsLeft === 1 ? 'lekcję' : 'lekcje'}.`
  };
}

/**
 * Build a balanced periodic Progress Test deck (mix of SRS retention items + unseen diagnostic items across levels).
 */
export function buildProgressTestDeck(settings, desiredCount = settings.testQuestionCount || 8) {
  const cats = new Set(settings.selectedCats || DEFAULT_SETTINGS.selectedCats);
  const unlockedPool = getUnlockedPhrases(settings).filter((p) => cats.has(p.cat));
  const pool = unlockedPool.length >= 4 ? unlockedPool : getUnlockedPhrases(settings);
  const count = Math.min(Math.max(4, desiredCount), pool.length);

  const srs = loadSrsState();
  const seenCards = [];
  const unseenByLevel = { A2: [], B1: [], B2: [], C1: [] };

  for (const card of pool) {
    if (srs[card.id]) {
      seenCards.push(card);
    } else {
      const lvl = LEVEL_ORDER.includes(card.level) ? card.level : 'B1';
      unseenByLevel[lvl].push(card);
    }
  }

  const shuffle = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const picked = [];
  const pickedIds = new Set();

  const tryAdd = (card, sourceTag) => {
    if (!card || pickedIds.has(card.id) || picked.length >= count) return false;
    pickedIds.add(card.id);
    picked.push({ ...card, testSource: sourceTag });
    return true;
  };

  // 1) Retention check: up to ~50% from previously practiced SRS cards
  const retentionQuota = Math.min(Math.floor(count * 0.5), seenCards.length);
  for (const c of shuffle(seenCards).slice(0, retentionQuota)) {
    tryAdd(c, 'retention');
  }

  // 2) Diagnostic progression across levels A2 -> B1 -> B2 -> C1
  for (const lvl of LEVEL_ORDER) {
    const candidates = shuffle(unseenByLevel[lvl]);
    if (candidates.length > 0) {
      tryAdd(candidates[0], 'diagnostic');
    }
  }

  // 3) Fill remaining slots trying to diversify categories & levels
  const remainingPool = shuffle(pool.filter((p) => !pickedIds.has(p.id)));
  for (const c of remainingPool) {
    if (picked.length >= count) break;
    const catCount = picked.filter((x) => x.cat === c.cat).length;
    if (catCount <= Math.ceil(count / Math.max(1, cats.size))) {
      tryAdd(c, srs[c.id] ? 'retention' : 'diagnostic');
    }
  }
  for (const c of remainingPool) {
    if (picked.length >= count) break;
    tryAdd(c, srs[c.id] ? 'retention' : 'diagnostic');
  }

  // Sort smoothly from A2 -> C1 so the test warms up naturally while driving
  picked.sort((a, b) => LEVEL_ORDER.indexOf(a.level || 'B1') - LEVEL_ORDER.indexOf(b.level || 'B1'));
  return picked;
}

/**
 * Finalize a completed Progress Test, record history, compare with previous test,
 * and build + apply concrete exercise adaptations when settings.autoAdaptExercises is enabled.
 */
export function finalizeProgressTest(itemResults, currentSettings) {
  if (!Array.isArray(itemResults) || itemResults.length === 0) return null;

  const tState = loadTestState();
  const prevTest = tState.history[0] || null;

  const totalScore = itemResults.reduce((sum, r) => sum + (r.scorePct || 0), 0);
  const overallPct = Math.round(totalScore / itemResults.length);
  const passedCount = itemResults.filter((r) => (r.scorePct || 0) >= 75).length;

  const byLevel = {};
  for (const lvl of LEVEL_ORDER) {
    const sub = itemResults.filter((r) => (r.card.level || 'B1') === lvl);
    if (sub.length > 0) {
      byLevel[lvl] = {
        count: sub.length,
        avgPct: Math.round(sub.reduce((s, r) => s + r.scorePct, 0) / sub.length)
      };
    }
  }

  const byCat = {};
  for (const r of itemResults) {
    const cid = r.card.cat;
    if (!byCat[cid]) byCat[cid] = { sum: 0, count: 0 };
    byCat[cid].sum += r.scorePct;
    byCat[cid].count += 1;
  }
  const catScores = Object.entries(byCat).map(([catId, v]) => ({
    catId,
    count: v.count,
    avgPct: Math.round(v.sum / v.count)
  }));
  catScores.sort((a, b) => a.avgPct - b.avgPct);

  // Estimate active spoken CEFR level
  let estimatedLevel = 'A2';
  if ((byLevel.C1?.avgPct ?? 0) >= 78 && overallPct >= 80) {
    estimatedLevel = 'C1';
  } else if ((byLevel.B2?.avgPct ?? 0) >= 74 || overallPct >= 75) {
    estimatedLevel = 'B2';
  } else if ((byLevel.B1?.avgPct ?? 0) >= 65 || overallPct >= 54) {
    estimatedLevel = 'B1';
  }

  const deltaPct = prevTest ? overallPct - prevTest.overallPct : null;

  // Identify weak & strong categories
  const weakCats = catScores
    .filter((c) => c.avgPct < 76)
    .slice(0, 2)
    .map((c) => c.catId);
  if (weakCats.length === 0 && catScores.length > 1) {
    weakCats.push(catScores[0].catId);
  }
  const strongCats = catScores
    .filter((c) => c.avgPct >= 84)
    .map((c) => c.catId);

  // Determine adaptation tier & exercise tuning
  let tier = 'balanced';
  let focusLevels = ['B1', 'B2'];
  let recommendedRateEn = 0.95;
  let recommendedListenSec = 8;
  let warmupShadowingCount = 0;
  let autoHintOnRetry = false;
  const adaptations = [];

  if (overallPct < 58) {
    tier = 'support';
    focusLevels = ['A2', 'B1'];
    recommendedRateEn = 0.88;
    recommendedListenSec = 10;
    warmupShadowingCount = 3;
    autoHintOnRetry = true;
    adaptations.push('Włączono rozgrzewkę Shadowing (pierwsze 3 nowe zdania z wzorcem lektora)');
    adaptations.push('Skupiono poziom ćwiczeń na fundamentach A2–B1 + automatyczna podpowiedź przy powtórkach');
    adaptations.push('Zwolniono tempo wzorca EN do 88% i wydłużono czas na odpowiedź do 10 s');
  } else if (overallPct < 83) {
    tier = 'balanced';
    focusLevels = estimatedLevel === 'A2' ? ['A2', 'B1'] : ['B1', 'B2'];
    recommendedRateEn = 0.95;
    recommendedListenSec = 14;
    warmupShadowingCount = 0;
    autoHintOnRetry = true;
    adaptations.push(`Dopasowano poziom główny ćwiczeń do ${focusLevels.join('–')} (Twój poziom mówiony: ${estimatedLevel})`);
    adaptations.push('Włączono krótką podpowiedź pierwszych słów przy zdaniach sprawiających trudność');
  } else {
    tier = 'challenge';
    focusLevels = ['B2', 'C1'];
    recommendedRateEn = 1.02;
    recommendedListenSec = 13;
    warmupShadowingCount = 0;
    autoHintOnRetry = false;
    adaptations.push('Awans trudności! Zwiększono udział zaawansowanych zwrotów B2–C1');
    adaptations.push('Przyspieszono lektora EN do naturalnego tempa (102%)');
  }

  if (weakCats.length > 0) {
    const weakNames = weakCats
      .map((id) => CATEGORIES.find((c) => c.id === id)?.name || id)
      .join(', ');
    adaptations.push(`Zwiększono priorytet słabszych kategorii (2.6× częściej): ${weakNames}`);
  }

  const missedCount = itemResults.filter((r) => r.scorePct < 75).length;
  if (missedCount > 0) {
    adaptations.push(`Dodano ${missedCount} ${missedCount === 1 ? 'błędne zdanie' : 'trudniejsze zdania'} z testu na początek najbliższej lekcji`);
  }

  const adaptiveProfile = {
    updatedAt: Date.now(),
    overallPct,
    estimatedLevel,
    tier,
    focusLevels,
    weakCats,
    strongCats,
    warmupShadowingCount,
    autoHintOnRetry,
    recommendedRateEn,
    recommendedListenSec,
    adaptations
  };

  // Apply settings updates if autoAdaptExercises is active (+ auto-unlock next packs for strong categories!)
  const autoPackRes = checkAndAutoUnlockPacks(currentSettings, { highScoreCatIds: strongCats });
  if (autoPackRes.unlocked.length > 0) {
    for (const u of autoPackRes.unlocked) {
      adaptations.push(`Odblokowano automatycznie Paczkę ${u.newStage}/${MAX_PACK_STAGE} (+${u.addedCount} nowych zdań) w kategorii: ${u.catName}`);
    }
  }

  let updatedSettingsPatch = null;
  if (currentSettings?.autoAdaptExercises !== false) {
    const nextLevels = new Set(currentSettings.selectedLevels || DEFAULT_SETTINGS.selectedLevels);
    for (const fl of focusLevels) nextLevels.add(fl);
    // In support tier, temporarily disable C1 if user had all 4 enabled so they aren't hit with C1 idioms right away
    if (tier === 'support' && nextLevels.size > 2) {
      nextLevels.delete('C1');
    }
    updatedSettingsPatch = {
      selectedLevels: [...nextLevels],
      speechRateEn: recommendedRateEn,
      unlockedPacks: autoPackRes.nextSettings.unlockedPacks,
      mode: currentSettings.mode === 'passive' ? 'passive' : 'active'
    };
  } else if (autoPackRes.unlocked.length > 0) {
    updatedSettingsPatch = {
      unlockedPacks: autoPackRes.nextSettings.unlockedPacks
    };
  }

  const record = {
    id: `tst-${Date.now().toString(36)}`,
    dateIso: new Date().toISOString(),
    questionCount: itemResults.length,
    passedCount,
    overallPct,
    deltaPct,
    estimatedLevel,
    tier,
    byLevel,
    catScores,
    weakCats,
    adaptations,
    items: itemResults.map((r) => ({
      id: r.card.id,
      cat: r.card.cat,
      level: r.card.level,
      pl: r.card.pl,
      en: r.card.en,
      spoken: r.transcript || '',
      scorePct: r.scorePct
    }))
  };

  tState.lessonsSinceLastTest = 0;
  tState.reviewsSinceLastTest = 0;
  tState.adaptiveProfile = adaptiveProfile;
  tState.history = [record, ...tState.history].slice(0, 25);
  saveTestState(tState);

  return {
    record,
    adaptiveProfile,
    updatedSettingsPatch
  };
}

export function getDeckSummary(settings) {
  const cats = new Set(settings.selectedCats || DEFAULT_SETTINGS.selectedCats);
  const levels = new Set(settings.selectedLevels || DEFAULT_SETTINGS.selectedLevels);
  const allLibrary = getAllPhrases();
  const unlockedAll = getUnlockedPhrases(settings);
  const filtered = unlockedAll.filter((p) => cats.has(p.cat) && levels.has(p.level || 'B1'));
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
    totalUnlocked: unlockedAll.length,
    totalAll: allLibrary.length,
    dueCount,
    newCount,
    masteredCount,
    packStats: getCategoryPackStats(settings),
    stats: loadStats(),
    testState: loadTestState(),
    testDue: getTestDueStatus(settings)
  };
}

export function exportProgressJson() {
  return JSON.stringify(
    {
      version: 2,
      exportedAt: new Date().toISOString(),
      srs: loadSrsState(),
      custom: loadCustomPhrases(),
      stats: loadStats(),
      settings: loadSettings(),
      tests: loadTestState()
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
  if (data.tests && typeof data.tests === 'object') {
    saveTestState(data.tests);
  }
}
