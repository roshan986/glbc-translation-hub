// KJV Bible Service - Supports ALL 66 Canonical Books of the Bible
// Loaded locally from /kjv/<book>.json for 0ms latency, zero API rate limits, and 100% offline support.

import type { VerseItem } from '../types';
import { hasDrafterProposal } from '../utils/verseKey';

export interface BibleBookMeta {
  name: string;
  slug: string;
  abbrev: string;
  chaptersCount: number;
  testament: 'OT' | 'NT';
  versesCount: number;
}

/**
 * Canonical List of ALL 66 Books of the Bible (39 Old Testament + 27 New Testament)
 * Total OT Verses: 23,145 · Total NT Verses: 7,957 · Grand Total: 31,102 verses
 */
export const CANONICAL_BOOKS: BibleBookMeta[] = [
  // --- Old Testament (39 Books) ---
  { name: 'Genesis', slug: 'genesis', abbrev: 'gn', chaptersCount: 50, versesCount: 1533, testament: 'OT' },
  { name: 'Exodus', slug: 'exodus', abbrev: 'ex', chaptersCount: 40, versesCount: 1213, testament: 'OT' },
  { name: 'Leviticus', slug: 'leviticus', abbrev: 'lv', chaptersCount: 27, versesCount: 859, testament: 'OT' },
  { name: 'Numbers', slug: 'numbers', abbrev: 'nm', chaptersCount: 36, versesCount: 1288, testament: 'OT' },
  { name: 'Deuteronomy', slug: 'deuteronomy', abbrev: 'dt', chaptersCount: 34, versesCount: 959, testament: 'OT' },
  { name: 'Joshua', slug: 'joshua', abbrev: 'js', chaptersCount: 24, versesCount: 658, testament: 'OT' },
  { name: 'Judges', slug: 'judges', abbrev: 'jz', chaptersCount: 21, versesCount: 618, testament: 'OT' },
  { name: 'Ruth', slug: 'ruth', abbrev: 'rt', chaptersCount: 4, versesCount: 85, testament: 'OT' },
  { name: '1 Samuel', slug: '1_samuel', abbrev: '1s', chaptersCount: 31, versesCount: 810, testament: 'OT' },
  { name: '2 Samuel', slug: '2_samuel', abbrev: '2s', chaptersCount: 24, versesCount: 695, testament: 'OT' },
  { name: '1 Kings', slug: '1_kings', abbrev: '1k', chaptersCount: 22, versesCount: 816, testament: 'OT' },
  { name: '2 Kings', slug: '2_kings', abbrev: '2k', chaptersCount: 25, versesCount: 719, testament: 'OT' },
  { name: '1 Chronicles', slug: '1_chronicles', abbrev: '1ch', chaptersCount: 29, versesCount: 942, testament: 'OT' },
  { name: '2 Chronicles', slug: '2_chronicles', abbrev: '2ch', chaptersCount: 36, versesCount: 822, testament: 'OT' },
  { name: 'Ezra', slug: 'ezra', abbrev: 'ez', chaptersCount: 10, versesCount: 280, testament: 'OT' },
  { name: 'Nehemiah', slug: 'nehemiah', abbrev: 'ne', chaptersCount: 13, versesCount: 406, testament: 'OT' },
  { name: 'Esther', slug: 'esther', abbrev: 'et', chaptersCount: 10, versesCount: 167, testament: 'OT' },
  { name: 'Job', slug: 'job', abbrev: 'jb', chaptersCount: 42, versesCount: 1070, testament: 'OT' },
  { name: 'Psalms', slug: 'psalms', abbrev: 'ps', chaptersCount: 150, versesCount: 2461, testament: 'OT' },
  { name: 'Proverbs', slug: 'proverbs', abbrev: 'pr', chaptersCount: 31, versesCount: 915, testament: 'OT' },
  { name: 'Ecclesiastes', slug: 'ecclesiastes', abbrev: 'ec', chaptersCount: 12, versesCount: 222, testament: 'OT' },
  { name: 'Song of Solomon', slug: 'song_of_solomon', abbrev: 'ca', chaptersCount: 8, versesCount: 117, testament: 'OT' },
  { name: 'Isaiah', slug: 'isaiah', abbrev: 'is', chaptersCount: 66, versesCount: 1292, testament: 'OT' },
  { name: 'Jeremiah', slug: 'jeremiah', abbrev: 'jr', chaptersCount: 52, versesCount: 1364, testament: 'OT' },
  { name: 'Lamentations', slug: 'lamentations', abbrev: 'lm', chaptersCount: 5, versesCount: 154, testament: 'OT' },
  { name: 'Ezekiel', slug: 'ezekiel', abbrev: 'ez_ot', chaptersCount: 48, versesCount: 1273, testament: 'OT' },
  { name: 'Daniel', slug: 'daniel', abbrev: 'da', chaptersCount: 12, versesCount: 357, testament: 'OT' },
  { name: 'Hosea', slug: 'hosea', abbrev: 'ho', chaptersCount: 14, versesCount: 197, testament: 'OT' },
  { name: 'Joel', slug: 'joel', abbrev: 'jl', chaptersCount: 3, versesCount: 73, testament: 'OT' },
  { name: 'Amos', slug: 'amos', abbrev: 'am', chaptersCount: 9, versesCount: 146, testament: 'OT' },
  { name: 'Obadiah', slug: 'obadiah', abbrev: 'ob', chaptersCount: 1, versesCount: 21, testament: 'OT' },
  { name: 'Jonah', slug: 'jonah', abbrev: 'jn_ot', chaptersCount: 4, versesCount: 48, testament: 'OT' },
  { name: 'Micah', slug: 'micah', abbrev: 'mi', chaptersCount: 7, versesCount: 105, testament: 'OT' },
  { name: 'Nahum', slug: 'nahum', abbrev: 'na', chaptersCount: 3, versesCount: 47, testament: 'OT' },
  { name: 'Habakkuk', slug: 'habakkuk', abbrev: 'hk', chaptersCount: 3, versesCount: 56, testament: 'OT' },
  { name: 'Zephaniah', slug: 'zephaniah', abbrev: 'zp', chaptersCount: 3, versesCount: 53, testament: 'OT' },
  { name: 'Haggai', slug: 'haggai', abbrev: 'hg', chaptersCount: 2, versesCount: 38, testament: 'OT' },
  { name: 'Zechariah', slug: 'zechariah', abbrev: 'zc', chaptersCount: 14, versesCount: 211, testament: 'OT' },
  { name: 'Malachi', slug: 'malachi', abbrev: 'ml', chaptersCount: 4, versesCount: 55, testament: 'OT' },

  // --- New Testament (27 Books) ---
  { name: 'Matthew', slug: 'matthew', abbrev: 'mt', chaptersCount: 28, versesCount: 1071, testament: 'NT' },
  { name: 'Mark', slug: 'mark', abbrev: 'mr', chaptersCount: 16, versesCount: 678, testament: 'NT' },
  { name: 'Luke', slug: 'luke', abbrev: 'lu', chaptersCount: 24, versesCount: 1151, testament: 'NT' },
  { name: 'John', slug: 'john', abbrev: 'jh', chaptersCount: 21, versesCount: 879, testament: 'NT' },
  { name: 'Acts', slug: 'acts', abbrev: 'ac', chaptersCount: 28, versesCount: 1007, testament: 'NT' },
  { name: 'Romans', slug: 'romans', abbrev: 'ro', chaptersCount: 16, versesCount: 433, testament: 'NT' },
  { name: '1 Corinthians', slug: '1_corinthians', abbrev: '1co', chaptersCount: 16, versesCount: 437, testament: 'NT' },
  { name: '2 Corinthians', slug: '2_corinthians', abbrev: '2co', chaptersCount: 13, versesCount: 257, testament: 'NT' },
  { name: 'Galatians', slug: 'galatians', abbrev: 'ga', chaptersCount: 6, versesCount: 149, testament: 'NT' },
  { name: 'Ephesians', slug: 'ephesians', abbrev: 'eph', chaptersCount: 6, versesCount: 155, testament: 'NT' },
  { name: 'Philippians', slug: 'philippians', abbrev: 'php', chaptersCount: 4, versesCount: 104, testament: 'NT' },
  { name: 'Colossians', slug: 'colossians', abbrev: 'col', chaptersCount: 4, versesCount: 95, testament: 'NT' },
  { name: '1 Thessalonians', slug: '1_thessalonians', abbrev: '1th', chaptersCount: 5, versesCount: 89, testament: 'NT' },
  { name: '2 Thessalonians', slug: '2_thessalonians', abbrev: '2th', chaptersCount: 3, versesCount: 47, testament: 'NT' },
  { name: '1 Timothy', slug: '1_timothy', abbrev: '1ti', chaptersCount: 6, versesCount: 113, testament: 'NT' },
  { name: '2 Timothy', slug: '2_timothy', abbrev: '2ti', chaptersCount: 4, versesCount: 83, testament: 'NT' },
  { name: 'Titus', slug: 'titus', abbrev: 'tit', chaptersCount: 3, versesCount: 46, testament: 'NT' },
  { name: 'Philemon', slug: 'philemon', abbrev: 'phm', chaptersCount: 1, versesCount: 25, testament: 'NT' },
  { name: 'Hebrews', slug: 'hebrews', abbrev: 'hb', chaptersCount: 13, versesCount: 303, testament: 'NT' },
  { name: 'James', slug: 'james', abbrev: 'jm', chaptersCount: 5, versesCount: 108, testament: 'NT' },
  { name: '1 Peter', slug: '1_peter', abbrev: '1pe', chaptersCount: 5, versesCount: 105, testament: 'NT' },
  { name: '2 Peter', slug: '2_peter', abbrev: '2pe', chaptersCount: 3, versesCount: 61, testament: 'NT' },
  { name: '1 John', slug: '1_john', abbrev: '1jo', chaptersCount: 5, versesCount: 105, testament: 'NT' },
  { name: '2 John', slug: '2_john', abbrev: '2jo', chaptersCount: 1, versesCount: 13, testament: 'NT' },
  { name: '3 John', slug: '3_john', abbrev: '3jo', chaptersCount: 1, versesCount: 14, testament: 'NT' },
  { name: 'Jude', slug: 'jude', abbrev: 'jd', chaptersCount: 1, versesCount: 25, testament: 'NT' },
  { name: 'Revelation', slug: 'revelation', abbrev: 'ap', chaptersCount: 22, versesCount: 404, testament: 'NT' }
];

