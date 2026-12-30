/**
 * Shared date formatters used across UI tables, modals, invoices, quotations and PDFs.
 * Always renders dates as DD/MM/YYYY (Day/Month/Year).
 */
export function formatDateDMY(d, fallback = '—') {
  if (!d) return fallback;
  try {
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) {
      const [y, m, day] = d.trim().split('-');
      return `${day}/${m}/${y}`;
    }
    const date = new Date(d);
    if (isNaN(date.getTime())) return fallback;
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${day}/${m}/${y}`;
  } catch {
    return fallback;
  }
}

export function formatDateTimeDMY(d, fallback = '—') {
  if (!d) return fallback;
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return fallback;
    return `${formatDateDMY(date, fallback)}, ${date.toLocaleTimeString()}`;
  } catch {
    return fallback;
  }
}

export function formatDateYMD(d, fallback = '—') {
  return formatDateDMY(d, fallback);
}