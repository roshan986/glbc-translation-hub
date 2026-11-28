/**
 * settingsHelpers.ts
 * Shared team-directory grouping, role styling, target-date storage helpers,
 * and official color rules used across SettingsView, MobileSettingsView,
 * TabletSettingsView, and TeamManagementModal (SR-07).
 */
import type { BookChapterRange, MemberScope, ParsedImportVerse, TeamMember, VerseItem } from '../types';
import { fetchFirestoreVerses, getBackendMode } from '../services/firestoreService';
import { getBookChaptersCount, getChapterVersesCount } from '../services/kjvService';

export const ALL_ROLES = [
  'Drafter',
  'Technical Reviewer',
  'Style & Language Reviewer',
  'Orthographic Reviewer',
  'Theological Reviewer',
  'Committee',
  'Final Editor'
] as const;

export type SupportedRole = (typeof ALL_ROLES)[number];

export interface RoleColorStyle {
  bg: string;
  text: string;
  border: string;
}

export const ROLE_COLORS: Record<string, RoleColorStyle> = {
  Drafter: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  'Technical Reviewer': { bg: '#f5f3ff', text: '#6d28d9', border: '#ddd6fe' },
  'Style & Language Reviewer': { bg: '#ecfeff', text: '#0e7490', border: '#a5f3fc' },
  'Orthographic Reviewer': { bg: '#fdf4ff', text: '#a21caf', border: '#f5d0fe' },
  'Theological Reviewer': { bg: '#fff1f2', text: '#be123c', border: '#fecdd3' },
  Committee: { bg: '#fff7ed', text: '#c2410c', border: '#ffedd5' },
  'Final Editor': { bg: '#f0fdf4', text: '#15803d', border: '#bbf7d0' }
};

export interface OfficialColorRule {
  label: string;
  meaning: string;
  bg: string;
  border: string;
  text: string;
  swatch: string;
}

/**
 * Canonical highlighting conventions from Color_Code_Translation_Rules.pdf.
 */
export const OFFICIAL_COLOR_RULES: OfficialColorRule[] = [
  {
    label: 'Yellow',
    meaning: 'English words omitted in Kannada are highlighted with yellow.',
    bg: '#fef9c3',
    border: '#fef08a',
    text: '#854d0e',
    swatch: '#eab308'
  },
  {
    label: 'Blue / Turquoise',
    meaning: 'Added words are highlighted with blue in Kannada verse.',
    bg: '#e0f2fe',
    border: '#bae6fd',
    text: '#0369a1',
    swatch: '#0ea5e9'
  },
  {
    label: 'Pink',
    meaning: 'Corrected Kannada words are highlighted with pink.',
    bg: '#fce7f3',
    border: '#fbcfe8',
    text: '#9d174d',
    swatch: '#ec4899'
  },
  {
    label: 'Grey',
    meaning: 'Italicized words to be highlighted with grey in Kannada & English.',
    bg: '#f1f5f9',
    border: '#e2e8f0',
    text: '#475569',
    swatch: '#64748b'
  },
  {
    label: 'Green',
    meaning: 'Incorrect Kannada word to be highlighted with green.',
    bg: '#dcfce7',
    border: '#bbf7d0',
    text: '#166534',
    swatch: '#22c55e'
  }
];

export interface GroupedTeamMember {
  name: string;
  email: string;
  phone: string;
  active: boolean;
  avatar?: string;
  avatarColor?: string;
  roles: string[];
  scope?: MemberScope;
}

/**
 * Merges multi-role team rows into one unified record per email (or name fallback).
 */