// In-memory cache for loaded book data
const bookCache: Record<string, Record<number, Record<number, string>>> = {};

// Dictionary of all 66 books, alternative names, and abbreviations
export const ALL_BIBLE_BOOKS: Record<string, string> = {
  // Old Testament
  genesis: 'genesis', gen: 'genesis', gn: 'genesis',
  exodus: 'exodus', exod: 'exodus', ex: 'exodus',
  leviticus: 'leviticus', lev: 'leviticus', lv: 'leviticus',
  numbers: 'numbers', num: 'numbers', nm: 'numbers',
  deuteronomy: 'deuteronomy', deut: 'deuteronomy', dt: 'deuteronomy',
  joshua: 'joshua', josh: 'joshua', js: 'joshua',
  judges: 'judges', judg: 'judges', jdg: 'judges', jz: 'judges',
  ruth: 'ruth', rth: 'ruth', ru: 'ruth', rt: 'ruth',
  '1 samuel': '1_samuel', '1samuel': '1_samuel', '1sam': '1_samuel', '1 sam': '1_samuel', '1s': '1_samuel',
  '2 samuel': '2_samuel', '2samuel': '2_samuel', '2sam': '2_samuel', '2 sam': '2_samuel', '2s': '2_samuel',
  '1 kings': '1_kings', '1kings': '1_kings', '1kgs': '1_kings', '1 kgs': '1_kings', '1k': '1_kings',
  '2 kings': '2_kings', '2kings': '2_kings', '2kgs': '2_kings', '2 kgs': '2_kings', '2k': '2_kings',
  '1 chronicles': '1_chronicles', '1chronicles': '1_chronicles', '1chr': '1_chronicles', '1 chr': '1_chronicles', '1ch': '1_chronicles',
  '2 chronicles': '2_chronicles', '2chronicles': '2_chronicles', '2chr': '2_chronicles', '2 chr': '2_chronicles', '2ch': '2_chronicles',
  ezra: 'ezra', ezr: 'ezra', ez: 'ezra',
  nehemiah: 'nehemiah', neh: 'nehemiah', ne: 'nehemiah',
  esther: 'esther', esth: 'esther', es: 'esther', et: 'esther',
  job: 'job', jb: 'job',
  psalms: 'psalms', psalm: 'psalms', ps: 'psalms', psa: 'psalms',
  proverbs: 'proverbs', prov: 'proverbs', pr: 'proverbs',
  ecclesiastes: 'ecclesiastes', eccl: 'ecclesiastes', ecc: 'ecclesiastes', ec: 'ecclesiastes',
  'song of solomon': 'song_of_solomon', 'song of songs': 'song_of_solomon', song: 'song_of_solomon', sos: 'song_of_solomon', canticles: 'song_of_solomon', ca: 'song_of_solomon',
  isaiah: 'isaiah', isa: 'isaiah', is: 'isaiah',
  jeremiah: 'jeremiah', jer: 'jeremiah', jr: 'jeremiah',
  lamentations: 'lamentations', lam: 'lamentations', la: 'lamentations', lm: 'lamentations',
  ezekiel: 'ezekiel', ezek: 'ezekiel', eze: 'ezekiel',
  daniel: 'daniel', dan: 'daniel', dn: 'daniel', da: 'daniel',
  hosea: 'hosea', hos: 'hosea', ho: 'hosea',
  joel: 'joel', jl: 'joel',
  amos: 'amos', am: 'amos',
  obadiah: 'obadiah', obad: 'obadiah', ob: 'obadiah',
  jonah: 'jonah', jon: 'jonah', jnh: 'jonah',
  micah: 'micah', mic: 'micah', mi: 'micah',
  nahum: 'nahum', nah: 'nahum', na: 'nahum',
  habakkuk: 'habakkuk', hab: 'habakkuk', hk: 'habakkuk',
  zephaniah: 'zephaniah', zeph: 'zephaniah', zp: 'zephaniah',
  haggai: 'haggai', hag: 'haggai', hg: 'haggai',
  zechariah: 'zechariah', zech: 'zechariah', zc: 'zechariah',
  malachi: 'malachi', mal: 'malachi', ml: 'malachi',

  // New Testament
  matthew: 'matthew', matt: 'matthew', mat: 'matthew', mt: 'matthew',
  mark: 'mark', mrk: 'mark', mk: 'mark', mr: 'mark',
  luke: 'luke', luk: 'luke', lk: 'luke', lu: 'luke',
  john: 'john', jhn: 'john', jn: 'john', jh: 'john',
  acts: 'acts', act: 'acts', ac: 'acts',
  romans: 'romans', roman: 'romans', rom: 'romans', ro: 'romans', rm: 'romans',
  '1 corinthians': '1_corinthians', '1corinthians': '1_corinthians', '1cor': '1_corinthians', '1 cor': '1_corinthians', '1co': '1_corinthians',
  '2 corinthians': '2_corinthians', '2corinthians': '2_corinthians', '2cor': '2_corinthians', '2 cor': '2_corinthians', '2co': '2_corinthians',
  galatians: 'galatians', gal: 'galatians', ga: 'galatians',
  ephesians: 'ephesians', eph: 'ephesians', ep: 'ephesians',
  philippians: 'philippians', phil: 'philippians', php: 'philippians',
  colossians: 'colossians', col: 'colossians',
  '1 thessalonians': '1_thessalonians', '1thessalonians': '1_thessalonians', '1thess': '1_thessalonians', '1 thess': '1_thessalonians', '1th': '1_thessalonians',
  '2 thessalonians': '2_thessalonians', '2thessalonians': '2_thessalonians', '2thess': '2_thessalonians', '2 thess': '2_thessalonians', '2th': '2_thessalonians',
  '1 timothy': '1_timothy', '1timothy': '1_timothy', '1tim': '1_timothy', '1 tim': '1_timothy', '1ti': '1_timothy',
  '2 timothy': '2_timothy', '2timothy': '2_timothy', '2tim': '2_timothy', '2 tim': '2_timothy', '2ti': '2_timothy',
  titus: 'titus', tit: 'titus', ti: 'titus',
  philemon: 'philemon', philem: 'philemon', phm: 'philemon',
  hebrews: 'hebrews', heb: 'hebrews', hb: 'hebrews',
  james: 'james', jas: 'james', jm: 'james',
  '1 peter': '1_peter', '1peter': '1_peter', '1pet': '1_peter', '1 pet': '1_peter', '1pe': '1_peter',
  '2 peter': '2_peter', '2peter': '2_peter', '2pet': '2_peter', '2 pet': '2_peter', '2pe': '2_peter',
  '1 john': '1_john', '1john': '1_john', '1jn': '1_john', '1 jn': '1_john', '1jo': '1_john',
  '2 john': '2_john', '2john': '2_john', '2jn': '2_john', '2 jn': '2_john', '2jo': '2_john',
  '3 john': '3_john', '3john': '3_john', '3jn': '3_john', '3 jn': '3_john', '3jo': '3_john',
  jude: 'jude', jud: 'jude', jd: 'jude',
  revelation: 'revelation', revelations: 'revelation', rev: 'revelation', re: 'revelation', ap: 'revelation'
};

