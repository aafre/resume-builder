/**
 * Client-side keyword matching engine for ATS Resume Keyword Scanner
 * Extracts keywords from a job description and matches them against resume text.
 */

import {
  type KeywordCategory,
  KNOWN_SKILLS,
  KNOWN_PHRASES,
  isKnownSkill,
  getSkillCategory,
  registerSkipTerms,
  stem,
  stemPhrase,
  rawStem,
  normalizeSynonym,
  applyMultiWordSynonyms,
  applyAllSynonyms,
} from './keywordData';

// Register known skills with the stemmer so they're never mangled
registerSkipTerms(KNOWN_SKILLS);

/** A single matched or missing keyword with metadata */
export interface KeywordResult {
  keyword: string;
  found: boolean;
  /** Number of times the keyword appears in the resume */
  count: number;
  /** Suggested section to place the keyword */
  suggestedPlacement?: string;
  /** Category of the keyword (hard-skill, tool, certification, etc.) */
  category?: KeywordCategory;
}

/** Full scan result */
export interface ScanResult {
  matchPercentage: number;
  totalKeywords: number;
  matchedCount: number;
  missingCount: number;
  matched: KeywordResult[];
  missing: KeywordResult[];
}

// Common English stop words to filter out
// Exported so other matchers (e.g. the semantic worker) can reuse the same
// vetted list instead of maintaining a second, smaller copy.
export const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for',
  'of', 'with', 'by', 'from', 'is', 'are', 'was', 'were', 'be', 'been',
  'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would',
  'could', 'should', 'may', 'might', 'shall', 'can', 'need', 'must',
  'that', 'which', 'who', 'whom', 'this', 'these', 'those', 'it', 'its',
  'we', 'our', 'you', 'your', 'they', 'their', 'he', 'she', 'him', 'her',
  'not', 'no', 'nor', 'as', 'if', 'then', 'than', 'too', 'very', 'just',
  'about', 'above', 'after', 'again', 'all', 'also', 'am', 'any', 'because',
  'before', 'between', 'both', 'each', 'few', 'more', 'most', 'other',
  'over', 'same', 'so', 'some', 'such', 'through', 'under', 'until',
  'up', 'what', 'when', 'where', 'while', 'how', 'out', 'into', 'during',
  'here', 'there', 'only', 'own', 'my', 'me', 'i', 'us',
]);

// Generic job posting filler words
// (4c) Removed 'development', 'tools', 'support' — meaningful when repeated in requirements
export const JOB_FILLER = new Set([
  'experience', 'required', 'preferred', 'ability', 'skills', 'including',
  'work', 'working', 'position', 'role', 'company', 'team', 'opportunity',
  'responsibilities', 'requirements', 'qualifications', 'candidate',
  'apply', 'job', 'description', 'employment', 'equal', 'employer',
  'benefits', 'salary', 'competitive', 'full-time', 'part-time',
  'minimum', 'years', 'degree', 'bachelor', 'master', 'education',
  // Expanded: recruiter language
  'looking', 'seeking', 'ideal', 'someone', 'strong', 'excellent',
  'good', 'great', 'solid', 'knowledge', 'understanding', 'familiarity',
  'needs', 'plus', 'bonus', 'leading', 'firm', 'services',
  'include', 'includes', 'environment', 'culture', 'dynamic', 'fast-paced',
  'collaborate', 'collaboration', 'demonstrate', 'demonstrated', 'proven',
  'track', 'record', 'ensure', 'ensuring', 'responsible', 'well', 'based',
  'proficiency', 'proficient', 'relevant', 'related', 'across', 'within',
  // Benefits / admin noise
  'health', 'insurance', '401k', 'matching', 'dental', 'vision',
  'paid', 'time', 'off', 'pto', 'remote', 'hybrid', 'office', 'location',
  // Generic verbs and vague terms that inflate noise
  'particularly', 'concepts', 'implement',
  'implementing', 'utilizing', 'various', 'multiple', 'develop',
  'developing', 'like', 'manage', 'managing', 'supporting',
  'needed', 'maintain', 'current',
  // UK/international JD filler and benefits noise
  'essential', 'desirable', 'criteria', 'please', 'able', 'demonstrable',
  'help', 'important', 'additional', 'interviews', 'highly', 'things',
  'hold', 'level', 'appropriate', 'suitable', 'key', 'right',
  'offer', 'providing', 'provided', 'effectively', 'expect', 'expected',
  'delivery', 'delivering', 'day', 'days', 'annual', 'per', 'new',
  'range', 'take', 'part', 'high', 'making', 'way',
  // Generic adjectives, verbs, and recruiter language (round 2)
  'experienced', 'successful', 'educated', 'qualified', 'qualification',
  'preferably', 'previous', 'interested', 'agreed', 'varied',
  'practice', 'respect', 'finding', 'review', 'meet',
  'deadline', 'deadlines', 'workload', 'sector', 'public',
  'prioritise', 'prioritize', 'liaising', 'liaise',
  'ongoing', 'forthcoming', 'particular', 'using', 'used',
  'hands-on', 'similar',
]);

