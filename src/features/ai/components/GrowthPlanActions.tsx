import { useState } from 'react';
import { ListChecks } from 'lucide-react';
import { AIActionApprovalCard } from './AIActionApprovalCard';
import { aiService } from '@/shared/services/aiService';
import { recordDraftApproval } from './draftFeedback';

export interface GrowthProposedAction {
  id: string;
  type: 'send_customer_checkin' | 'setup_recurring_invoice' | 'send_reminder';
  label: string;
  reason: string;
  data: Record<string, any>;
}

interface Props {
  actions: GrowthProposedAction[];
  traceId?: string;
  flow?: string;
  compact?: boolean;
}

/**
 * The growth plan's proposed actions. Each one is previewed in its own
 * approval card; nothing is sent or saved until the user approves that card.
 */
export function GrowthPlanActions({ actions, traceId, flow = 'growth_plan', compact = false }: Props) {
  const [results, setResults] = useState<Record<string, { status: 'done' | 'rejected'; result?: any }>>({});
  const decided = Object.keys(results).length;

  return (
    <div className="mt-3 space-y-3">
      {!compact && <div className="flex items-center gap-2 px-1">
        <ListChecks size={12} className="text-primary" />
        <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
          Proposed actions · {decided}/{actions.length} decided
        </span>
      </div>}
      {actions.map((action) => {
        const state = results[action.id];
        return (
          <div key={action.id} className="space-y-1.5">
            <div className="px-1">
              <div className="text-[12.5px] font-semibold text-gray-800">{action.label}</div>
              <div className="text-[11.5px] text-gray-500">Why: {action.reason}</div>
            </div>
            {state?.status === 'rejected' ? (
              <div className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-2.5 text-[12px] text-gray-400">
                Skipped. Nothing was sent or saved.
              </div>
            ) : (
              <AIActionApprovalCard
                action={{
                  type: action.type,
                  args: action.data,
                  result: state?.result,
                  status: state?.status === 'done' ? 'done' : 'pending',
                }}
                onApprove={async (approved) => {
                  // `approved.args` carries the owner's edits, if any: that is what is sent.
                  const data = approved.args || action.data;
                  const response = await aiService.executeAction({ type: action.type, data });
                  setResults((prev) => ({ ...prev, [action.id]: { status: 'done', result: response.result } }));
                  void recordDraftApproval({ type: action.type, args: action.data }, { type: action.type, args: data }, traceId, { flow, proposalId: action.id });
                }}
                onReject={() => {
                  setResults((prev) => ({ ...prev, [action.id]: { status: 'rejected' } }));
                  void aiService.recordFeedback({
                    subjectType: 'action',
                    decision: 'rejected',
                    subjectId: action.type,
                    original: action.data,
                    traceId,
                    metadata: { flow, proposalId: action.id },
                  });
                }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
