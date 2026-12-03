import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  MessageSquare
} from 'lucide-react';
import type {
  ActivityEventDoc,
  ActivityThreadDoc,
  BookNotificationSummary,
  NotificationTarget,
  OpenBookNotificationItem,
  UserNotificationState
} from '../types';
import {
  formatRelativeNotificationTime,
  getNotificationDisciplineLabel,
  isEventUnread
} from '../utils/notificationEngine';

interface NotificationsViewProps {
  currentBook: string;
  totalUnreadCount: number;
  openBookItems: OpenBookNotificationItem[];
  otherBookSummaries: BookNotificationSummary[];
  commentsHistory: ActivityEventDoc[];
  approvalsHistory: ActivityEventDoc[];
  combinedHistory: ActivityEventDoc[];
  threads: ActivityThreadDoc[];
  userNotifState: UserNotificationState | null;
  onNavigateToTarget: (target: NotificationTarget) => void;
  onOpenBook: (book: string) => void;
  onMarkAllRead: () => void;
}

type HistoryFilter = 'all' | 'comments' | 'approvals';

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  currentBook,
  totalUnreadCount,
  openBookItems,
  otherBookSummaries,
  commentsHistory,
  approvalsHistory,
  combinedHistory,
  threads,
  userNotifState,
  onNavigateToTarget,
  onOpenBook,
  onMarkAllRead
}) => {
  const [filter, setFilter] = useState<HistoryFilter>('all');

  const threadsById = useMemo(() => {
    const map: Record<string, ActivityThreadDoc> = {};
    for (const t of threads) map[t.id] = t;
    return map;
  }, [threads]);

  const displayedEvents = useMemo(() => {
    if (filter === 'comments') return commentsHistory;
    if (filter === 'approvals') return approvalsHistory;
    return combinedHistory;
  }, [filter, commentsHistory, approvalsHistory, combinedHistory]);

  return (
    <div style={{ maxWidth: '58rem', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Header Card */}
      <div
        style={{
          backgroundColor: 'var(--theme-card-bg)',
          border: '1px solid var(--theme-border)',
          borderRadius: '0.75rem',
          padding: '1rem 1.25rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '2.5rem',
              height: '2.5rem',
              borderRadius: '0.625rem',
              backgroundColor: 'rgba(56, 189, 248, 0.14)',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#38bdf8',
              flexShrink: 0
            }}
          >
            <Bell size={20} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 800, color: 'var(--theme-text)' }}>
              Notifications
            </h2>
            <p style={{ margin: '0.15rem 0 0 0', fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
              Showing your latest 30 updates (last 20 comments and last 10 approvals) filtered by your role &amp; scope.
            </p>
          </div>
        </div>

        {totalUnreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.45rem 0.8rem',
              borderRadius: '0.5rem',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              backgroundColor: 'rgba(56, 189, 248, 0.12)',
              color: '#38bdf8',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            <CheckCheck size={14} />
            <span>Mark all read ({totalUnreadCount})</span>
          </button>
        )}
      </div>

      {/* Active Unread Context Strip (Two-Level Quick Jump) */}
      {totalUnreadCount > 0 && (
        <div
          style={{
            backgroundColor: 'var(--theme-card-bg)',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            borderRadius: '0.75rem',
            padding: '0.9rem 1.1rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.65rem'
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#38bdf8', letterSpacing: '0.03em' }}>
            UNREAD RIGHT NOW ({totalUnreadCount})
          </div>

          {openBookItems.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {openBookItems.map((item) => (
                <button
                  key={item.thread.id}
                  type="button"
                  onClick={() =>
                    onNavigateToTarget({
                      book: item.thread.book,
                      chapter: item.thread.chapter,
                      verseNumber: item.thread.verseNumber,
                      verse: item.thread.verse,
                      discipline: item.thread.discipline
                    })
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.35rem 0.65rem',
                    borderRadius: '9999px',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                    backgroundColor: 'rgba(59, 130, 246, 0.12)',
                    color: 'var(--theme-text)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  <span>
                    {item.thread.verse} · {item.disciplineLabel}
                  </span>
                  <span style={{ color: '#60a5fa', fontWeight: 800 }}>({item.unreadCount})</span>
                </button>
              ))}
            </div>
          )}

          {otherBookSummaries.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              {otherBookSummaries.map((b) => (
                <button
                  key={b.book}
                  type="button"
                  onClick={() => onOpenBook(b.book)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                    padding: '0.35rem 0.65rem',
                    borderRadius: '9999px',
                    border: '1px solid var(--theme-border)',
                    backgroundColor: 'var(--theme-box-bg)',
                    color: 'var(--theme-text)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  title={`Open ${b.book} to see exact verses with updates`}
                >
                  <BookOpen size={13} color="#38bdf8" />
                  <span>
                    {b.book}: {b.unreadCount} unread in {b.verseCount} {b.verseCount === 1 ? 'verse' : 'verses'}
                  </span>
                  <ChevronRight size={13} color="#38bdf8" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filter Pills */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.45rem',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
          {(
            [
              { id: 'all', label: `All (${combinedHistory.length}/30)` },
              { id: 'comments', label: `Comments (${commentsHistory.length}/20)` },
              { id: 'approvals', label: `Approvals (${approvalsHistory.length}/10)` }
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                style={{
                  padding: '0.4rem 0.8rem',
                  borderRadius: '9999px',
                  border: active ? '1px solid #3b82f6' : '1px solid var(--theme-border)',
                  backgroundColor: active ? 'rgba(59, 130, 246, 0.16)' : 'var(--theme-card-bg)',
                  color: active ? '#60a5fa' : 'var(--theme-text-muted)',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <span style={{ fontSize: '0.75rem', color: 'var(--theme-text-muted)' }}>
          Active Book: <strong style={{ color: 'var(--theme-text)' }}>{currentBook}</strong>
        </span>
      </div>

      {/* History List */}
      <div
        style={{
          backgroundColor: 'var(--theme-card-bg)',
          border: '1px solid var(--theme-border)',
          borderRadius: '0.75rem',
          overflow: 'hidden'
        }}
      >
        {displayedEvents.length === 0 ? (
          <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--theme-text-muted)', fontSize: '0.875rem' }}>
            No recent comments or approvals match your roles yet. New updates from your team will appear here automatically.
          </div>
        ) : (
          displayedEvents.map((ev, idx) => {
            const unread = isEventUnread(ev, threadsById, userNotifState);
            const isApproval = ev.eventType === 'approval';
            const discLabel = getNotificationDisciplineLabel(ev.discipline);
            return (
              <button
                key={ev.id}
                type="button"
                onClick={() =>
                  onNavigateToTarget({
                    book: ev.book,
                    chapter: ev.chapter,
                    verseNumber: ev.verseNumber,
                    verse: ev.verse,
                    discipline: ev.discipline
                  })
                }
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.75rem',
                  padding: '0.85rem 1.1rem',
                  textAlign: 'left',
                  background: unread ? 'rgba(56, 189, 248, 0.06)' : 'transparent',
                  border: 'none',
                  borderTop: idx > 0 ? '1px solid var(--theme-border)' : 'none',
                  cursor: 'pointer',
                  color: 'inherit'
                }}
              >
                <div
                  style={{
                    width: '2rem',
                    height: '2rem',
                    borderRadius: '0.5rem',
                    backgroundColor: isApproval
                      ? 'rgba(16, 185, 129, 0.14)'
                      : 'rgba(59, 130, 246, 0.14)',
                    color: isApproval ? '#10b981' : '#60a5fa',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                    marginTop: '0.1rem'
                  }}
                >
                  {isApproval ? <CheckCircle2 size={16} /> : <MessageSquare size={16} />}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.4rem',
                      marginBottom: '0.2rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '0.8125rem', color: 'var(--theme-text)' }}>
                        {ev.authorName}
                      </strong>
                      <span
                        style={{
                          fontSize: '0.6875rem',
                          fontWeight: 600,
                          color: '#38bdf8',
                          backgroundColor: 'rgba(56, 189, 248, 0.12)',
                          padding: '0.1rem 0.45rem',
                          borderRadius: '0.3rem'
                        }}
                      >
                        {ev.verse || `${ev.book} ${ev.chapter}:${ev.verseNumber}`} · {discLabel}
                      </span>
                      {unread && (
                        <span
                          style={{
                            fontSize: '0.625rem',
                            fontWeight: 800,
                            color: '#ffffff',
                            backgroundColor: '#2563eb',
                            padding: '0.08rem 0.4rem',
                            borderRadius: '9999px'
                          }}
                        >
                          UNREAD
                        </span>
                      )}
                    </div>

                    <span style={{ fontSize: '0.6875rem', color: 'var(--theme-text-muted)' }}>
                      {formatRelativeNotificationTime(ev.createdAt)}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: 0,
                      fontSize: '0.8125rem',
                      color: unread ? 'var(--theme-text)' : 'var(--theme-text-muted)',
                      lineHeight: 1.45,
                      wordBreak: 'break-word'
                    }}
                  >
                    {ev.preview}
                  </p>
                </div>

                <ChevronRight size={16} color="var(--theme-text-muted)" style={{ flexShrink: 0, marginTop: '0.35rem' }} />
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};
