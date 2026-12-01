const dtf = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeStyle: 'short' });
const df = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium' });

export const formatDateTime = (d?: string | Date | null) => (d ? dtf.format(new Date(d)) : '—');
export const formatDate = (d?: string | Date | null) => (d ? df.format(new Date(d)) : '—');

export function timeAgo(d: string | Date): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const days = Math.round(h / 24);
  return days < 30 ? `${days} day${days === 1 ? '' : 's'} ago` : formatDate(d);
}

export const formatHours = (h: number | null | undefined) => {
  if (h === null || h === undefined) return '—';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1)} hr`;
  return `${(h / 24).toFixed(1)} days`;
};

export const locationText = (r: { building: { name: string } | null; floor: { name: string } | null; room: { name: string } | null }) =>
  [r.building?.name, r.floor?.name, r.room?.name].filter(Boolean).join(' › ');

/** Server notification links are absolute URLs; the SPA needs the in-app path. */
export function toAppPath(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    const u = new URL(link, window.location.origin);
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return null;
  }
}

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