export function groupTeamMembers(team: TeamMember[]): GroupedTeamMember[] {
  const map = new Map<
    string,
    {
      name: string;
      email: string;
      phone: string;
      active: boolean;
      avatar?: string;
      avatarColor?: string;
      roles: Set<string>;
      scope?: MemberScope;
    }
  >();

  team.forEach((m) => {
    const key = m.email && m.email.trim() ? m.email.toLowerCase().trim() : m.name.toLowerCase().trim();
    if (!map.has(key)) {
      map.set(key, {
        name: m.name,
        email: m.email || '',
        phone: m.phone || '',
        active: m.active !== false,
        avatar: m.avatar,
        avatarColor: m.avatarColor,
        roles: new Set(m.roles && m.roles.length > 0 ? m.roles : m.role ? [m.role] : []),
        scope: m.scope
      });
    } else {
      const existing = map.get(key)!;
      if (m.role) existing.roles.add(m.role);
      if (m.roles) m.roles.forEach((r) => existing.roles.add(r));
      if (m.phone && !existing.phone) existing.phone = m.phone;
      if (m.active !== undefined) existing.active = m.active !== false;
      if (m.scope) existing.scope = m.scope;
    }
  });

  return Array.from(map.values()).map((item) => ({
    ...item,
    roles: Array.from(item.roles)
  }));
}

/**
 * Filters grouped team members by search query and role/status filter.
 */
