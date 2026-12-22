import { useEffect, useRef } from 'react';
import { onLedgerChange, type LedgerChange } from '@/shared/utils/ledgerEvents';

/**
 * Re-run `reload` (debounced) whenever the books change. `ignore` skips
 * changes a view made itself (Today's plan already tracks its own approvals).
 */
export function useLedgerRefresh(reload: () => void, { delayMs = 700, ignore }: { delayMs?: number; ignore?: (c: LedgerChange) => boolean } = {}) {
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  const ignoreRef = useRef(ignore);
  ignoreRef.current = ignore;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const off = onLedgerChange((change) => {
      if (ignoreRef.current?.(change)) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => reloadRef.current(), delayMs);
    });
    return () => { off(); if (timer) clearTimeout(timer); };
  }, [delayMs]);
}
