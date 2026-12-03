/**
 * Authentic KJV Strong's Greek Concordance Service
 * Pre-bundled offline dataset providing exact King James Version sentence flow,
 * authentic Strong's Greek concordance numbers (G1-G5624), Greek lemmas,
 * transliterations, pronunciations, and lexical definitions for all 27 New Testament books.
 * Zero external API latency, 100% offline, matching KJV 100%.
 */

export interface KjvPhraseWord {
  text: string;
  strongs: string;
  allStrongs?: string[];
  lemma: string;
  translit: string;
  pronounce: string;
  definition: string;
  kjvGloss: string;
}

export interface KjvStrongsBookData {
  book: string;
  code: string;
  chapters: Record<string, Record<string, KjvPhraseWord[]>>;
}

const BOOK_CODE_MAP: Record<string, string> = {
  matthew: 'MAT',
  mat: 'MAT',
  mt: 'MAT',
  mark: 'MAR',
  mar: 'MAR',
  mrk: 'MAR',
  mk: 'MAR',
  luke: 'LUK',
  luk: 'LUK',
  lk: 'LUK',
  john: 'JOH',
  joh: 'JOH',
  jhn: 'JOH',
  jn: 'JOH',
  acts: 'ACT',
  act: 'ACT',
  romans: 'ROM',
  rom: 'ROM',
  rm: 'ROM',
  '1 corinthians': '1CO',
  '1corinthians': '1CO',
  '1co': '1CO',
  '1 cor': '1CO',
  '2 corinthians': '2CO',
  '2corinthians': '2CO',
  '2co': '2CO',
  '2 cor': '2CO',
  galatians: 'GAL',
  gal: 'GAL',
  ephesians: 'EPH',
  eph: 'EPH',
  philippians: 'PHI',
  phi: 'PHI',
  php: 'PHI',
  colossians: 'COL',
  col: 'COL',
  '1 thessalonians': '1TH',
  '1thessalonians': '1TH',
  '1th': '1TH',
  '2 thessalonians': '2TH',
  '2thessalonians': '2TH',
  '2th': '2TH',
  '1 timothy': '1TI',
  '1timothy': '1TI',
  '1ti': '1TI',
  '2 timothy': '2TI',
  '2timothy': '2TI',
  '2ti': '2TI',
  titus: 'TIT',
  tit: 'TIT',
  philemon: 'PHM',
  phm: 'PHM',
  hebrews: 'HEB',
  heb: 'HEB',
  james: 'JAM',
  jam: 'JAM',
  jas: 'JAM',
  '1 peter': '1PE',
  '1peter': '1PE',
  '1pe': '1PE',
  '2 peter': '2PE',
  '2peter': '2PE',
  '2pe': '2PE',
  '1 john': '1JO',
  '1john': '1JO',
  '1jo': '1JO',
  '1jn': '1JO',
  '2 john': '2JO',
  '2john': '2JO',
  '2jo': '2JO',
  '2jn': '2JO',
  '3 john': '3JO',
  '3john': '3JO',
  '3jo': '3JO',
  '3jn': '3JO',
  jude: 'JUD',
  jud: 'JUD',
  revelation: 'REV',
  rev: 'REV'
};

import { cleanBookName } from './kjvService';

// In-memory cache for loaded book data
const bookCache: Record<string, KjvStrongsBookData> = {};
const inFlightLoads = new Map<string, Promise<KjvStrongsBookData | null>>();
const KJV_STRONGS_CACHE_NAME = 'glbc-kjv-strongs-offline-v1';
let strongsWarmAllStarted = false;
const ALL_NT_CODES = Array.from(new Set(Object.values(BOOK_CODE_MAP)));

function resolveNtBookCode(bookName: string): string | null {
  const clean = cleanBookName(bookName).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  return BOOK_CODE_MAP[clean] || null;
}

/**
 * Returns true when the given book belongs to the 27-book New Testament Greek dataset.
 */
export function isNtBook(bookName: string): boolean {
  return resolveNtBookCode(bookName) !== null;
}

/**
 * Normalizes book name to standard 3-letter uppercase book code
 */
export function getBookCode(bookName: string): string {
  return resolveNtBookCode(bookName) || 'ROM';
}

async function readStrongsFromCacheStorage(assetUrl: string): Promise<KjvStrongsBookData | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    // ignoreSearch matches Workbox precache entries tagged with ?__WB_REVISION__=...
    const cachedRes = await window.caches.match(assetUrl, { ignoreSearch: true });
    if (cachedRes && cachedRes.ok) {
      return (await cachedRes.json()) as KjvStrongsBookData;
    }
  } catch {}
  return null;
}

async function writeStrongsToCacheStorage(assetUrl: string, res: Response): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const cache = await window.caches.open(KJV_STRONGS_CACHE_NAME);
    await cache.put(assetUrl, res);
  } catch {}
}