/**
 * Strips sheet/tab decoration names like "Kannada Team Worksheet - Romans" or "Book of Romans"
 */
export function cleanBookName(bookName: string): string {
  if (!bookName) return 'Romans';
  return bookName
    .replace(/Kannada Team Worksheet\s*[-–—:]?\s*/i, '')
    .replace(/Book of\s+/i, '')
    .replace(/\s*[-–—:]?\s*Kannada/i, '')
    .replace(/\s*\([^)]*\)/g, '')
    .trim();
}

/**
 * Maps any book string/abbreviation to the exact JSON slug in /kjv/<slug>.json
 */
export function getBookSlug(bookName: string): string {
  if (!bookName) return 'romans';
  const clean = cleanBookName(bookName).toLowerCase().replace(/\./g, '').replace(/\s+/g, ' ');
  return ALL_BIBLE_BOOKS[clean] || clean.replace(/\s+/g, '_');
}

/**
 * Returns metadata for a book (total chapters, testament, standard name)
 */
export function getBookMeta(bookName: string): BibleBookMeta | undefined {
  const slug = getBookSlug(bookName);
  return CANONICAL_BOOKS.find((b) => b.slug === slug);
}

/**
 * Returns the exact total number of chapters for a given book (e.g. Genesis = 50, Romans = 16)
 */
