import { orgCurrency } from './orgClock';

/**
 * Money in the organization's currency. INR uses Indian grouping and L/Cr
 * (₹17,70,000 · ₹17.7 L · ₹1.2 Cr); other currencies use standard grouping
 * and K/M (£12,345 · £12.3K · £1.2M). Names kept for existing callers.
 */
const symbolOf = (code: string) => {
  try {
    const part = new Intl.NumberFormat('en-GB', { style: 'currency', currency: code }).formatToParts(0).find(p => p.type === 'currency');
    return part?.value || `${code} `;
  } catch {
    return `${code} `;
  }
};

export const inr = (n?: number | null) => {
  if (n === null || n === undefined) return '—';
  const code = orgCurrency();
  const v = Math.round(Number(n) || 0);
  return `${symbolOf(code)}${v.toLocaleString(code === 'INR' ? 'en-IN' : 'en-GB')}`;
};

export const inrCompact = (n?: number | null) => {
  if (n === null || n === undefined) return '—';
  const code = orgCurrency();
  const sym = symbolOf(code);
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  const trim = (x: number, d = 2) => x.toFixed(d).replace(/\.?0+$/, '');
  if (code === 'INR') {
    if (abs >= 1e7) return `${sign}${sym}${trim(abs / 1e7, abs >= 1e9 ? 0 : 2)} Cr`;
    if (abs >= 1e5) return `${sign}${sym}${trim(abs / 1e5)} L`;
    return `${sign}${sym}${Math.round(abs).toLocaleString('en-IN')}`;
  }
  if (abs >= 1e6) return `${sign}${sym}${trim(abs / 1e6)}M`;
  if (abs >= 1e4) return `${sign}${sym}${trim(abs / 1e3, 1)}K`;
  return `${sign}${sym}${Math.round(abs).toLocaleString('en-GB')}`;
};