// Connector words — bigrams containing these are almost always noise
const CONNECTORS = new Set([
  'with', 'and', 'for', 'in', 'to', 'or', 'the', 'a', 'an',
  'at', 'on', 'by', 'from', 'of', 'as', 'is', 'are',
]);

// Known tech terms with special characters that normal tokenization destroys
const TECH_TERMS_PATTERN = /(?<=^|\W)(c\+\+|c#|\.net|node\.js|next\.js|vue\.js|react\.js|asp\.net|vb\.net|f#)(?=\W|$)/gi;

// Section headers that signal the start of requirements (signal) vs company blurb (noise)
const REQUIREMENTS_HEADER = /\b(requirements|qualifications|what you.ll need|what we.re looking for|must.have|key skills|responsibilities|your background)\b/i;

// Section headers that signal END of requirements — benefits, perks, company info
const NON_REQUIREMENTS_HEADER = /\b(benefits|what we offer|perks|about us|about the company|salary|compensation|our offer|why join|equal opportunity|how to apply|application process|diversity|the role offers)\b/i;

// Placement suggestions based on keyword type
const PLACEMENT_RULES: Array<{ pattern: RegExp; placement: string }> = [
  { pattern: /\b(python|java|javascript|typescript|c\+\+|ruby|go|rust|php|swift|kotlin|scala|r|matlab|sql|html|css|sass|less)\b/i, placement: 'Skills section — Technical Skills' },
  { pattern: /\b(react|angular|vue|node|express|django|flask|spring|rails|next\.?js|nuxt|svelte|laravel|asp\.net)\b/i, placement: 'Skills section — Frameworks' },
  { pattern: /\b(aws|azure|gcp|docker|kubernetes|terraform|jenkins|ci\/cd|git|linux|nginx|apache)\b/i, placement: 'Skills section — Tools & Infrastructure' },
  { pattern: /\b(excel|powerpoint|word|salesforce|hubspot|jira|confluence|slack|figma|sketch|photoshop|tableau|power\s?bi)\b/i, placement: 'Skills section — Software' },
  { pattern: /(certified|certification|license|cpa|pmp|scrum|cissp|aws\s+certified)/i, placement: 'Certifications section' },
  { pattern: /(managed|led|directed|oversaw|coordinated|supervised|mentored)/i, placement: 'Experience section — action verbs in bullet points' },
  { pattern: /(increased|decreased|improved|reduced|grew|achieved|delivered|generated|saved)/i, placement: 'Experience section — accomplishment bullets' },
  { pattern: /(agile|scrum|kanban|waterfall|lean|six\s+sigma|sdlc)/i, placement: 'Skills section — Methodologies' },
];

export function getSuggestedPlacement(keyword: string): string {
  for (const rule of PLACEMENT_RULES) {
    if (rule.pattern.test(keyword)) {
      return rule.placement;
    }
  }
  return 'Skills section or Experience bullet points';
}

/**
 * Normalize text for comparison — lowercase, collapse whitespace
 */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/['']/g, "'").replace(/\s+/g, ' ').trim();
}

/**
 * Extract the requirements/qualifications portion of a JD.
 * If a section header is found, return text from that header onward.
 * Otherwise return the full text (best effort).
 */
export function extractRequirementsSection(text: string): string {
  const match = REQUIREMENTS_HEADER.exec(text);
  let section = text;
  if (match && match.index !== undefined) {
    section = text.slice(match.index);
  }

  // Truncate at the first non-requirements header (benefits, perks, etc.)
  const endMatch = NON_REQUIREMENTS_HEADER.exec(section);
  if (endMatch && endMatch.index !== undefined && endMatch.index > 0) {
    section = section.slice(0, endMatch.index);
  }

  return section;
}

