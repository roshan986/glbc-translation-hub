/**
 * Generates dynamic wa.me link with contextual message matching the active verse state
 * and deep-links directly to the exact verse card in the web app.
 */
export function generateWhatsAppLink(
  phone: string,
  verseRef: string,
  book: string,
  status: string,
  roleNeeded: string,
  recipientName: string,
  chapter?: number
): string {
  const cleanPhone = phone.replace(/[^0-9]/g, '');
  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://glbc-hub.vercel.app';

  // Extract chapter from verseRef if not passed directly (e.g. "Rom 1:5" -> 1)
  let chap = chapter;
  if (!chap) {
    const m = verseRef.match(/(\d+):/);
    if (m) chap = parseInt(m[1], 10);
  }

  const deepLink = `${baseUrl}?book=${encodeURIComponent(book)}${chap ? `&chapter=${chap}` : ''}&verse=${encodeURIComponent(verseRef)}`;

  const message = `Hello ${recipientName}! 🙏
GLBC Translation Update:
📖 Book: ${book}
📍 Verse: ${verseRef}
🏷️ Current Status: ${status}
⚡ Action needed: ${roleNeeded}

👉 Review & Approve directly in GLBC Hub:
${deepLink}`;

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}