export function getBookChaptersCount(bookName: string): number {
  const meta = getBookMeta(bookName);
  return meta ? meta.chaptersCount : 16;
}

/**
 * Exact canonical verse counts per chapter for all 66 books (index 0 = Chapter 1).
 * Derived directly from /kjv/<slug>.json for synchronous 0ms validation.
 */
const CHAPTER_VERSES_BY_SLUG: Record<string, number[]> = {"1_chronicles":[54,55,24,43,26,81,40,40,44,14,47,40,14,17,29,43,27,17,19,8,30,19,32,31,31,32,34,21,30],"1_corinthians":[31,16,23,21,13,20,40,13,27,33,34,31,13,40,58,24],"1_john":[10,29,24,21,21],"1_kings":[53,46,28,34,18,38,51,66,28,29,43,33,34,31,34,34,24,46,21,43,29,53],"1_peter":[25,25,22,19,14],"1_samuel":[28,36,21,22,12,21,17,22,27,27,15,25,23,52,35,23,58,30,24,42,15,23,29,22,44,25,12,25,11,31,13],"1_thessalonians":[10,20,13,18,28],"1_timothy":[20,15,16,16,25,21],"2_chronicles":[17,18,17,22,14,42,22,18,31,19,23,16,22,15,19,14,19,34,11,37,20,12,21,27,28,23,9,27,36,27,21,33,25,33,27,23],"2_corinthians":[24,17,18,18,21,18,16,24,15,18,33,21,14],"2_john":[13],"2_kings":[18,25,27,44,27,33,20,29,37,36,21,21,25,29,38,20,41,37,37,21,26,20,37,20,30],"2_peter":[21,22,18],"2_samuel":[27,32,39,12,25,23,29,18,13,19,27,31,39,33,37,23,29,33,43,26,22,51,39,25],"2_thessalonians":[12,17,18],"2_timothy":[18,26,17,22],"3_john":[14],"acts":[26,47,26,37,42,15,60,40,43,48,30,25,52,28,41,40,34,28,41,38,40,30,35,27,27,32,44,31],"amos":[15,16,15,13,27,14,17,14,15],"colossians":[29,23,25,18],"daniel":[21,49,30,37,31,28,28,27,27,21,45,13],"deuteronomy":[46,37,29,49,33,25,26,20,29,22,32,32,18,29,23,22,20,22,21,20,23,30,25,22,19,19,26,68,29,20,30,52,29,12],"ecclesiastes":[18,26,22,16,20,12,29,17,18,20,10,14],"ephesians":[23,22,21,32,33,24],"esther":[22,23,15,17,14,14,10,17,32,3],"exodus":[22,25,22,31,23,30,25,32,35,29,10,51,22,31,27,36,16,27,25,26,36,31,33,18,40,37,21,43,46,38,18,35,23,35,35,38,29,31,43,38],"ezekiel":[28,10,27,17,17,14,27,18,11,22,25,28,23,23,8,63,24,32,14,49,32,31,49,27,17,21,36,26,21,26,18,32,33,31,15,38,28,23,29,49,26,20,27,31,25,24,23,35],"ezra":[11,70,13,24,17,22,28,36,15,44],"galatians":[24,21,29,31,26,18],"genesis":[31,25,24,26,32,22,24,22,29,32,32,20,18,24,21,16,27,33,38,18,34,24,20,67,34,35,46,22,35,43,55,32,20,31,29,43,36,30,23,23,57,38,34,34,28,34,31,22,33,26],"habakkuk":[17,20,19],"haggai":[15,23],"hebrews":[14,18,19,16,14,20,28,13,28,39,40,29,25],"hosea":[11,23,5,19,15,11,16,14,17,15,12,14,16,9],"isaiah":[31,22,26,6,30,13,25,22,21,34,16,6,22,32,9,14,14,7,25,6,17,25,18,23,12,21,13,29,24,33,9,20,24,17,10,22,38,22,8,31,29,25,28,28,25,13,15,22,26,11,23,15,12,17,13,12,21,14,21,22,11,12,19,12,25,24],"james":[27,26,18,17,20],"jeremiah":[19,37,25,31,31,30,34,22,26,25,23,17,27,22,21,21,27,23,15,18,14,30,40,10,38,24,22,17,32,24,40,44,26,22,19,32,21,28,18,16,18,22,13,30,5,28,7,47,39,46,64,34],"job":[22,13,26,21,27,30,21,22,35,22,20,25,28,22,35,22,16,21,29,29,34,30,17,25,6,14,23,28,25,31,40,22,33,37,16,33,24,41,30,24,34,17],"joel":[20,32,21],"john":[51,25,36,54,47,71,53,59,41,42,57,50,38,31,27,33,26,40,42,31,25],"jonah":[17,10,10,11],"joshua":[18,24,17,24,15,27,26,35,27,43,23,24,33,15,63,10,18,28,51,9,45,34,16,33],"jude":[25],"judges":[36,23,31,24,31,40,25,35,57,18,40,15,25,20,20,31,13,31,30,48,25],"lamentations":[22,22,66,22,22],"leviticus":[17,16,17,35,19,30,38,36,24,20,47,8,59,57,33,34,16,30,37,27,24,33,44,23,55,46,34],"luke":[80,52,38,44,39,49,50,56,62,42,54,59,35,35,32,31,37,43,48,47,38,71,56,53],"malachi":[14,17,18,6],"mark":[45,28,35,41,43,56,37,38,50,52,33,44,37,72,47,20],"matthew":[25,23,17,25,48,34,29,34,38,42,30,50,58,36,39,28,27,35,30,34,46,46,39,51,46,75,66,20],"micah":[16,13,12,13,15,16,20],"nahum":[15,13,19],"nehemiah":[11,20,32,23,19,19,73,18,38,39,36,47,31],"numbers":[54,34,51,49,31,27,89,26,23,36,35,16,33,45,41,50,13,32,22,29,35,41,30,25,18,65,23,31,40,16,54,42,56,29,34,13],"obadiah":[21],"philemon":[25],"philippians":[30,30,21,23],"proverbs":[33,22,35,27,23,35,27,36,18,32,31,28,25,35,33,33,28,24,29,30,31,29,35,34,28,28,27,28,27,33,31],"psalms":[6,12,8,8,12,10,17,9,20,18,7,8,6,7,5,11,15,50,14,9,13,31,6,10,22,12,14,9,11,12,24,11,22,22,28,12,40,22,13,17,13,11,5,26,17,11,9,14,20,23,19,9,6,7,23,13,11,11,17,12,8,12,11,10,13,20,7,35,36,5,24,20,28,23,10,12,20,72,13,19,16,8,18,12,13,17,7,18,52,17,16,15,5,23,11,13,12,9,9,5,8,28,22,35,45,48,43,13,31,7,10,10,9,8,18,19,2,29,176,7,8,9,4,8,5,6,5,6,8,8,3,18,3,3,21,26,9,8,24,13,10,7,12,15,21,10,20,14,9,6],"revelation":[20,29,22,11,14,17,17,13,21,11,19,17,18,20,8,21,18,24,21,15,27,21],"romans":[32,29,31,25,21,23,25,39,33,21,36,21,14,23,33,27],"ruth":[22,23,18,22],"song_of_solomon":[17,17,11,16,16,13,13,14],"titus":[16,15,15],"zechariah":[21,13,10,14,11,15,14,23,17,12,17,14,9,21],"zephaniah":[18,15,20]};

