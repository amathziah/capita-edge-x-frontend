import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  XCircle,
  UserPlus,
  FileText,
  Bell,
  Loader2,
  AlertTriangle,
  ChevronRight,
  Sparkles,
  Pencil,
  Eye,
  Mail,
  Repeat,
} from 'lucide-react';
import { InvoiceDocumentPreview } from '../../invoices/components/InvoiceDocumentPreview';

// ─── Types ────────────────────────────────────────────────────────────────────

type ActionType = 'create_customer' | 'create_invoice_draft' | 'send_reminder' | 'send_customer_checkin' | 'setup_recurring_invoice';

interface ActionPayload {
  type: ActionType;
  args: Record<string, any>;   // What the AI is about to do
  result?: Record<string, any>; // What already happened (post-execution)
  status?: 'pending' | 'done' | 'error'; // 'pending' = needs approval, 'done' = already executed
}

interface AIActionApprovalCardProps {
  action: ActionPayload;
  onApprove: (action: ActionPayload) => void | Promise<void>;
  onReject: (action: ActionPayload) => void;
  onEdit?: (invoice: any) => void; // Callback to open invoice editor
}

// ─── Config per action type ────────────────────────────────────────────────────

const ACTION_CONFIG: Record<ActionType, {
  icon: React.ElementType;
  label: string;
  description: string;
  accent: string;
  accentBg: string;
  accentBorder: string;
}> = {
  create_customer: {
    icon: UserPlus,
    label: 'Create Customer',
    description: 'The AI wants to add a new customer record to your CRM.',
    accent: '#3B82F6',
    accentBg: 'rgba(59,130,246,0.08)',
    accentBorder: 'rgba(59,130,246,0.2)',
  },
  create_invoice_draft: {
    icon: FileText,
    label: 'Draft Invoice',
    description: 'The AI wants to create a draft invoice in your system.',
    accent: '#14B8B8',
    accentBg: 'rgba(20,184,184,0.08)',
    accentBorder: 'rgba(20,184,184,0.2)',
  },
  send_reminder: {
    icon: Bell,
    label: 'Send Reminder',
    description: 'The AI wants to queue a collection reminder email.',
    accent: '#F59E0B',
    accentBg: 'rgba(245,158,11,0.08)',
    accentBorder: 'rgba(245,158,11,0.2)',
  },
  send_customer_checkin: {
    icon: Mail,
    label: 'Customer Outreach',
    description: 'The AI wants to email this customer to retain or grow the account.',
    accent: '#8B5CF6',
    accentBg: 'rgba(139,92,246,0.08)',
    accentBorder: 'rgba(139,92,246,0.2)',
  },
  setup_recurring_invoice: {
    icon: Repeat,
    label: 'Recurring Billing',
    description: 'The AI wants to save a recurring invoice schedule (auto-send off).',
    accent: '#10B981',
    accentBg: 'rgba(16,185,129,0.08)',
    accentBorder: 'rgba(16,185,129,0.2)',
  },
};

const APPROVE_LABEL: Partial<Record<ActionType, string>> = {
  send_reminder: 'Approve & Send',
  send_customer_checkin: 'Approve & Send',
  setup_recurring_invoice: 'Approve & Save',
};

const OUTREACH_LABEL: Record<string, string> = {
  checkin: 'Check-in',
  winback: 'Win-back',
  service_recovery: 'Service recovery',
  expansion: 'Expansion offer',
};

// ─── Field renderers ─────────────────────────────────────────────────────────

function DataRow({ label, value }: { label: string; value: any }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div className="flex items-start justify-between gap-3 py-2.5 border-b border-gray-50 last:border-0">
      <span className="text-[11.5px] font-medium text-gray-400 shrink-0 pt-px">{label}</span>
      <span className="text-[12.5px] font-semibold text-gray-800 text-right min-w-0 break-words">
        {String(value)}
      </span>
    </div>
  );
}

