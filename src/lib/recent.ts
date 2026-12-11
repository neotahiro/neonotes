/** The notes that were changed most recently, for the start screen. Folders are left out. */
export function recentNotes<T extends { kind: string; updatedAt: number; createdAt: number }>(nodes: T[], limit = 6): T[] {
  return nodes
    .filter((n) => n.kind === "doc")
    .sort((a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt)
    .slice(0, limit);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const DAY = 24 * 60 * 60 * 1000;

/** "Just now", "5 min ago", "2 hours ago", "Yesterday", "3 days ago", or a date for anything older than a week. */
export function timeAgo(then: number, now: number): string {
  const diff = now - then;
  if (diff < 45 * 1000) return "Just now"; // also covers a clock that is slightly off
  const minutes = Math.round(diff / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  const hours = Math.round(diff / 3600000);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;

  // Older than a day: count calendar days, so 11 pm yesterday reads "Yesterday" even at 1 am.
  const a = new Date(then);
  const b = new Date(now);
  const days = Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / DAY);
  if (days <= 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  const date = `${a.getDate()} ${MONTHS[a.getMonth()]}`;
  return a.getFullYear() === b.getFullYear() ? date : `${date} ${a.getFullYear()}`;
}
