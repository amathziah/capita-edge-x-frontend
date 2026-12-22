import { aiService } from '@/shared/services/aiService';

type DraftAction = { type: string; args?: Record<string, any> };

const EMAIL_TYPES = new Set(['send_reminder', 'send_customer_checkin']);

/**
 * Record an approved email draft with the AI's original text and the text the
 * owner actually sent. The server measures the edit distance and decides
 * "approved" vs "edited"; edited payment reminders become per-customer
 * preferences the agent recalls next time. Best effort: never blocks the UI.
 */
export function recordDraftApproval(original: DraftAction, approved: DraftAction, traceId?: string, metadata: Record<string, any> = {}) {
  const before = original.args || {};
  const after = approved.args || {};
  if (!EMAIL_TYPES.has(approved.type) || typeof before.message !== 'string') return Promise.resolve(null);
  const edited = before.subject !== after.subject || before.message !== after.message;
  return aiService.recordFeedback({
    subjectType: approved.type === 'send_reminder' ? 'collection_draft' : 'action',
    decision: edited ? 'edited' : 'approved',
    subjectId: before.invoiceNumber || approved.type,
    original: { subject: before.subject, message: before.message, customerName: before.customerName },
    final: { subject: after.subject, message: after.message },
    customerId: before.customerId,
    customerName: before.customerName,
    traceId,
    metadata: { ...metadata, actionType: approved.type },
  });
}