/**
 * Returns the exact canonical number of verses in a given book chapter (e.g. Romans Ch 6 -> 23).
 */
export function getChapterVersesCount(bookName: string, chapter: number): number {
  const slug = getBookSlug(bookName);
  const counts = CHAPTER_VERSES_BY_SLUG[slug];
  if (!counts || chapter < 1 || chapter > counts.length) return 176;
  return counts[chapter - 1] || 176;
}

/**
 * Returns the exact total number of canonical verses for a given book (e.g. Romans = 433, 1 Corinthians = 437, Galatians = 149)
 */
export function getBookTotalVerses(bookName: string): number {
  const meta = getBookMeta(bookName);
  return meta ? meta.versesCount : 433;
}

const KJV_OFFLINE_CACHE_NAME = 'glbc-kjv-offline-v1';
let kjvWarmStarted = false;

/**
 * Loads an entire book from the local static /kjv/<slug>.json
 * Returns { [chapterNum]: { [verseNum]: "verse text" } }
 */
export async function loadKjvBook(bookName: string): Promise<Record<number, Record<number, string>>> {
  const slug = getBookSlug(bookName);
  if (bookCache[slug]) {
    return bookCache[slug];
  }

  const assetUrl = `/kjv/${slug}.json`;

  // 1. Fetch from local static JSON bundle (/kjv/<slug>.json) or Service Worker / CacheStorage
  try {
    const res = await fetch(assetUrl);
    if (res.ok) {
      const data = await res.json();
      bookCache[slug] = data;
      return data;
    }
  } catch (localErr) {
    console.warn(`Local fetch failed for ${assetUrl}, checking CacheStorage:`, localErr);
  }

  // 2. Explicit CacheStorage fallback (covers desktop browser / dev mode when offline)
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cachedRes = await window.caches.match(assetUrl);
      if (cachedRes && cachedRes.ok) {
        const data = await cachedRes.json();
        bookCache[slug] = data;
        return data;
      }
    } catch {}
  }

  // 3. Fallback to public GitHub archive if online and running outside standard path
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      const fallbackRes = await fetch(`https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_kjv.json`);
      const allBooks = await fallbackRes.json();
      const found = allBooks.find((b: { name: string }) => getBookSlug(b.name) === slug);
      if (found && Array.isArray(found.chapters)) {
        const bookData: Record<number, Record<number, string>> = {};
        for (let c = 0; c < found.chapters.length; c++) {
          bookData[c + 1] = {};
          for (let v = 0; v < found.chapters[c].length; v++) {
            bookData[c + 1][v + 1] = found.chapters[c][v];
          }
        }
        bookCache[slug] = bookData;
        return bookData;
      }
    } catch (fallbackErr) {
      console.error('All KJV fetch sources failed:', fallbackErr);
    }
  }

  return {};
}

