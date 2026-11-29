import { api, API_URL, getOrgId } from '@/shared/api/client';
import { ENDPOINTS } from '@/shared/api/endpoints';
import { supabase } from '@/shared/lib/supabaseClient';

/** A collections-sweep draft as sent back to the server. */
export interface SweepDraftPayload {
  id: string;
  invoiceId?: string;
  customerId?: string | null;
  customerName?: string;
  subject?: string;
  message: string;
  /** The agent's text before the user edited it. */
  original?: { subject?: string; message: string };
  /** Memory ids that personalized this draft (from the server). */
  personalizedWith?: string[];
  /** Time from the draft being shown to the user's decision. */
  latencyMs?: number;
}

export type FeedbackSubject = 'collection_draft' | 'action' | 'answer' | 'insight' | 'skill_plan';
export type FeedbackDecision = 'approved' | 'edited' | 'rejected' | 'dismissed';

export interface FeedbackEvent {
  subjectType: FeedbackSubject;
  decision: FeedbackDecision;
  subjectId?: string;
  original?: unknown;
  final?: unknown;
  customerId?: string | null;
  customerName?: string;
  traceId?: string;
  conversationId?: string | null;
  latencyMs?: number;
  metadata?: Record<string, unknown>;
}

export interface AgentMemory {
  id: string;
  kind: 'episodic' | 'semantic' | 'procedural';
  scope_type: 'org' | 'user' | 'customer' | 'vendor';
  scope_id: string | null;
  content: string;
  salience: number;
  source: string;
  created_at: string;
  updated_at: string;
  last_used_at: string | null;
}