function ActionPreview({ type, args, result }: {
  type: ActionType;
  args?: Record<string, any>;
  result?: Record<string, any>;
}) {
  // Normalize: backend returns result (DB response), not original args.
  // We read from result first, falling back to args if provided.
  const a = args || {};
  const r = result || {};

  if (type === 'create_customer') {
    const name    = r.customer?.name    || a.name;
    const email   = r.customer?.email   || a.email;
    const phone   = r.customer?.phone   || a.phone;
    const address = r.customer?.address || a.address;
    return (
      <>
        <DataRow label="Name"    value={name} />
        <DataRow label="Email"   value={email} />
        <DataRow label="Phone"   value={phone} />
        <DataRow label="Address" value={address} />
        {r.customer?.id && <DataRow label="ID" value={r.customer.id} />}
      </>
    );
  }
  if (type === 'create_invoice_draft') {
    const customer = r.invoice?.buyer?.name || a.customerName || a.customerId;
    const amount   = r.invoice?.total       || a.amount;
    const desc     = r.invoice?.items?.[0]?.description || a.description;
    const invNum   = r.invoice?.invoiceNumber;
    return (
      <>
        <DataRow label="Customer"    value={customer} />
        <DataRow label="Amount"      value={amount ? `₹${Number(amount).toLocaleString('en-IN')}` : undefined} />
        <DataRow label="Description" value={desc} />
        {invNum && <DataRow label="Invoice #" value={invNum} />}
        <DataRow label="Status"      value="Draft" />
      </>
    );
  }
  if (type === 'send_reminder') {
    const customer = a.customerName || r.customerName;
    const invNum   = a.invoiceNumber || r.invoiceNumber;
    return (
      <>
        <DataRow label="Customer"  value={customer} />
        <DataRow label="Invoice #" value={invNum} />
        <DataRow label="To"        value={a.recipientEmail || 'Email on the invoice'} />
        <DataRow label="Amount due" value={a.amount !== undefined && a.amount !== null ? `₹${Number(a.amount).toLocaleString('en-IN')}` : undefined} />
        <DataRow label="Subject"   value={a.subject} />
        {a.message && (
          <div className="py-2.5">
            <div className="text-[11.5px] font-medium text-gray-400 mb-1">Message</div>
            <div className="whitespace-pre-line rounded-lg bg-gray-50 px-3 py-2 text-[12px] leading-[1.55] text-gray-700">{a.message}</div>
          </div>
        )}
      </>
    );
  }
  if (type === 'send_customer_checkin') {
    return (
      <>
        <DataRow label="Customer" value={a.customerName} />
        <DataRow label="Type"     value={OUTREACH_LABEL[a.kind] || a.kind} />
        <DataRow label="Channel"  value="Email (address on file)" />
        <DataRow label="Subject"  value={a.subject} />
        {a.message && (
          <div className="py-2.5">
            <div className="text-[11.5px] font-medium text-gray-400 mb-1">Message</div>
            <div className="whitespace-pre-line rounded-lg bg-gray-50 px-3 py-2 text-[12px] leading-[1.55] text-gray-700">{a.message}</div>
          </div>
        )}
      </>
    );
  }
  if (type === 'setup_recurring_invoice') {
    return (
      <>
        <DataRow label="Customer"   value={a.customerName} />
        <DataRow label="Frequency"  value={a.frequency} />
        <DataRow label="Amount"     value={a.amount ? `₹${Number(a.amount).toLocaleString('en-IN')}` : undefined} />
        <DataRow label="First date" value={a.nextDueDate} />
        <DataRow label="Auto-send"  value="Off: nothing is invoiced or emailed automatically" />
      </>
    );
  }
  return null;
}

// ─── Mapping Helpers for Document Preview ─────────────────────────────────────