/**
 * Background-caches all 66 canonical /kjv/*.json files in CacheStorage whenever
 * no Service Worker controller is active (e.g. desktop dev browser or first visit
 * before SW activation), so all 66 books work offline without opening each one first.
 */
export async function warmKjvOfflineCache(): Promise<void> {
  if (kjvWarmStarted) return;
  if (typeof window === 'undefined' || !('caches' in window)) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  // Production PWA Service Worker already precaches all 67 /kjv/*.json files
  if ('serviceWorker' in navigator && navigator.serviceWorker.controller) return;

  kjvWarmStarted = true;
  try {
    const cache = await window.caches.open(KJV_OFFLINE_CACHE_NAME);
    const batchSize = 6;
    for (let i = 0; i < CANONICAL_BOOKS.length; i += batchSize) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      const slice = CANONICAL_BOOKS.slice(i, i + batchSize);
      await Promise.all(
        slice.map(async (book) => {
          const url = `/kjv/${book.slug}.json`;
          try {
            const existing = await cache.match(url);
            if (!existing) {
              const res = await fetch(url);
              if (res.ok) await cache.put(url, res);
            }
          } catch {}
        })
      );
    }
  } catch (err) {
    console.warn('KJV offline cache warm-up skipped:', err);
  }
}

/**
 * Retrieves a single KJV verse with 0ms latency.
 * E.g. getKjvVerse("Romans", 1, 1) -> "Paul, a servant of Jesus Christ..."
 */