/**
 * Loads authentic KJV Strong's dataset for a New Testament book from web/public/kjv-strongs/
 */
export async function loadKjvStrongsBook(bookName: string): Promise<KjvStrongsBookData | null> {
  const code = resolveNtBookCode(bookName);
  if (!code) return null;

  if (bookCache[code]) {
    return bookCache[code];
  }

  const existingLoad = inFlightLoads.get(code);
  if (existingLoad) {
    return existingLoad;
  }

  const loadPromise = (async (): Promise<KjvStrongsBookData | null> => {
    // 1. Check sessionStorage (fast synchronous hit if under quota)
    if (typeof window !== 'undefined') {
      try {
        const cached = sessionStorage.getItem(`kjv_strongs_${code}`);
        if (cached) {
          const parsed = JSON.parse(cached) as KjvStrongsBookData;
          bookCache[code] = parsed;
          return parsed;
        }
      } catch {}
    }

    const assetUrl = `/kjv-strongs/${code}.json`;

    // 2. If offline, read directly from CacheStorage (works even across restarts & dev mode)
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offlineData = await readStrongsFromCacheStorage(assetUrl);
      if (offlineData) {
        bookCache[code] = offlineData;
        return offlineData;
      }
    }

    // 3. Fetch from /kjv-strongs/ (or Service Worker cache) and persist into CacheStorage
    try {
      const res = await fetch(assetUrl);
      if (res.ok) {
        const resClone = res.clone();
        const data: KjvStrongsBookData = await res.json();
        bookCache[code] = data;
        void writeStrongsToCacheStorage(assetUrl, resClone);
        try {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem(`kjv_strongs_${code}`, JSON.stringify(data));
          }
        } catch {}
        return data;
      }
    } catch (err) {
      console.warn(`Failed to fetch local KJV Strong's data for ${code}, checking CacheStorage:`, err);
    }

    // 4. Final CacheStorage fallback
    const fallbackData = await readStrongsFromCacheStorage(assetUrl);
    if (fallbackData) {
      bookCache[code] = fallbackData;
      return fallbackData;
    }

    return null;
  })();

  inFlightLoads.set(code, loadPromise);
  try {
    return await loadPromise;
  } finally {
    inFlightLoads.delete(code);
  }
}

async function cacheBookIfMissing(cache: Cache, code: string): Promise<void> {
  const url = `/kjv-strongs/${code}.json`;
  try {
    const existing = await window.caches.match(url, { ignoreSearch: true });
    if (!existing) {
      const res = await fetch(url);
      if (res.ok) await cache.put(url, res);
    }
  } catch {}
}

/**
 * Silently warms KJV Strong's Greek lemma JSON files into CacheStorage while online
 * so Smart Assistant's "Greek & KJV" tab works offline even if never opened while online.
 */
export async function warmKjvStrongsOfflineCache(
  priorityBooks: string[] = [],
  warmAllNtBooks = false
): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

  try {
    const cache = await window.caches.open(KJV_STRONGS_CACHE_NAME);

    // 1. Always warm priority (active / current) books first
    const priorityCodes = Array.from(
      new Set(priorityBooks.map((b) => resolveNtBookCode(b)).filter((c): c is string => Boolean(c)))
    );

    for (const code of priorityCodes) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      await cacheBookIfMissing(cache, code);
    }

    // 2. Optionally warm all 27 NT books in small batches (e.g. on desktop) once per session
    if (!warmAllNtBooks || strongsWarmAllStarted) return;
    strongsWarmAllStarted = true;

    const remainingCodes = ALL_NT_CODES.filter((c) => !priorityCodes.includes(c));
    const batchSize = 3;
    for (let i = 0; i < remainingCodes.length; i += batchSize) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
      const slice = remainingCodes.slice(i, i + batchSize);
      await Promise.all(slice.map((code) => cacheBookIfMissing(cache, code)));
    }
  } catch (err) {
    console.warn('KJV Strongs offline cache warm-up skipped:', err);
  }
}

/**
 * Retrieves the exact KJV phrases with aligned Strong's Greek definitions for an individual verse
 */
export async function getVerseKjvStrongsWords(
  bookName: string,
  chapter: number,
  verseNumber: number
): Promise<KjvPhraseWord[]> {
  const bookData = await loadKjvStrongsBook(bookName);
  if (!bookData || !bookData.chapters) return [];

  const chData = bookData.chapters[String(chapter)];
  if (!chData) return [];

  return chData[String(verseNumber)] || [];
}

/**
 * Reconstructs the complete canonical KJV English text from the KJV Strong's phrases
 */
export function buildKjvSentence(words: KjvPhraseWord[]): string {
  if (!words || words.length === 0) return '';
  return words.map((w) => w.text).join(' ');
}