function mapInvoiceForPreview(inv: any) {
  const org = inv.organization || {};

  // Prioritize business_name > owner_name > org.name for white-labeling
  const sellerName =
    org.business_name ||
    org.businessName ||
    org.owner_name ||
    org.name ||
    'Your Business';
  const sellerAddress = org.address || undefined;

  return {
    invoiceNumber: inv.invoiceNumber,
    date: inv.date,
    dueDate: inv.dueDate,
    fromName: sellerName,
    fromAddress: sellerAddress,
    fromGstin: org.gstin,
    customerName: inv.buyer?.name,
    customerEmail: inv.buyer?.email,
    customerAddress: inv.buyer?.address,
    isGstRegistered: !!org.gstin,
    upiId: org.upi_id,
    bankName: org.bank_name,
    accountNumber: org.bank_account_number,
    ifscCode: org.bank_ifsc,
    items: (inv.items || []).map((it: any) => ({
      description: it.description,
      quantity: it.quantity,
      price: it.price,
    })),
  };
}

function getCalcResult(inv: any) {
  const total = Number(inv.total || 0);
  return {
    subtotal: String(total),
    total_tax: "0",
    total_discount: "0",
    grand_total: String(total),
    payable_amount: String(total),
    tds_amount: "0",
    shipping_charges: "0",
  };
}

// ─── Success State ────────────────────────────────────────────────────────────

