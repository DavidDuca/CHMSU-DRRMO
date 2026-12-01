export interface RosterRow { studentId: string; email?: string; fullName?: string }
export interface RosterParse { rows: RosterRow[]; errors: string[] }

/**
 * Parses pasted CSV/tab-separated roster lines: "studentId[,email[,full name]]".
 * A header row (starting with "student") is skipped. Invalid lines are reported, never silently dropped.
 */
export function parseRoster(text: string): RosterParse {
  const rows: RosterRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const parts = line.split(/[,\t;]/).map((p) => p.trim());
    if (i === 0 && /^student/i.test(parts[0])) return;
    const id = (parts[0] ?? '').toUpperCase();
    if (!/^[A-Z0-9-]{4,20}$/.test(id)) { errors.push(`Line ${i + 1}: "${parts[0] ?? ''}" is not a valid Student ID`); return; }
    if (seen.has(id)) { errors.push(`Line ${i + 1}: duplicate Student ID ${id}`); return; }
    const email = parts[1] || undefined;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { errors.push(`Line ${i + 1}: "${email}" is not a valid email`); return; }
    seen.add(id);
    rows.push({ studentId: id, ...(email ? { email } : {}), ...(parts[2] ? { fullName: parts.slice(2).join(' ') } : {}) });
  });
  if (rows.length > 5000) errors.push('The roster has more than 5000 rows. Split it into smaller files.');
  return { rows, errors };
}
