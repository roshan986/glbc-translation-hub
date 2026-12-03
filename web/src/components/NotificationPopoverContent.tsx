import React from 'react';
import { Bell, BookOpen, Check, CheckCheck, ChevronRight, MessageSquare, CheckCircle2 } from 'lucide-react';
import type {
  BookNotificationSummary,
  NotificationTarget,
  OpenBookNotificationItem
} from '../types';
import { formatRelativeNotificationTime } from '../utils/notificationEngine';

interface NotificationPopoverContentProps {
  currentBook: string;
  totalUnreadCount: number;
  openBookItems: OpenBookNotificationItem[];
  otherBookSummaries: BookNotificationSummary[];
  onNavigateToTarget: (target: NotificationTarget) => void;
  onOpenBook: (book: string) => void;
  onMarkThreadRead: (item: OpenBookNotificationItem) => void;
  onMarkAllRead: () => void;
  onOpenHistory: () => void;
  compact?: boolean;
}

/**
 * Shared two-level unread notification list used by Desktop/Tablet Bell Popover
 * and Phone Profile Avatar dropdown.
 */
export const NotificationPopoverContent: React.FC<NotificationPopoverContentProps> = ({
  currentBook,
  totalUnreadCount,
  openBookItems,
  otherBookSummaries,
  onNavigateToTarget,
  onOpenBook,
  onMarkThreadRead,
  onMarkAllRead,
  onOpenHistory,
  compact = false
}) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem',
          paddingBottom: '0.5rem',
          borderBottom: '1px solid var(--theme-border)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Bell size={14} color="#38bdf8" />
          <strong style={{ fontSize: '0.8125rem', color: 'var(--theme-text)' }}>
            Unread Notifications
          </strong>
          {totalUnreadCount > 0 && (
            <span
              style={{
                fontSize: '0.6875rem',
                fontWeight: 700,
                padding: '0.05rem 0.4rem',
                borderRadius: '9999px',
                backgroundColor: 'rgba(56, 189, 248, 0.16)',
                color: '#38bdf8'
              }}
            >
              {totalUnreadCount}
            </span>
          )}
        </div>

        {totalUnreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.25rem',
              fontSize: '0.6875rem',
              fontWeight: 600,
              color: '#38bdf8',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: '0.15rem 0.35rem',
              borderRadius: '0.25rem'
            }}
            title="Mark all notifications as read across all devices"
          >
            <CheckCheck size={13} />
            <span>Mark all read</span>
          </button>
        )}
      </div>

      {/* Empty State */}
      {totalUnreadCount === 0 ? (
        <div
          style={{
            padding: compact ? '0.75rem 0.5rem' : '1.25rem 0.75rem',
            textAlign: 'center',
            color: 'var(--theme-text-muted)',
            fontSize: '0.75rem',
            lineHeight: 1.45
          }}
        >
          You&apos;re all caught up! No unread comments or approvals right now.
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.625rem',
            maxHeight: compact ? '14rem' : '22rem',
            overflowY: 'auto',
            paddingRight: '0.125rem'
          }}
        >
          {/* Level 1: Open Book Exact Verse Locations */}
          {openBookItems.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: '#38bdf8',
                  textTransform: 'uppercase'
                }}
              >
                In {currentBook} ({openBookItems.length} {openBookItems.length === 1 ? 'thread' : 'threads'})
              </div>

              {openBookItems.map((item) => {
                const t = item.thread;
                const isApproval = t.lastEventType === 'approval';
                return (
                  <div
                    key={t.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '0.45rem',
                      padding: '0.5rem 0.6rem',
                      borderRadius: '0.5rem',
                      backgroundColor: 'var(--theme-box-bg)',
                      border: '1px solid var(--theme-border)'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onNavigateToTarget({
                          book: t.book,
                          chapter: t.chapter,
                          verseNumber: t.verseNumber,
                          verse: t.verse,
                          discipline: t.discipline
                        })
                      }
                      style={{
                        flex: 1,
                        minWidth: 0,
                        textAlign: 'left',
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        color: 'inherit'
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.35rem',
                          marginBottom: '0.15rem'
                        }}
                      >
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--theme-text)' }}>
                          {t.verse || `${t.book} ${t.chapter}:${t.verseNumber}`} · {item.disciplineLabel}
                        </span>
                        <span
                          style={{
                            fontSize: '0.625rem',
                            fontWeight: 700,
                            padding: '0.05rem 0.35rem',
                            borderRadius: '9999px',
                            backgroundColor: isApproval
                              ? 'rgba(16, 185, 129, 0.16)'
                              : 'rgba(59, 130, 246, 0.18)',
                            color: isApproval ? '#10b981' : '#60a5fa',
                            flexShrink: 0
                          }}
                        >
                          {item.unreadCount} new
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                          fontSize: '0.6875rem',
                          color: 'var(--theme-text-muted)'
                        }}
                      >
                        {isApproval ? (
                          <CheckCircle2 size={11} color="#10b981" style={{ flexShrink: 0 }} />
                        ) : (
                          <MessageSquare size={11} color="#60a5fa" style={{ flexShrink: 0 }} />
                        )}
                        <span
                          style={{
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                        >
                          <strong style={{ color: 'var(--theme-text)' }}>{t.lastAuthorName}:</strong>{' '}
                          {t.lastPreview}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.625rem', color: 'var(--theme-text-muted)', marginTop: '0.15rem' }}>
                        {formatRelativeNotificationTime(t.updatedAt)} · Tap to open verse
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onMarkThreadRead(item)}
                      title="Mark this thread as read"
                      aria-label={`Mark ${t.verse} ${item.disciplineLabel} as read`}
                      style={{
                        background: 'transparent',
                        border: '1px solid var(--theme-border)',
                        borderRadius: '0.375rem',
                        padding: '0.2rem',
                        color: 'var(--theme-text-muted)',
                        cursor: 'pointer',
                        flexShrink: 0
                      }}
                    >
                      <Check size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Level 2: Collapsed Book Summaries for Unopened / Other Books */}
          {otherBookSummaries.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div
                style={{
                  fontSize: '0.6875rem',
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: 'var(--theme-text-muted)',
                  textTransform: 'uppercase'
                }}
              >
                Other Books
              </div>

              {otherBookSummaries.map((summary) => (
                <button
                  key={summary.book}
                  type="button"
                  onClick={() => onOpenBook(summary.book)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    width: '100%',
                    padding: '0.5rem 0.65rem',
                    borderRadius: '0.5rem',
                    backgroundColor: 'var(--theme-box-bg)',
                    border: '1px solid var(--theme-border)',
                    color: 'var(--theme-text)',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', minWidth: 0 }}>
                    <BookOpen size={14} color="#38bdf8" style={{ flexShrink: 0 }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.75rem', fontWeight: 700 }}>
                        {summary.book}
                      </div>
                      <div style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
                        {summary.unreadCount} unread {summary.unreadCount === 1 ? 'update' : 'updates'} across{' '}
                        {summary.verseCount} {summary.verseCount === 1 ? 'verse' : 'verses'}
                      </div>
                    </div>
                  </div>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.15rem',
                      fontSize: '0.6875rem',
                      fontWeight: 700,
                      color: '#38bdf8',
                      flexShrink: 0
                    }}
                  >
                    Open <ChevronRight size={13} />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer Link to Full Notifications History */}
      <div style={{ borderTop: '1px solid var(--theme-border)', paddingTop: '0.45rem' }}>
        <button
          type="button"
          onClick={onOpenHistory}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.3rem',
            padding: '0.4rem 0.5rem',
            borderRadius: '0.375rem',
            border: '1px solid var(--theme-border)',
            backgroundColor: 'var(--theme-box-bg)',
            fontSize: '0.75rem',
            fontWeight: 600,
            color: '#38bdf8',
            cursor: 'pointer'
          }}
        >
          <span>View Notifications History (Last 30)</span>
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
};