function SuccessState({ type, result, config }: {
  type: ActionType;
  result: Record<string, any>;
  config: typeof ACTION_CONFIG[ActionType];
}) {
  const Icon = config.icon;
  const messages: Record<ActionType, string> = {
    create_customer: `Customer "${result?.customer?.name || 'New Customer'}" has been added to your CRM.`,
    create_invoice_draft: `Draft invoice ${result?.invoice?.invoiceNumber || ''} has been created successfully.`,
    send_reminder: result?.message || 'Collection reminder has been queued.',
    send_customer_checkin: result?.message || 'Email sent.',
    setup_recurring_invoice: result?.message || 'Recurring schedule saved.',
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center gap-4 py-6 px-4 text-center"
    >
      {/* Animated Success Badge */}
      <motion.div
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', damping: 12, stiffness: 200, delay: 0.1 }}
        className="relative flex h-16 w-16 items-center justify-center rounded-2xl"
        style={{ background: config.accentBg, border: `1.5px solid ${config.accentBorder}` }}
      >
        <Icon size={28} style={{ color: config.accent }} strokeWidth={1.8} />
        <motion.div
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.3, type: 'spring', damping: 12 }}
          className="absolute -right-2 -bottom-2 flex h-7 w-7 items-center justify-center rounded-full bg-green-500 shadow-lg shadow-green-200"
        >
          <CheckCircle2 size={16} className="text-white" strokeWidth={2.5} />
        </motion.div>
      </motion.div>

      <div>
        <div className="text-[15px] font-bold text-gray-900">Success!</div>
        <p className="mt-1 text-[12px] leading-[1.6] text-gray-500 max-w-[280px]">
          {messages[type]}
        </p>
      </div>

      {/* Show compact preview in success state */}
      {type === 'create_invoice_draft' && result.invoice && (
        <div className="w-full mt-2 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <div className="flex items-center justify-between px-4 py-2 border-b border-gray-50 bg-gray-50/50">
            <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
              Invoice {result.invoice.invoiceNumber}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
              <span className="text-[10px] font-bold text-green-600 uppercase">Created</span>
            </div>
          </div>
          <div className="px-4 py-3 text-left">
            <div className="flex justify-between items-center">
              <span className="text-[11px] text-gray-400">Customer</span>
              <span className="text-[11px] font-semibold text-gray-700">
                {result.invoice.buyer?.name || 'Customer'}
              </span>
            </div>
            <div className="flex justify-between items-center mt-1">
              <span className="text-[11px] text-gray-400">Amount</span>
              <span className="text-[11px] font-semibold text-gray-700">
                ₹{Number(result.invoice.total || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      )}

      {type === 'create_customer' && result.customer && (
        <div className="w-full mt-2 rounded-xl border border-gray-100 bg-[#fbfcfd] p-4 text-left shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
              Customer Record Details
            </span>
            <span className="text-[10px] font-bold text-primary bg-primary-light px-2 py-0.5 rounded-full">
              LIVE
            </span>
          </div>
          
          <div className="space-y-2.5">
            <div className="flex justify-between">
              <span className="text-[11px] text-gray-400">Legal Name</span>
              <span className="text-[11px] font-bold text-gray-700">{result.customer.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[11px] text-gray-400">Email Address</span>
              <span className="text-[11px] font-bold text-gray-700">{result.customer.email}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[11px] text-gray-400">Customer ID</span>
              <span className="text-[10px] font-mono font-medium text-gray-400">{result.customer.id}</span>
            </div>
          </div>
        </div>
      )}

    </motion.div>
  );
}

const EMAIL_DRAFT_TYPES: ActionType[] = ['send_reminder', 'send_customer_checkin'];
const SUBJECT_MAX = 150;
const MESSAGE_MAX = 2000;

// ─── Main Component ────────────────────────────────────────────────────────────

export function AIActionApprovalCard({ action, onApprove, onReject, onEdit }: AIActionApprovalCardProps) {
  const [isApproving, setIsApproving] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);
  const [phase, setPhase] = useState<'preview' | 'approving' | 'done' | 'rejected'>(
    action.status === 'done' ? 'done' : 'preview'
  );
  const [showFullPreview, setShowFullPreview] = useState(false);
  const [approvalError, setApprovalError] = useState('');

  // Email drafts (reminders, check-ins) can be edited before approval; what
  // the owner approves is exactly what the server sends.
  const isEmailDraft = EMAIL_DRAFT_TYPES.includes(action.type) && typeof action.args?.message === 'string';
  const original = { subject: String(action.args?.subject || ''), message: String(action.args?.message || '') };
  const [draft, setDraft] = useState(original);
  const [editing, setEditing] = useState(false);
  const edited = isEmailDraft && (draft.subject !== original.subject || draft.message !== original.message);
  const draftInvalid = isEmailDraft && (!draft.subject.trim() || !draft.message.trim());
  const effectiveAction: ActionPayload = isEmailDraft ? { ...action, args: { ...action.args, subject: draft.subject.trim(), message: draft.message.trim() } } : action;

  const config = ACTION_CONFIG[action.type] || ACTION_CONFIG.create_customer;
  const Icon = config.icon;
  const isInvoiceDraft = action.type === 'create_invoice_draft';

  const handleApprove = async () => {
    setIsApproving(true);
    setPhase('approving');
    setApprovalError('');
    try {
      await onApprove(effectiveAction);
      setEditing(false);
      setPhase('done');
    } catch (error: any) {
      setPhase('preview');
      setApprovalError(error?.message || 'The action could not be completed.');
    } finally {
      setIsApproving(false);
    }
  };

  const handleReject = () => {
    setIsRejecting(true);
    setTimeout(() => {
      setPhase('rejected');
      setIsRejecting(false);
      onReject(action);
    }, 300);
  };

  const handleEdit = () => {
    if (onEdit && action.result?.invoice) {
      onEdit(action.result.invoice);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="overflow-hidden rounded-2xl border bg-white shadow-[0_4px_24px_-8px_rgba(0,0,0,0.12),0_1px_4px_-1px_rgba(0,0,0,0.06)]"
      style={{ borderColor: config.accentBorder }}
    >
      {/* Header */}
      <div
        className="flex items-center gap-3 px-4 py-3.5 border-b"
        style={{
          background: config.accentBg,
          borderColor: config.accentBorder,
        }}
      >
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          style={{ background: config.accentBg, border: `1.5px solid ${config.accentBorder}` }}
        >
          <Icon size={15} style={{ color: config.accent }} strokeWidth={2} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-bold text-gray-900 leading-none">{config.label}</div>
          <div className="mt-0.5 text-[11px] text-gray-500 leading-none truncate">{config.description}</div>
        </div>
        <div
          className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold"
          style={{
            background: 'rgba(20,184,184,0.1)',
            color: '#0E8A8A',
            border: '1px solid rgba(20,184,184,0.2)'
          }}
        >
          <Sparkles size={9} />
          AI Action
        </div>
      </div>

      <AnimatePresence mode="wait">
        {approvalError && (
          <div role="alert" className="border-b border-red-100 bg-red-50 px-4 py-2 text-[12px] text-red-700">
            {approvalError}
          </div>
        )}
        {/* Approval warning banner */}
        {phase === 'preview' && (
          <motion.div
            key="warning"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 border-b border-amber-100"
          >
            <AlertTriangle size={12} className="text-amber-500 shrink-0" />
            <span className="text-[11px] text-amber-700 font-medium">
              Review before execution — this action will modify your data.
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Body */}
      <div className="px-4">
        <AnimatePresence mode="wait">
          {(phase === 'preview' || phase === 'approving') && (
            <motion.div
              key="preview"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, y: -8 }}
            >
              {/* Invoice Preview Section - shown BEFORE approval */}
              {isInvoiceDraft && action.result?.invoice && (
                <div className="mt-3 mb-3 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
                  <div className="flex items-center justify-between px-4 py-2 border-b border-gray-50 bg-gray-50/50">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
                      Invoice Preview
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowFullPreview(!showFullPreview)}
                        className="flex items-center gap-1 text-[10px] font-semibold text-teal-600 hover:text-teal-700 transition-colors"
                      >
                        <Eye size={10} />
                        {showFullPreview ? 'Collapse' : 'Expand'}
                      </button>
                      {onEdit && (
                        <button
                          type="button"
                          onClick={handleEdit}
                          className="flex items-center gap-1 text-[10px] font-semibold text-blue-600 hover:text-blue-700 transition-colors"
                        >
                          <Pencil size={10} />
                          Edit
                        </button>
                      )}
                      <div className="flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        <span className="text-[10px] font-bold text-amber-600 uppercase">Pending Review</span>
                      </div>
                    </div>
                  </div>
                  
                  {showFullPreview && (
                    <div className="max-h-[420px] overflow-y-auto" style={{ scrollbarWidth: 'thin' }}>
                      <InvoiceDocumentPreview 
                        invoice={mapInvoiceForPreview(action.result.invoice)}
                        calcResult={getCalcResult(action.result.invoice)}
                      />
                    </div>
                  )}
                  
                  {!showFullPreview && (
                    <div className="px-4 py-3 text-left">
                      <div className="flex justify-between items-center">
                        <span className="text-[11px] text-gray-400">Customer</span>
                        <span className="text-[11px] font-semibold text-gray-700">
                          {action.result.invoice.buyer?.name || 'Customer'}
                        </span>
                      </div>
                      <div className="flex justify-between items-center mt-1">
                        <span className="text-[11px] text-gray-400">Amount</span>
                        <span className="text-[11px] font-semibold text-gray-700">
                          ₹{Number(action.result.invoice.total || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="flex justify-between items-center mt-1">
                        <span className="text-[11px] text-gray-400">Invoice #</span>
                        <span className="text-[10px] font-mono font-medium text-gray-500">
                          {action.result.invoice.invoiceNumber}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Data preview for non-invoice or alongside preview */}
              <div className="py-1">
                <div className="flex items-center justify-between pt-3 pb-1">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-gray-300">Action Details</span>
                  {isEmailDraft && phase === 'preview' && (
                    <div className="flex items-center gap-2">
                      {edited && !editing && (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-600">Edited by you</span>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditing((e) => !e)}
                        disabled={editing && draftInvalid}
                        className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-blue-600 transition-colors hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40"
                      >
                        {editing ? <CheckCircle2 size={11} /> : <Pencil size={11} />}
                        {editing ? 'Done' : 'Edit email'}
                      </button>
                    </div>
                  )}
                </div>
                {editing ? (
                  <div className="space-y-2.5 py-2">
                    <ActionPreview type={action.type} args={{ ...action.args, subject: undefined, message: undefined }} result={action.result} />
                    <label className="block">
                      <span className="mb-1 block text-[11.5px] font-medium text-gray-400">Subject</span>
                      <input
                        value={draft.subject}
                        maxLength={SUBJECT_MAX}
                        onChange={(e) => setDraft((d) => ({ ...d, subject: e.target.value }))}
                        className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-[12.5px] text-gray-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 flex items-center justify-between text-[11.5px] font-medium text-gray-400">
                        Message
                        <span className="text-[10px] text-gray-300">{draft.message.length}/{MESSAGE_MAX}</span>
                      </span>
                      <textarea
                        value={draft.message}
                        maxLength={MESSAGE_MAX}
                        rows={Math.min(14, Math.max(6, draft.message.split('\n').length + 1))}
                        onChange={(e) => setDraft((d) => ({ ...d, message: e.target.value }))}
                        className="w-full resize-y rounded-lg border border-gray-200 bg-white px-3 py-2 text-[12.5px] leading-[1.55] text-gray-800 outline-none transition focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-gray-400">
                        {draftInvalid ? <span className="text-red-500">Subject and message can't be empty.</span> : 'Your business name is added at the end automatically.'}
                      </span>
                      {edited && (
                        <button type="button" onClick={() => setDraft(original)} className="font-semibold text-gray-500 hover:text-gray-800">
                          Reset to AI draft
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <ActionPreview type={action.type} args={effectiveAction.args} result={action.result} />
                )}
              </div>

              {/* Approve / Reject */}
              {phase === 'preview' && (
                <div className="flex gap-2.5 pb-4 pt-2">
                  <button
                    type="button"
                    onClick={handleApprove}
                    disabled={isApproving || isRejecting || draftInvalid}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-60"
                    style={{
                      background: `linear-gradient(135deg, ${config.accent} 0%, ${config.accent}cc 100%)`,
                      boxShadow: `0 4px 14px -2px ${config.accent}55`,
                    }}
                  >
                    {isApproving ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={14} />
                    )}
                    {isApproving ? 'Executing…' : edited ? 'Approve & Send your version' : APPROVE_LABEL[action.type] || 'Approve & Create'}
                  </button>

                  <button
                    type="button"
                    onClick={handleReject}
                    disabled={isApproving || isRejecting}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-gray-200 px-4 py-2.5 text-[13px] font-semibold text-gray-500 hover:border-red-200 hover:text-red-500 hover:bg-red-50 transition-all active:scale-95 disabled:opacity-60"
                  >
                    {isRejecting ? <Loader2 size={14} className="animate-spin" /> : <XCircle size={14} />}
                    Reject
                  </button>
                </div>
              )}

              {/* Executing loading state */}
              {phase === 'approving' && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex items-center justify-center gap-2 pb-5 pt-2"
                >
                  <Loader2 size={14} className="animate-spin text-gray-400" />
                  <span className="text-[12px] text-gray-400">Executing action…</span>
                </motion.div>
              )}
            </motion.div>
          )}

          {phase === 'done' && (
            <motion.div key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <SuccessState type={action.type} result={action.result || {}} config={config} />
            </motion.div>
          )}

          {phase === 'rejected' && (
            <motion.div
              key="rejected"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center gap-2 py-8 px-4 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-gray-100 bg-gray-50">
                <XCircle size={22} className="text-gray-400" />
              </div>
              <div className="text-[13px] font-semibold text-gray-700">Action Rejected</div>
              <p className="text-[11.5px] text-gray-400 max-w-[220px]">
                The action was cancelled. Your data was not modified.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer trace */}
      {(phase === 'preview' || phase === 'approving') && (
        <div
          className="flex items-center gap-1.5 border-t px-4 py-2"
          style={{ borderColor: config.accentBorder, background: config.accentBg }}
        >
          <span className="text-[10px] text-gray-400">Powered by</span>
          <span className="text-[10px] font-bold" style={{ color: config.accent }}>Capita AI</span>
          <ChevronRight size={9} className="text-gray-300" />
          <span className="text-[10px] text-gray-400">Deterministic Action Registry</span>
        </div>
      )}
    </motion.div>
  );
}
