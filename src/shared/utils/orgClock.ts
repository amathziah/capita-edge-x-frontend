/**
 * The organization's data clock and currency, as the API reports them
 * (X-Data-As-Of, X-Org-Currency on every authenticated response).
 *
 * A demo organization seeded from a historical dataset reads its data "as of"
 * the dataset's last day; everyone else runs on the real clock.
 */
let asOf: string | null = null;
let currency: string | null = null;

export function syncOrgClockFromHeaders(headers: Headers) {
  const a = headers.get('X-Data-As-Of');
  const c = headers.get('X-Org-Currency');
  // Only a response that carries the currency header was org-scoped, so only it can clear asOf.
  if (c) {
    currency = /^[A-Z]{3}$/.test(c) ? c : currency;
    asOf = a && /^\d{4}-\d{2}-\d{2}$/.test(a) ? a : null;
  }
}

/** YYYY-MM-DD when the org reads its data as of a past day, else null. */
export const dataAsOf = () => asOf;
export const orgCurrency = () => currency || 'INR';

/** "Now" for date maths over org data (end of the as-of day, or the real time). */
export function appNow(): Date {
  return asOf ? new Date(`${asOf}T12:30:00.000Z`) : new Date();
}
