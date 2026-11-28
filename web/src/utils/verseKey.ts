/**
 * Returns the canonical Firestore-native identifier for a verse ("{chapter}_{verseNumber}"),
 * falling back to the verse reference string when chapter/verseNumber are absent.
 */
export function getVerseKey(v: {
  verseId?: string;
  chapter?: number;
  verseNumber?: number;
  verse?: string;
}): string {
  if (v.verseId) return v.verseId;
  if (v.chapter !== undefined && v.verseNumber !== undefined) {
    return `${v.chapter}_${v.verseNumber}`;
  }
  return v.verse || '';
}

/**
 * Returns true when a verse contains non-empty readable proposed translation text,
 * independent of any stray drafter confirmation flag on an empty row.
 */
export function hasDrafterProposal(v?: {
  proposed?: string;
  proposedHtml?: string;
  isReferenceOnly?: boolean;
} | null): boolean {
  if (!v || v.isReferenceOnly) return false;
  const cleanedText = (v.proposed || '').replace(/[\u00A0\u200B\uFEFF]/g, ' ').trim();
  if (cleanedText.length > 0) return true;
  if (v.proposedHtml) {
    const strippedHtml = v.proposedHtml
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/[\u00A0\u200B\uFEFF]/g, ' ')
      .trim();
    return strippedHtml.length > 0;
  }
  return false;
}

/**
 * Single source of truth for whether an initialized verse slot is still missing its drafter upload.
 */
export function isVerseMissingDraft(v?: {
  proposed?: string;
  proposedHtml?: string;
  isReferenceOnly?: boolean;
  isMissingDraft?: boolean;
} | null): boolean {
  if (!v || v.isReferenceOnly) return false;
  return Boolean(v.isMissingDraft) || !hasDrafterProposal(v);
}

/**
 * Canonical status badge color token matching Desktop, Tablet, and Mobile status pills.
 */
export function getStatusBadgeColor(status?: string): 'green' | 'blue' | 'amber' | 'red' {
  switch (status) {
    case 'Done':
      return 'green';
    case 'Awaiting Review':
    case 'Awaiting Committee':
      return 'blue';
    case 'Under Review':
    case 'Needs Final':
      return 'amber';
    default:
      return 'red';
  }
}
