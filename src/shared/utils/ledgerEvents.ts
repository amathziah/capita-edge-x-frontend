/**
 * "Your books changed": fired by the API client after any successful write to
 * the ledger (invoices, payments, customers, expenses, products, compliance) or
 * an approved AI action. Views built from the ledger (Today's plan, Company
 * Brain, AI team, weekly report, overview) listen and reload quietly.
 *
 * Also relayed across browser tabs with BroadcastChannel, so editing an
 * invoice in one tab refreshes a Control Room open in another.
 */
export type LedgerChange = { endpoint: string; method: string; at: number };

const EVENT = 'capita:ledger-changed';
const WRITE_PATHS = /^\/(invoices|payments|customers|expenses|products|compliance|recurring|ai\/actions\/execute)(\/|\?|$)/;
const channel: BroadcastChannel | null = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('capita-ledger') : null;

export function isLedgerWrite(endpoint: string, method = 'GET') {
  return method.toUpperCase() !== 'GET' && WRITE_PATHS.test(endpoint);
}

export function emitLedgerChange(endpoint: string, method: string) {
  const detail: LedgerChange = { endpoint, method: method.toUpperCase(), at: Date.now() };
  window.dispatchEvent(new CustomEvent<LedgerChange>(EVENT, { detail }));
  try { channel?.postMessage(detail); } catch { /* tab relay is best effort */ }
}

/** Subscribe; returns an unsubscribe function. */
export function onLedgerChange(listener: (change: LedgerChange) => void) {
  const local = (e: Event) => listener((e as CustomEvent<LedgerChange>).detail);
  const remote = (e: MessageEvent<LedgerChange>) => e.data?.endpoint && listener(e.data);
  window.addEventListener(EVENT, local);
  channel?.addEventListener('message', remote);
  return () => {
    window.removeEventListener(EVENT, local);
    channel?.removeEventListener('message', remote);
  };
}