/**
 * Extract meaningful keyword phrases from job description text.
 * Uses single words, bigrams, and targeted trigrams (known phrases),
 * with synonym normalization and skill dictionary integration.
 */
export function extractKeywords(jobDescription: string): string[] {
  let fullText = normalize(jobDescription);

  // (4a) Apply multi-word synonym normalization before tokenization
  fullText = applyMultiWordSynonyms(fullText);

  // Focus on requirements section when possible
  const text = extractRequirementsSection(fullText);

  const keywordSet = new Map<string, number>();

  // Pre-extract known tech terms before general tokenization
  const techMatches = text.match(TECH_TERMS_PATTERN) || [];
  for (const term of techMatches) {
    const lower = term.toLowerCase();
    keywordSet.set(lower, (keywordSet.get(lower) || 0) + 1);
  }

  // (4e) Known-phrase trigram extraction — scan for 3+ word terms from KNOWN_PHRASES
  for (const phrase of KNOWN_PHRASES) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<=^|\\W)${escaped}(?=\\W|$)`, 'gi');
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      keywordSet.set(phrase, matches.length);
    }
  }

  // Split into sentences, then words
  const sentences = text.split(/[.!?;]\s+/);

  for (const sentence of sentences) {
    const words = sentence
      .replace(/[^a-z0-9\s/+#.'-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 1);

    // Single words (skip stop words and filler)
    for (const word of words) {
      let clean = word.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
      if (clean.length <= 2) continue;
      // (4a) Apply single-word synonym normalization
      clean = normalizeSynonym(clean);
      if (!STOP_WORDS.has(clean) && !JOB_FILLER.has(clean)) {
        keywordSet.set(clean, (keywordSet.get(clean) || 0) + 1);
      }
    }

    // Bigrams
    for (let i = 0; i < words.length - 1; i++) {
      let a = words[i].replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
      let b = words[i + 1].replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
      if (a.length > 1 && b.length > 1) {
        // Skip bigrams with connector words, stop words, or filler
        if (CONNECTORS.has(a) || CONNECTORS.has(b)) continue;
        if (STOP_WORDS.has(a) || STOP_WORDS.has(b)) continue;
        if (JOB_FILLER.has(a) || JOB_FILLER.has(b)) continue;

        // (4a) Normalize synonym parts in bigrams
        a = normalizeSynonym(a);
        b = normalizeSynonym(b);

        const bigram = `${a} ${b}`;
        keywordSet.set(bigram, (keywordSet.get(bigram) || 0) + 1);
      }
    }
  }

  // Filter and rank keywords
  const sorted = [...keywordSet.entries()].sort((a, b) => b[1] - a[1]);

  // First pass: collect candidates
  const candidates: Array<{ keyword: string; count: number }> = [];
  const added = new Set<string>();
  for (const [keyword, count] of sorted) {
    const wordCount = keyword.split(' ').length;

    // Trigrams (from KNOWN_PHRASES) are always included if they appeared
    if (wordCount >= 3) {
      // Already appeared at least once (from KNOWN_PHRASES scan)
      added.add(keyword);
      candidates.push({ keyword, count });
      if (candidates.length >= 40) break;
      continue;
    }

    // (A) Bigrams must appear 2+ times, unless they are a listed skill ("machine learning")
    if (wordCount === 2 && count < 2 && !isKnownSkill(keyword)) continue;

    // (4b) Single words: need count >= 2 UNLESS they are a hard known skill or look technical
    // Only dictionary-recognized hard skills bypass the frequency gate at count=1.
    // Unknown words (even long ones like "experienced") must appear 2+ times.
    if (wordCount === 1 && count < 2) {
      const cat = getSkillCategory(keyword);
      if (cat === 'soft-skill') continue;
      if (!isKnownSkill(keyword) && !/[+#\/.]/.test(keyword)) continue;
    }

    // Skip single word if it is already part of a higher-ranked phrase
    if (wordCount === 1) {
      let subsumed = false;
      for (const existing of added) {
        if (existing.split(' ').length > 1 && existing.includes(keyword)) {
          subsumed = true;
          break;
        }
      }
      if (subsumed) continue;
    }

    added.add(keyword);
    candidates.push({ keyword, count });

    if (candidates.length >= 40) break;
  }

  // (4d) Improved bidirectional subsumption: only subsume a standalone word
  // if its frequency <= 1.5x the containing bigram's frequency.
  // This preserves "data" (8x) when "data science" only appears 2x.
  const multiWordCandidates = candidates.filter((c) => c.keyword.includes(' '));
  const subsumedWords = new Set<string>();
  for (const { keyword: bigram, count: bigramCount } of multiWordCandidates) {
    for (const word of bigram.split(' ')) {
      // Find the standalone word's count
      const standalone = candidates.find(
        (c) => c.keyword === word && !c.keyword.includes(' ')
      );
      if (standalone) {
        // Only subsume if standalone frequency is ≤ 1.5x the bigram frequency
        if (standalone.count <= bigramCount * 1.5) {
          subsumedWords.add(word);
        }
      } else {
        // Word not in candidates as standalone — mark it subsumed (safe)
        subsumedWords.add(word);
      }
    }
  }
  const results = candidates
    .filter((c) => {
      if (c.keyword.includes(' ')) return true; // keep all multi-word
      return !subsumedWords.has(c.keyword);
    })
    .map((c) => c.keyword);

  return results;
}

/**
 * Count occurrences of a keyword in text (case-insensitive, word-boundary aware)
 */
function countOccurrences(keyword: string, text: string): number {
  // Escape special regex chars
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Use lookaround for single words to handle C++, C#, .NET etc.
  // \b fails when keywords end with non-word characters like + or #
  const pattern = keyword.includes(' ')
    ? new RegExp(escaped, 'gi')
    : new RegExp(`(?<=^|\\W)${escaped}(?=\\W|$)`, 'gi');
  const matches = text.match(pattern);
  return matches ? matches.length : 0;
}

/**
 * (4f) Stem-aware occurrence counting. Stems each word in the keyword
 * and searches for the stemmed forms in pre-stemmed resume text.
 */
function countStemOccurrences(keyword: string, stemmedText: string): number {
  const stemmedKeyword = stemPhrase(keyword);

  if (!stemmedKeyword.includes(' ')) {
    // Single word, exact word-boundary match against the pre-stemmed resume.
    // Search even when the keyword's own stem is unchanged (e.g. "install",
    // "monitor", "test"): the resume side is stemmed too, so an inflected
    // resume form ("installing" -> "install") must still match. The word
    // boundaries below prevent a short word (e.g. "data") from matching an
    // unrelated longer one (e.g. "database").
    const escaped = stemmedKeyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(?<=^|\\W)${escaped}(?=\\W|$)`, 'gi');
    const matches = stemmedText.match(pattern);
    return matches ? matches.length : 0;
  }

  // Multi-word: always search, even when the keyword phrase's own stem
  // equals itself — the point of this fallback is to catch RESUME words
  // that need stemming (e.g. "monitoring" -> "monitor"), which still
  // applies when the keyword is already in base form.
  //
  // Match each stemmed word with a bounded trailing \w{0,3}: the
  // suffix-stripping stemmer is single-pass, so a keyword already in
  // dictionary form (e.g. "administer") can over-stem relative to an
  // inflected resume word stemmed in one pass (e.g. "administering" ->
  // "administer"). Allowing up to 3 trailing chars absorbs that suffix
  // asymmetry (er/ing/ed/s/es) without letting an unbounded \w* match a
  // wholly different longer word (e.g. "data" -> "database").
  const words = stemmedKeyword.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const pattern = new RegExp(`(?<=^|\\W)${words.join('\\w{0,3}\\s+')}\\w{0,3}(?=\\W|$)`, 'gi');
  const matches = stemmedText.match(pattern);
  if (matches) return matches.length;

  // Word order differs ("improve processes" for "process improvement",
  // "management of projects" for "project management"): count sentences
  // that contain every stemmed word, same bounded-suffix rule as above.
  const wordPatterns = words.map((w) => new RegExp(`(?<=^|\\W)${w}\\w{0,3}(?=\\W|$)`, 'i'));
  return stemmedText.split(/[.!?;•]+/).filter((s) => wordPatterns.every((p) => p.test(s))).length;
}