export async function getKjvVerse(
  bookName: string,
  chapter: number | string,
  verseNum: number | string
): Promise<string> {
  const cNum = Number(chapter) || 1;
  const vNum = Number(verseNum) || 1;

  const bookData = await loadKjvBook(bookName);
  const chapterData = bookData[cNum];
  if (chapterData && chapterData[vNum]) {
    return chapterData[vNum];
  }
  return '';
}

/**
 * Retrieves all KJV verses for a given chapter.
 */
export async function getKjvChapterVerses(
  bookName: string,
  chapter: number
): Promise<Array<{ verseNumber: number; text: string }>> {
  const bookData = await loadKjvBook(bookName);
  const chapterData = bookData[chapter];
  if (!chapterData) return [];
  return Object.keys(chapterData)
    .map((v) => ({ verseNumber: Number(v), text: chapterData[Number(v)] }))
    .sort((a, b) => a.verseNumber - b.verseNumber);
}

/**
 * Generates canonical reference-only VerseItem objects for uninitialized books/chapters
 * from the built-in KJV dataset (zero Google Sheets dependency).
 */
export async function getCanonicalReferenceVerses(book: string, chapter = 1): Promise<VerseItem[]> {
  const kjvVerses = await getKjvChapterVerses(book, chapter);
  if (!kjvVerses || kjvVerses.length === 0) {
    return [];
  }
  return kjvVerses.map((kv) => ({
    row: kv.verseNumber + 1,
    verseId: `${chapter}_${kv.verseNumber}`,
    verse: `${book} ${chapter}:${kv.verseNumber}`,
    chapter,
    verseNumber: kv.verseNumber,
    status: 'Not Started' as const,
    oldReading: kv.text,
    proposed: '',
    drafterCmt: '',
    version: '1.0',
    lastEdited: '',
    confirms: {
      drafter: false,
      tech: false,
      style: false,
      ortho: false,
      theo: false,
      comm: false,
      final: false
    },
    reviews: {
      tech: '',
      style: '',
      ortho: '',
      theo: '',
      conclusion: '',
      final: ''
    },
    comments: [],
    isReferenceOnly: true
  }));
}