export const aiService = {
  // Simple one-shot chat (non-streaming fallback)
  chat: (query: string, persona?: string) =>
    api.post(ENDPOINTS.AI_CHAT, { query, persona }),

  // Fetch live workspace data for a domain (invoices / payments / expenses / compliance)
  getWorkspace: (domain: string, view?: string) =>
    api.get(
      view
        ? `${ENDPOINTS.AI_WORKSPACE(domain)}?view=${encodeURIComponent(view)}`
        : ENDPOINTS.AI_WORKSPACE(domain)
    ),

  /**
   * Stream an AI response token-by-token via Server-Sent Events.
   *
   * Yields:
   *   { type: 'token',    text: string }
   *   { type: 'gen_ui',   component: string, data: any }
   *   { type: 'complete', text, data, workspace, usage }
   *   { type: 'error',    message: string }
   *
   * Pass an AbortSignal to cancel mid-stream (e.g. user sends a new message).
   */
  async *chatStream(
    payload: {
      query: string;
      businessType?: string;
      history?: { role: string; parts: { text: string }[] }[];
      conversationId?: string | null;
      persona?: string;
    },
    signal?: AbortSignal
  ): AsyncGenerator<{ type: string; [key: string]: any }> {
    await api.wait();

    let token: string | null = null;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      token = session?.access_token ?? null;
    } catch { /* ignore */ }

    const organizationId = getOrgId();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(organizationId ? { 'X-Organization-ID': organizationId } : {}),
    };

    const response = await fetch(`${API_URL}${ENDPOINTS.AI_CHAT_STREAM}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal,
    });

    // The backend answers with plain JSON (not SSE) before streaming starts:
    // quota exhausted (200 + is_limit_reached) or a pre-stream error (4xx/5xx).
    // Surface those as a normal event so the chat never ends silently.
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !response.body || !contentType.includes('text/event-stream')) {
      const raw = await response.text().catch(() => '');
      let body: any = null;
      try { body = raw ? JSON.parse(raw) : null; } catch { /* not JSON */ }

      if (response.ok && body?.is_limit_reached) {
        yield { type: 'complete', text: body.text, provider: body.provider, isLimitReached: true };
      } else if (response.ok && typeof body?.text === 'string') {
        yield { type: 'complete', ...body };
      } else {
        yield { type: 'error', message: body?.error || body?.message || raw || 'Something went wrong. Please try again.' };
      }
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    // Wrap reader.read() with a per-chunk timeout so a background-throttled tab
    // doesn't leave the stream hanging silently forever. If no bytes arrive within
    // CHUNK_TIMEOUT_MS we abort and yield a timeout event so the caller can recover.
    const CHUNK_TIMEOUT_MS = 30_000;

    const readWithTimeout = (): Promise<ReadableStreamReadResult<Uint8Array>> =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new DOMException('Stream chunk timeout', 'TimeoutError')),
          CHUNK_TIMEOUT_MS,
        );
        reader.read().then(
          (result) => { clearTimeout(timer); resolve(result); },
          (err)    => { clearTimeout(timer); reject(err); },
        );
      });

    try {
      while (true) {
        let value: Uint8Array | undefined;
        let done: boolean;

        try {
          ({ value, done } = await readWithTimeout());
        } catch (err: any) {
          if (err?.name === 'TimeoutError') {
            yield { type: 'error', message: 'stream_timeout' };
          }
          break;
        }

        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (line.startsWith(': ')) {
            // SSE comment — backend heartbeat; let the caller reset its watchdog
            yield { type: 'heartbeat' };
          } else if (line.startsWith('data: ')) {
            const jsonStr = line.slice(6).trim();
            if (!jsonStr) continue;
            try { yield JSON.parse(jsonStr); } catch { /* malformed chunk */ }
          }
        }
      }
    } finally {
      reader.cancel().catch(() => {});
    }
  },

  // Used by dataService for AI-powered form filling
  magicFill: (text: string) => api.post(ENDPOINTS.AI_MAGIC_FILL, { text }),

  // Execute a previewed AI mutation only after the user approves it.
  executeAction: (action: { type: string; data: Record<string, any> }) =>
    api.post<{ success: boolean; action: string; result: any }>(
      ENDPOINTS.AI_ACTION_EXECUTE,
      { action, approved: true },
    ),

  // Send the collections-sweep drafts the user approved. The backend
  // re-validates each invoice before emailing; results are per draft.
  // `original` (the agent's text before the user's edits) and the drafts the
  // user left unselected (`rejected`) feed approval-feedback learning.
  sendCollectionSweep: (
    drafts: SweepDraftPayload[],
    traceId?: string,
    rejected: SweepDraftPayload[] = [],
  ) =>
    api.post<{
      success: boolean;
      sentCount: number;
      failedCount: number;
      results: { draftId: string | null; invoiceId: string | null; status: 'sent' | 'failed'; error?: string }[];
    }>(ENDPOINTS.AI_COLLECTIONS_SWEEP_SEND, {
      approved: true,
      traceId,
      drafts: drafts.map((d) => ({
        id: d.id,
        invoiceId: d.invoiceId,
        subject: d.subject,
        message: d.message,
        original: d.original,
        personalizedWith: d.personalizedWith,
        latencyMs: d.latencyMs,
      })),
      rejected: rejected.map((d) => ({
        id: d.id,
        invoiceId: d.invoiceId,
        customerId: d.customerId,
        customerName: d.customerName,
        subject: d.subject,
        message: d.message,
        personalizedWith: d.personalizedWith,
        latencyMs: d.latencyMs,
      })),
    }),

  // Record a decision the server cannot see (reject / dismiss). Best effort:
  // feedback must never break the UI, so failures are swallowed.
  recordFeedback: (event: FeedbackEvent) =>
    api.post<{ id: string | null; decision: string; editDistance: number | null }>(ENDPOINTS.AI_FEEDBACK, event)
      .catch((err) => { console.warn('[AI feedback] not recorded:', err?.message || err); return null; }),

  // What the agent remembers about this business (user control over memory).
  listMemories: () => api.get<AgentMemory[]>(ENDPOINTS.AI_MEMORIES),
  forgetMemory: (id: string) => api.delete<{ success: boolean; id: string }>(ENDPOINTS.AI_MEMORY(id)),

  // Used by dataService for financial insights
  getInsights: (persona?: string) =>
    api.get(persona ? `${ENDPOINTS.AI_INSIGHTS}?persona=${persona}` : ENDPOINTS.AI_INSIGHTS),

  // Used by dataService / VoiceAssistant for command processing
  sendCommand: (command: string) => api.post(ENDPOINTS.AI_COMMAND, { command }),

  // Used by dataService for invoice settlement offers
  generateSettlementOffer: (invoiceId: string) =>
    api.post(ENDPOINTS.AI_SETTLEMENT, { invoiceId }),

  // Used by dataService for PDF-to-base64 conversion before AI audit
  blobToBase64: (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        resolve(result.includes(',') ? result.split(',')[1] : result);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    }),
};
