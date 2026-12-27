// Spoken English normalizer, contraction expander, fuzzy scorer & hands-free voice commands

const CONTRACTIONS = [
  [/\bi'm\b/g, 'i am'],
  [/\bi've\b/g, 'i have'],
  [/\bi'll\b/g, 'i will'],
  [/\bi'd\b/g, 'i would'],
  [/\byou're\b/g, 'you are'],
  [/\byou've\b/g, 'you have'],
  [/\byou'll\b/g, 'you will'],
  [/\byou'd\b/g, 'you would'],
  [/\bwe're\b/g, 'we are'],
  [/\bwe've\b/g, 'we have'],
  [/\bwe'll\b/g, 'we will'],
  [/\bwe'd\b/g, 'we would'],
  [/\bthey're\b/g, 'they are'],
  [/\bthey've\b/g, 'they have'],
  [/\bthey'll\b/g, 'they will'],
  [/\bhe's\b/g, 'he is'],
  [/\bshe's\b/g, 'she is'],
  [/\bit's\b/g, 'it is'],
  [/\bthat's\b/g, 'that is'],
  [/\bthere's\b/g, 'there is'],
  [/\bhere's\b/g, 'here is'],
  [/\bwhat's\b/g, 'what is'],
  [/\bwhere's\b/g, 'where is'],
  [/\bwho's\b/g, 'who is'],
  [/\bhow's\b/g, 'how is'],
  [/\blet's\b/g, 'let us'],
  [/\bcan't\b/g, 'cannot'],
  [/\bcannot\b/g, 'can not'],
  [/\bwon't\b/g, 'will not'],
  [/\bdon't\b/g, 'do not'],
  [/\bdoesn't\b/g, 'does not'],
  [/\bdidn't\b/g, 'did not'],
  [/\bisn't\b/g, 'is not'],
  [/\baren't\b/g, 'are not'],
  [/\bwasn't\b/g, 'was not'],
  [/\bweren't\b/g, 'were not'],
  [/\bhaven't\b/g, 'have not'],
  [/\bhasn't\b/g, 'has not'],
  [/\bhadn't\b/g, 'had not'],
  [/\bwouldn't\b/g, 'would not'],
  [/\bcouldn't\b/g, 'could not'],
  [/\bshouldn't\b/g, 'should not'],
  [/\bgonna\b/g, 'going to'],
  [/\bwanna\b/g, 'want to'],
  [/\bgotta\b/g, 'got to'],
  [/\bkinda\b/g, 'kind of'],
  [/\bokay\b/g, 'ok'],
  [/\bkilometres\b/g, 'kilometers'],
  [/\bcheck-out\b/g, 'checkout'],
  [/\bcheck out\b/g, 'checkout'],
  [/\bnon-conformity\b/g, 'nonconformity'],
  [/\bnon conformity\b/g, 'nonconformity'],
  [/\bdouble check\b/g, 'doublecheck'],
  [/\bdouble-check\b/g, 'doublecheck'],
  [/\be-mail\b/g, 'email']
];

const NUMBER_WORDS = {
  '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four',
  '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine',
  '10': 'ten', '11': 'eleven', '12': 'twelve', '13': 'thirteen',
  '14': 'fourteen', '15': 'fifteen', '16': 'sixteen', '17': 'seventeen',
  '18': 'eighteen', '19': 'nineteen', '20': 'twenty', '30': 'thirty',
  '40': 'forty', '50': 'fifty', '60': 'sixty', '90': 'ninety', '100': 'one hundred'
};

const FILLERS = new Set(['um', 'uh', 'erm', 'ah', 'hmm', 'please']);

export function normalizeEnglish(raw) {
  if (!raw) return '';
  let s = String(raw)
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .trim();

  for (const [pattern, rep] of CONTRACTIONS) {
    s = s.replace(pattern, rep);
  }

  s = s.replace(/\b(\d+)\b/g, (m) => NUMBER_WORDS[m] || m);
  s = s.replace(/[^a-z0-9\s]/g, ' ');

  const tokens = s
    .split(/\s+/)
    .filter((t) => t.length > 0 && !FILLERS.has(t));

  return tokens.join(' ');
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = new Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function wordSimilarity(w1, w2) {
  if (w1 === w2) return 1;
  const maxLen = Math.max(w1.length, w2.length);
  if (maxLen === 0) return 1;
  const dist = levenshtein(w1, w2);
  // Allow slight ASR phonetic typo on 5+ char words
  if (maxLen >= 5 && dist === 1) return 0.92;
  return Math.max(0, 1 - dist / maxLen);
}

function scoreSinglePair(spokenNorm, targetNorm) {
  if (!spokenNorm || !targetNorm) return 0;
  if (spokenNorm === targetNorm) return 100;

  const sWords = spokenNorm.split(' ');
  const tWords = targetNorm.split(' ');

  // 1) Order-sensitive word sequence DP (fuzzy word edit distance)
  const m = sWords.length;
  const n = tWords.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const subCost = 1 - wordSimilarity(sWords[i - 1], tWords[j - 1]);
      dp[i][j] = Math.min(
        dp[i - 1][j] + 0.85, // extra spoken word penalty is mild
        dp[i][j - 1] + 1.0,  // missing target word
        dp[i - 1][j - 1] + subCost
      );
    }
  }
  const seqScore = Math.max(0, 1 - dp[m][n] / Math.max(n, m * 0.9));

  // 2) Content-word coverage (recall of target words)
  let hitSum = 0;
  for (const tw of tWords) {
    let best = 0;
    for (const sw of sWords) {
      const sim = wordSimilarity(sw, tw);
      if (sim > best) best = sim;
      if (best === 1) break;
    }
    hitSum += best >= 0.8 ? best : 0;
  }
  const coverage = hitSum / tWords.length;

  return Math.round((seqScore * 0.65 + coverage * 0.35) * 100);
}

/**
 * Check if any recognized transcript is a short hands-free voice command
 * (e.g. "skip", "next", "repeat", "hint", "pause", "stop").
 */
export function detectVoiceCommand(transcripts) {
  if (!Array.isArray(transcripts) || transcripts.length === 0) return null;
  for (const raw of transcripts) {
    const clean = String(raw || '').toLowerCase().replace(/[^a-ząćęłńóśźż\s]/g, '').trim();
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length === 0 || words.length > 3) continue;

    if (words.some((w) => ['skip', 'next', 'pass', 'dalej', 'pomin', 'pomiń'].includes(w))) {
      return 'skip';
    }
    if (words.some((w) => ['repeat', 'again', 'powtorz', 'powtórz'].includes(w))) {
      return 'repeat';
    }
    if (words.some((w) => ['hint', 'help', 'clue', 'podpowiedz', 'podpowiedź'].includes(w))) {
      return 'hint';
    }
    if (words.some((w) => ['stop', 'pause', 'pauza', 'koniec', 'wait'].includes(w))) {
      return 'pause';
    }
    if (words.some((w) => ['slower', 'slow', 'wolniej'].includes(w))) {
      return 'slower';
    }
    if (words.length <= 2 && words.some((w) => ['test', 'egzamin', 'sprawdzian'].includes(w))) {
      return 'test';
    }
  }
  return null;
}

/**
 * Parse a spoken Polish or English answer when DriveSpeak asks for today's lesson duration
 * (e.g. "10 minut", "piętnaście", "dwadzieścia", "bez limitu", "test").
 */
export function detectSpokenLessonChoice(transcripts) {
  if (!Array.isArray(transcripts) || transcripts.length === 0) return null;
  const wordToMin = [
    [['test', 'sprawdzian', 'egzamin'], 'test'],
    [['bez limitu', 'ciągła', 'ciagla', 'unlimited', 'no limit', 'zero'], 0],
    [['5', 'pięć', 'piec', 'five'], 5],
    [['10', 'dziesięć', 'dziesiec', 'ten'], 10],
    [['15', 'piętnaście', 'pietnascie', 'kwadrans', 'fifteen'], 15],
    [['20', 'dwadzieścia', 'dwadziescia', 'twenty'], 20],
    [['25', 'dwadzieścia pięć', 'dwadziescia piec', 'twenty five'], 25],
    [['30', 'trzydzieści', 'trzydziesci', 'pół godziny', 'pol godziny', 'thirty'], 30],
    [['40', 'czterdzieści', 'czterdziesci', 'forty'], 40],
    [['45', 'czterdzieści pięć', 'forty five'], 45],
    [['tak', 'ok', 'dobrze', 'start', 'jedziemy', 'proponowany', 'yes'], 'accept']
  ];

  for (const raw of transcripts) {
    const clean = String(raw || '').toLowerCase().trim();
    const numMatch = clean.match(/\b(5|10|12|15|20|25|30|35|40|45|60)\b/);
    if (numMatch) return Number(numMatch[1]);

    for (const [patterns, val] of wordToMin) {
      if (patterns.some((p) => clean.includes(p))) {
        return val;
      }
    }
  }
  return null;
}

/**
 * Evaluate Chrome SpeechRecognition alternatives against card's main + accepted English sentences.
 */
export function evaluateSpokenAnswer(transcripts, card) {
  const list = Array.isArray(transcripts) ? transcripts.filter(Boolean) : [transcripts].filter(Boolean);
  if (list.length === 0) {
    return { scorePct: 0, status: 'miss', bestTranscript: '', srsGrade: 1 };
  }

  const targets = [card.en, ...(card.accepted || [])];
  let bestScore = -1;
  let bestTranscript = list[0];

  for (const candidate of list) {
    const cNorm = normalizeEnglish(candidate);
    for (const target of targets) {
      const tNorm = normalizeEnglish(target);
      const s = scoreSinglePair(cNorm, tNorm);
      if (s > bestScore) {
        bestScore = s;
        bestTranscript = candidate;
      }
    }
  }

  let status = 'miss';
  let srsGrade = 1;
  if (bestScore >= 92) {
    status = 'perfect';
    srsGrade = 5;
  } else if (bestScore >= 78) {
    status = 'good';
    srsGrade = 4;
  } else if (bestScore >= 52) {
    status = 'close';
    srsGrade = 3;
  } else {
    status = 'miss';
    srsGrade = 1;
  }

  return {
    scorePct: Math.max(0, bestScore),
    status,
    bestTranscript,
    srsGrade
  };
}

/**
 * Build a spoken hint: first ~35-45% words of the English target sentence.
 */
export function buildSpokenHint(enText) {
  const words = String(enText || '').trim().split(/\s+/);
  const count = Math.max(2, Math.min(4, Math.ceil(words.length * 0.4)));
  return words.slice(0, count).join(' ');
}

/**
 * Detect if microphone accidentally picked up a GPS Navigation turn-by-turn voice prompt
 * (Google Maps / Waze / Yanosik) from car speakers instead of the user's English answer.
 */
export function detectNavigationSpeechBleed(transcripts, card) {
  if (!Array.isArray(transcripts) || transcripts.length === 0) return false;
  const targetLower = `${card?.en || ''} ${(card?.accepted || []).join(' ')}`.toLowerCase();

  const navPatterns = [
    /\bturn (left|right) onto\b/,
    /\bat the roundabout\b/,
    /\btake the (first|second|third|fourth) exit\b/,
    /\bin (one|two|three|four|five|six|eight|\d+) hundred (meters|metres|feet|yards)\b/,
    /\bkeep (left|right) at the fork\b/,
    /\brecalculating route\b/,
    /\bspeed camera ahead\b/,
    /\b(skręć|skrec) w (prawo|lewo)\b/,
    /\bna rondzie\b/,
    /\bzjedź|zjedz\b.*\bzjazdem\b/,
    /\bfotoradar\b/,
    /\bkontrola prędkości\b/,
    /\btrzymaj się (lewego|prawego) pasa\b/
  ];

  for (const raw of transcripts) {
    const clean = String(raw || '').toLowerCase();
    for (const pat of navPatterns) {
      if (pat.test(clean) && !pat.test(targetLower)) {
        return true;
      }
    }
  }
  return false;
}
