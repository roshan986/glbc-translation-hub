/**
 * reporting.ts
 * Pure reporting utilities for Coordinator Analytics.
 * No dependency on api.ts or firestoreService — safe to import in any analytics view.
 */
import type { BookAnalytics } from '../types';

/**
 * Generates formatted text summary for coordinator weekly WhatsApp broadcast.
 * Extracted from api.ts so analytics views have no runtime dependency on the
 * legacy Google Sheets API layer (CAR-01).
 */
export function generateWeeklySummaryText(book: string, analytics: BookAnalytics): string {
  const { total, completed, completionRate, stages, bottlenecks } = analytics;
  const underReviewTotal = stages.underReview + stages.awaitingReview;

  return `📊 *GLBC Translation — Weekly Progress Report*
📖 *Book: ${book}*
━━━━━━━━━━━━━━━━━━━━━━
✅ *Completed (Done):* ${completed} / ${total} verses (${completionRate}%)
⏳ *Under Review:* ${underReviewTotal} verses
🤝 *Awaiting Committee:* ${stages.awaitingCommittee} verses
✍️ *Needs Final Sign-Off:* ${stages.needsFinal} verses
📝 *Not Started:* ${stages.notStarted} verses

⚠️ *Current Reviewer Bottlenecks:*
• Orthographic: ${bottlenecks.orthographic} pending
• Style & Language: ${bottlenecks.style} pending
• Technical: ${bottlenecks.technical} pending
• Theological: ${bottlenecks.theological} pending

━━━━━━━━━━━━━━━━━━━━━━
🌐 *Review directly on the Web App:*
${typeof window !== 'undefined' ? window.location.origin : 'https://glbc-hub.vercel.app'}?book=${encodeURIComponent(book)}`;
}