export function filterGroupedTeam(
  groupedTeam: GroupedTeamMember[],
  searchQuery: string,
  roleFilter: string
): GroupedTeamMember[] {
  const q = searchQuery.toLowerCase();
  const rf = roleFilter.toLowerCase();

  return groupedTeam.filter((m) => {
    const matchesSearch =
      m.name.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.phone.includes(searchQuery) ||
      m.roles.some((r) => r.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (rf === 'all') return true;
    if (rf === 'active') return m.active;
    if (rf === 'inactive') return !m.active;
    return m.roles.some((r) => r.toLowerCase().includes(rf));
  });
}

export function getTargetDateStorageKey(book: string): string {
  return `glbc_target_date_${book}`;
}

export function readSavedTargetDate(book: string): string {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(getTargetDateStorageKey(book)) || '';
}

export function writeSavedTargetDate(book: string, dateStr: string): void {
  if (typeof window === 'undefined') return;
  const key = getTargetDateStorageKey(book);
  if (dateStr) {
    localStorage.setItem(key, dateStr);
  } else {
    localStorage.removeItem(key);
  }
  window.dispatchEvent(new Event('storage'));
}

/**
 * SR-04: Runs Drafter import parsing against the open chapter first, then
 * fetches any additional chapters referenced in the document from Firestore so
 * conflict/ready detection works even when importing Chapter 8 while viewing Chapter 1.
 */
export async function parseVersesWithChapterLookup(
  parseWithVerses: (existingVerses: VerseItem[]) => ParsedImportVerse[],
  book: string,
  currentChapter: number,
  openChapterVerses: VerseItem[],
  team: TeamMember[]
): Promise<ParsedImportVerse[]> {
  const initialResults = parseWithVerses(openChapterVerses);
  if (initialResults.length === 0 || getBackendMode() !== 'firestore') {
    return initialResults;
  }

  const neededChapters = Array.from(new Set(initialResults.map((r) => r.chapter))).filter(
    (ch) => Number.isFinite(ch) && ch > 0 && ch !== currentChapter
  );
  if (neededChapters.length === 0) {
    return initialResults;
  }

  const extraChapterResults = await Promise.all(
    neededChapters.map((ch) => fetchFirestoreVerses(book, ch, team).catch(() => [] as VerseItem[]))
  );
  const combinedVerses = [...openChapterVerses, ...extraChapterResults.flat()];
  return parseWithVerses(combinedVerses);
}

export interface EditingMemberDraft {
  name: string;
  phone: string;
  email: string;
  active: boolean;
  roles: string[];
  scopeMode: 'all' | 'custom';
  scopeRanges: BookChapterRange[];
  wasActive?: boolean;
  originalEmail?: string;
  originalName?: string;
}

/**
 * Builds an EditingMemberDraft pre-populated with existing member scope
 * so editing a member on Desktop, Phone, Tablet, or Team Modal preserves multi-book ranges & verse bounds (SR-03).
 */
export function createEditingMemberDraft(
  member: GroupedTeamMember | null,
  currentBook: string,
  _currentChapter: number
): EditingMemberDraft {
  const defaultRange: BookChapterRange = {
    book: currentBook,
    startChapter: 1,
    endChapter: getBookChaptersCount(currentBook)
  };

  if (!member) {
    return {
      name: '',
      phone: '',
      email: '',
      active: true,
      roles: ['Technical Reviewer'],
      scopeMode: 'all',
      scopeRanges: [defaultRange],
      wasActive: false
    };
  }

  // Migrate any legacy effectiveFrom setting into a range if no custom ranges exist yet
  const legacyEff = member.scope?.effectiveFrom;
  const existingRanges =
    member.scope?.ranges && member.scope.ranges.length > 0
      ? member.scope.ranges.map((r) => ({ ...r }))
      : legacyEff?.book
        ? [
            {
              book: legacyEff.book,
              startChapter: legacyEff.chapter || 1,
              endChapter: getBookChaptersCount(legacyEff.book),
              ...(legacyEff.verseNumber && legacyEff.verseNumber > 1 ? { startVerse: legacyEff.verseNumber } : {})
            }
          ]
        : [defaultRange];

  return {
    name: member.name,
    phone: member.phone,
    email: member.email,
    active: member.active,
    roles: member.roles.length > 0 ? [...member.roles] : ['Technical Reviewer'],
    scopeMode: member.scope?.mode === 'custom' || Boolean(legacyEff?.book) ? 'custom' : 'all',
    scopeRanges: existingRanges,
    wasActive: member.active,
    originalEmail: member.email,
    originalName: member.name
  };
}

export function buildMemberScopeFromDraft(draft: EditingMemberDraft): MemberScope {
  const cleanRanges: BookChapterRange[] = (draft.scopeRanges || [])
    .filter((r) => Boolean(r.book))
    .map((r) => {
      const maxCh = getBookChaptersCount(r.book);
      const start = Math.max(1, Math.min(maxCh, Number(r.startChapter) || 1));
      const end = Math.max(start, Math.min(maxCh, Number(r.endChapter) || start));
      const maxStartV = getChapterVersesCount(r.book, start);
      const maxEndV = getChapterVersesCount(r.book, end);
      const startVerse = r.startVerse && r.startVerse >= 1 ? Math.min(maxStartV, Math.floor(r.startVerse)) : undefined;
      let endVerse = r.endVerse && r.endVerse >= 1 ? Math.min(maxEndV, Math.floor(r.endVerse)) : undefined;
      if (start === end && startVerse !== undefined && endVerse !== undefined && endVerse < startVerse) {
        endVerse = startVerse;
      }
      return {
        book: r.book,
        startChapter: start,
        endChapter: end,
        ...(startVerse !== undefined ? { startVerse } : {}),
        ...(endVerse !== undefined ? { endVerse } : {})
      };
    });

  return {
    mode: draft.scopeMode === 'custom' && cleanRanges.length > 0 ? 'custom' : 'all',
    ...(draft.scopeMode === 'custom' && cleanRanges.length > 0 ? { ranges: cleanRanges } : {})
  };
}

export function formatMemberScopeSummary(scope?: MemberScope): string | null {
  if (!scope || scope.mode !== 'custom' || !scope.ranges || scope.ranges.length === 0) {
    return null;
  }
  return scope.ranges
    .map((r) => {
      const hasVerseBounds = r.startVerse !== undefined || r.endVerse !== undefined;
      if (!hasVerseBounds) {
        return r.startChapter === r.endChapter
          ? `${r.book} Ch ${r.startChapter}`
          : `${r.book} Ch ${r.startChapter}–${r.endChapter}`;
      }
      if (r.startChapter === r.endChapter) {
        const sV = r.startVerse ?? 1;
        const eV = r.endVerse ? `${r.endVerse}` : 'end';
        return `${r.book} ${r.startChapter}:${sV}–${eV}`;
      }
      const startStr = r.startVerse ? `${r.startChapter}:${r.startVerse}` : `Ch ${r.startChapter}`;
      const endStr = r.endVerse ? `${r.endChapter}:${r.endVerse}` : `Ch ${r.endChapter}`;
      return `${r.book} ${startStr}–${endStr}`;
    })
    .join(' • ');
}