/**
 * Stem full text — stem each word independently, preserving structure.
 * Used to create a stemmed version of resume text for fallback matching.
 */
function stemText(text: string): string {
  return text.replace(/[a-z]+/gi, (word) => stem(word));
}

/** Pre-processed resume text ready for lexical keyword lookup */
export interface LexicalResume {
  normalized: string;
  stemmed: string;
}

/**
 * Prepare resume text once for lexical keyword matching: normalize, apply
 * synonym canonicalization, and pre-stem for fallback matching. Reused by
 * both `scanResume` and the semantic-matcher worker's lexical pre-pass so
 * verbatim/synonym/stem keyword matching stays in one place.
 */
export function prepareLexicalResume(resumeText: string): LexicalResume {
  // (4a) Normalize resume through full synonym pipeline (multi-word + single-word)
  let normalized = normalize(resumeText);
  normalized = applyAllSynonyms(normalized);
  // (4f) Pre-stem resume text once for fallback stem matching
  const stemmed = stemText(normalized);
  return { normalized, stemmed };
}

/**
 * Count occurrences of a keyword phrase in a prepared resume using the
 * exact → synonym-normalized → stem-fallback cascade. Returns 0 if not found.
 */
export function countKeywordOccurrencesLexical(keyword: string, resume: LexicalResume): number {
  // Try exact match first
  let count = countOccurrences(keyword, resume.normalized);

  // Also try with the synonym-normalized form if different. Use the same
  // applyAllSynonyms() pipeline the resume text was built with (not the
  // single-key normalizeSynonym lookup) — a multi-word keyword like
  // "restful apis" isn't itself a registered synonym key, but its first
  // WORD is ("restful" -> "rest apis"), and resume.normalized already went
  // through that same per-word expansion. Re-deriving the keyword the same
  // way keeps both sides symmetric instead of comparing a raw keyword
  // against a synonym-rewritten resume.
  if (count === 0) {
    const normalizedKeyword = applyAllSynonyms(keyword);
    if (normalizedKeyword !== keyword) {
      count = countOccurrences(normalizedKeyword, resume.normalized);
    }
  }

  // (4f) Stem fallback: only if exact match found nothing AND keyword is NOT a known skill
  // (known skills like "React", "Docker" should match exactly, not via stems)
  if (count === 0 && !isKnownSkill(keyword)) {
    count = countStemOccurrences(keyword, resume.stemmed);
  }

  // Gerund-named known skills ("mentoring", "consulting") are protected by
  // the stemmer's skip set AND excluded by the known-skill gate above, so
  // an inflected resume form ("mentored" → stemmed "mentor") never matches.
  // For those, search the stemmed resume for the skill's raw (skip-bypassing)
  // stem with an exact word boundary.
  // ponytail: -ing single words only; "docker"→"dock" would over-match dock
  // words, and multi-word skill phrases haven't shown this miss in practice.
  if (count === 0 && isKnownSkill(keyword) && !keyword.includes(' ') && keyword.endsWith('ing')) {
    const raw = rawStem(keyword);
    if (raw !== keyword.toLowerCase()) {
      count = countOccurrences(raw, resume.stemmed);
    }
  }

  return count;
}

/**
 * Scan resume text against extracted job description keywords
 */
export function scanResume(resumeText: string, jobDescription: string): ScanResult {
  const keywords = extractKeywords(jobDescription);
  const resumeLex = prepareLexicalResume(resumeText);

  const matched: KeywordResult[] = [];
  const missing: KeywordResult[] = [];

  for (const keyword of keywords) {
    // (4a) Also normalize the keyword through synonyms for resume matching
    const normalizedKeyword = normalizeSynonym(keyword);
    const category = getSkillCategory(keyword) || getSkillCategory(normalizedKeyword) || 'hard-skill';

    const count = countKeywordOccurrencesLexical(keyword, resumeLex);

    if (count > 0) {
      matched.push({ keyword, found: true, count, category });
    } else {
      missing.push({
        keyword,
        found: false,
        count: 0,
        suggestedPlacement: getSuggestedPlacement(keyword),
        category,
      });
    }
  }

  const total = keywords.length;
  const matchPercentage = total > 0 ? Math.round((matched.length / total) * 100) : 0;

  return {
    matchPercentage,
    totalKeywords: total,
    matchedCount: matched.length,
    missingCount: missing.length,
    matched: matched.sort((a, b) => b.count - a.count),
    missing,
  };
}