/**
 * Merges stored verses (from Firestore or Sheets) onto the complete canonical KJV chapter scaffold.
 * Guarantees every verse number (e.g. 1..32 in Romans 1) stays in its exact slot so missing
 * drafter uploads (e.g. Rom 1:12) never shift subsequent verses into the wrong number.
 */
export async function mergeWithCanonicalChapter(
  book: string,
  chapter: number,
  storedVerses: VerseItem[],
  isBookInitialized = true
): Promise<VerseItem[]> {
  const canonicalList = await getCanonicalReferenceVerses(book, chapter);
  if (canonicalList.length === 0) {
    return [...storedVerses].sort((a, b) => a.verseNumber - b.verseNumber);
  }

  const storedByVerseNum = new Map<number, VerseItem>();
  for (const sv of storedVerses) {
    if (sv && sv.verseNumber) {
      storedByVerseNum.set(sv.verseNumber, sv);
    }
  }

  const merged: VerseItem[] = canonicalList.map((cv) => {
    const existing = storedByVerseNum.get(cv.verseNumber);
    if (existing) {
      const hasDraft = hasDrafterProposal(existing);
      const hasDownstream = Boolean(
        existing.confirms?.tech ||
        existing.confirms?.style ||
        existing.confirms?.ortho ||
        existing.confirms?.theo ||
        existing.confirms?.comm ||
        existing.confirms?.final ||
        existing.finalReading?.trim()
      );
      return {
        ...existing,
        verseId: existing.verseId || cv.verseId,
        oldReading: existing.oldReading || cv.oldReading,
        isReferenceOnly: false,
        isMissingDraft: !hasDraft,
        // Guard against stray Drafter Confirm ("Y") on an empty Proposed Reading cell (e.g. Rom 4:4)
        confirms: !hasDraft && !hasDownstream
          ? { ...existing.confirms, drafter: false }
          : existing.confirms,
        status: !hasDraft && !hasDownstream ? 'Not Started' : existing.status
      };
    }
    return {
      ...cv,
      isReferenceOnly: !isBookInitialized,
      isMissingDraft: isBookInitialized
    };
  });

  // Preserve any out-of-range verses if present
  const canonicalNums = new Set(canonicalList.map((c) => c.verseNumber));
  for (const sv of storedVerses) {
    if (sv && !canonicalNums.has(sv.verseNumber)) {
      merged.push(sv);
    }
  }

  return merged.sort((a, b) => a.verseNumber - b.verseNumber);
}
