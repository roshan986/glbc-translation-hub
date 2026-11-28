import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { CANONICAL_BOOKS, getBookChaptersCount, getChapterVersesCount } from '../services/kjvService';
import type { EditingMemberDraft } from '../utils/settingsHelpers';

interface MemberScopeFieldsProps {
  draft: EditingMemberDraft;
  onChange: (next: EditingMemberDraft) => void;
  blockingWarningCount?: number | null;
  compact?: boolean;
}

/**
 * Shared Book & Chapter Assignment Scope (supports multiple books and chapter ranges)
 * + Onboarding Starting Point + Deactivation Impact Warning fields rendered in Desktop,
 * Mobile, Tablet Settings and TeamManagementModal.
 */
export const MemberScopeFields: React.FC<MemberScopeFieldsProps> = ({
  draft,
  onChange,
  blockingWarningCount,
  compact = false
}) => {
  const ranges = draft.scopeRanges || [];

  const handleUpdateRange = (
    idx: number,
    patch: Partial<{
      book: string;
      startChapter: number;
      endChapter: number;
      startVerse?: number;
      endVerse?: number;
    }>
  ) => {
    const nextRanges = ranges.map((r, i) => {
      if (i !== idx) return r;
      const updated = { ...r, ...patch };
      const maxCh = getBookChaptersCount(updated.book);
      const start = Math.max(1, Math.min(maxCh, Number(updated.startChapter) || 1));
      const end = Math.max(start, Math.min(maxCh, Number(updated.endChapter) || start));
      const maxStartV = getChapterVersesCount(updated.book, start);
      const maxEndV = getChapterVersesCount(updated.book, end);
      const startVerse =
        updated.startVerse && updated.startVerse >= 1
          ? Math.min(maxStartV, Math.floor(updated.startVerse))
          : undefined;
      let endVerse =
        updated.endVerse && updated.endVerse >= 1
          ? Math.min(maxEndV, Math.floor(updated.endVerse))
          : undefined;
      if (start === end && startVerse !== undefined && endVerse !== undefined && endVerse < startVerse) {
        endVerse = startVerse;
      }
      return {
        book: updated.book,
        startChapter: start,
        endChapter: end,
        ...(startVerse !== undefined ? { startVerse } : {}),
        ...(endVerse !== undefined ? { endVerse } : {})
      };
    });
    onChange({ ...draft, scopeRanges: nextRanges });
  };

  const handleAddRange = () => {
    const usedBooks = new Set(ranges.map((r) => r.book.toLowerCase()));
    const nextSuggested =
      CANONICAL_BOOKS.find((b) => !usedBooks.has(b.name.toLowerCase()))?.name ||
      ranges[0]?.book ||
      'Romans';
    const maxCh = getBookChaptersCount(nextSuggested);
    onChange({
      ...draft,
      scopeRanges: [...ranges, { book: nextSuggested, startChapter: 1, endChapter: maxCh }]
    });
  };

  const handleRemoveRange = (idx: number) => {
    if (ranges.length <= 1) return;
    onChange({
      ...draft,
      scopeRanges: ranges.filter((_, i) => i !== idx)
    });
  };

  return (
    <>
      <div
        style={{
          marginTop: compact ? '0.25rem' : '1rem',
          padding: compact ? '0.65rem' : '0.875rem',
          borderRadius: '0.5rem',
          border: '1px solid var(--theme-border)',
          backgroundColor: compact ? 'var(--theme-box-bg)' : 'var(--theme-card-bg)'
        }}
      >
        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--theme-text)', marginBottom: '0.5rem' }}>
          Book &amp; Chapter Assignment Scope
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', marginBottom: '0.65rem' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: compact ? '0.75rem' : '0.8125rem', cursor: 'pointer', color: 'var(--theme-text)' }}>
            <input
              type="radio"
              checked={draft.scopeMode === 'all'}
              onChange={() => onChange({ ...draft, scopeMode: 'all' })}
            />
            <span>All Books &amp; Chapters</span>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: compact ? '0.75rem' : '0.8125rem', cursor: 'pointer', color: 'var(--theme-text)' }}>
            <input
              type="radio"
              checked={draft.scopeMode === 'custom'}
              onChange={() => onChange({
                ...draft,
                scopeMode: 'custom',
                scopeRanges: ranges.length > 0 ? ranges : [{ book: 'Romans', startChapter: 1, endChapter: getBookChaptersCount('Romans') }]
              })}
            />
            <span>Specific Books &amp; Chapter Ranges</span>
          </label>
        </div>

        {draft.scopeMode === 'custom' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '0.25rem' }}>
            <div style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
              Leave verse fields blank for entire chapters, or enter Start V / End V to begin or end at an exact verse.
            </div>
            {ranges.map((range, idx) => {
              const maxScopeChapters = getBookChaptersCount(range.book);
              const maxStartVerse = getChapterVersesCount(range.book, range.startChapter);
              const maxEndVerse = getChapterVersesCount(range.book, range.endChapter);
              return (
                <div
                  key={`${idx}_${range.book}`}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: compact
                      ? '1fr 1fr'
                      : 'minmax(145px, 1.4fr) repeat(4, minmax(72px, 0.85fr)) auto',
                    gap: '0.5rem',
                    alignItems: 'end',
                    padding: '0.5rem',
                    borderRadius: '0.375rem',
                    border: '1px solid var(--theme-border)',
                    backgroundColor: compact ? 'var(--theme-card-bg)' : 'var(--theme-box-bg)'
                  }}
                >
                  <div style={compact ? { gridColumn: '1 / -1' } : undefined}>
                    <label style={{ display: 'block', fontSize: '0.6875rem', fontWeight: 600, color: 'var(--theme-text-muted)', marginBottom: '0.2rem' }}>
                      Book #{idx + 1}
                    </label>
                    <select
                      value={range.book}
                      onChange={(e) => {
                        const nextBook = e.target.value;
                        handleUpdateRange(idx, {
                          book: nextBook,
                          startChapter: 1,
                          endChapter: getBookChaptersCount(nextBook),
                          startVerse: undefined,
                          endVerse: undefined
                        });
                      }}
                      style={{ width: '100%', padding: '0.4rem', border: '1px solid var(--theme-border)', borderRadius: '0.375rem', background: 'var(--theme-input-bg, var(--theme-card-bg))', color: 'var(--theme-text)', fontSize: compact ? '0.75rem' : '0.8125rem' }}
                    >
                      {CANONICAL_BOOKS.map((b) => (
                        <option key={b.name} value={b.name}>{b.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.6875rem', fontWeight: 600, color: 'var(--theme-text-muted)', marginBottom: '0.2rem' }}>Start Ch</label>
                    <input
                      type="number"
                      min={1}
                      max={maxScopeChapters}
                      value={range.startChapter}
                      onChange={(e) => {
                        const start = Math.max(1, Math.min(maxScopeChapters, Number(e.target.value) || 1));
                        handleUpdateRange(idx, {
                          startChapter: start,
                          endChapter: Math.max(start, range.endChapter)
                        });
                      }}
                      style={{ width: '100%', padding: '0.4rem', border: '1px solid var(--theme-border)', borderRadius: '0.375rem', background: 'var(--theme-input-bg, var(--theme-card-bg))', color: 'var(--theme-text)', fontSize: compact ? '0.75rem' : '0.8125rem', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.6875rem', fontWeight: 600, color: 'var(--theme-text-muted)', marginBottom: '0.2rem' }}>Start V (opt)</label>
                    <input
                      type="number"
                      min={1}
                      max={maxStartVerse}
                      placeholder="1"
                      value={range.startVerse ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        handleUpdateRange(idx, {
                          startVerse: raw === '' ? undefined : Math.max(1, Math.min(maxStartVerse, Number(raw) || 1))
                        });
                      }}
                      style={{ width: '100%', padding: '0.4rem', border: '1px solid var(--theme-border)', borderRadius: '0.375rem', background: 'var(--theme-input-bg, var(--theme-card-bg))', color: 'var(--theme-text)', fontSize: compact ? '0.75rem' : '0.8125rem', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.6875rem', fontWeight: 600, color: 'var(--theme-text-muted)', marginBottom: '0.2rem' }}>End Ch</label>
                    <input
                      type="number"
                      min={range.startChapter}
                      max={maxScopeChapters}
                      value={range.endChapter}
                      onChange={(e) => {
                        handleUpdateRange(idx, {
                          endChapter: Math.max(range.startChapter, Math.min(maxScopeChapters, Number(e.target.value) || 1))
                        });
                      }}
                      style={{ width: '100%', padding: '0.4rem', border: '1px solid var(--theme-border)', borderRadius: '0.375rem', background: 'var(--theme-input-bg, var(--theme-card-bg))', color: 'var(--theme-text)', fontSize: compact ? '0.75rem' : '0.8125rem', boxSizing: 'border-box' }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '0.6875rem', fontWeight: 600, color: 'var(--theme-text-muted)', marginBottom: '0.2rem' }}>End V (opt)</label>
                    <input
                      type="number"
                      min={range.startChapter === range.endChapter && range.startVerse ? range.startVerse : 1}
                      max={maxEndVerse}
                      placeholder={String(maxEndVerse)}
                      value={range.endVerse ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        handleUpdateRange(idx, {
                          endVerse: raw === '' ? undefined : Math.max(1, Math.min(maxEndVerse, Number(raw) || 1))
                        });
                      }}
                      style={{ width: '100%', padding: '0.4rem', border: '1px solid var(--theme-border)', borderRadius: '0.375rem', background: 'var(--theme-input-bg, var(--theme-card-bg))', color: 'var(--theme-text)', fontSize: compact ? '0.75rem' : '0.8125rem', boxSizing: 'border-box' }}
                    />
                  </div>

                  {ranges.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveRange(idx)}
                      title="Remove this book/chapter range"
                      style={{
                        ...(compact ? { gridColumn: '1 / -1', justifyContent: 'center' } : {}),
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        padding: '0.4rem 0.55rem',
                        borderRadius: '0.375rem',
                        border: '1px solid rgba(239, 68, 68, 0.35)',
                        backgroundColor: 'rgba(239, 68, 68, 0.08)',
                        color: '#ef4444',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      <Trash2 size={13} />
                      {compact && <span>Remove Range</span>}
                    </button>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddRange}
              style={{
                alignSelf: 'flex-start',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.7rem',
                borderRadius: '0.375rem',
                border: '1px dashed #3b82f6',
                backgroundColor: 'rgba(59, 130, 246, 0.08)',
                color: '#3b82f6',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Plus size={13} />
              <span>Add Another Book / Chapter Range</span>
            </button>
          </div>
        )}
      </div>

      {blockingWarningCount !== null && blockingWarningCount !== undefined && blockingWarningCount > 0 && (
        <div
          style={{
            marginTop: compact ? '0.25rem' : '0.75rem',
            padding: '0.75rem',
            borderRadius: '0.375rem',
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.4)',
            color: '#fbbf24',
            fontSize: compact ? '0.75rem' : '0.8125rem'
          }}
        >
          ⚠️ <strong>Pending Impact Warning:</strong> {draft.name} is currently the last pending reviewer on <strong>{blockingWarningCount}</strong> verse stage(s). Click <b>Save</b> again to confirm deactivating them (remaining active reviewers will form the quorum).
        </div>
      )}
    </>
  );
};
