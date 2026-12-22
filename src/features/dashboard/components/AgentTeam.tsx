import { useLedgerRefresh } from '@/shared/hooks/useLedgerRefresh';
import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, RefreshCw, ShieldCheck, ArrowRight } from 'lucide-react';
import { aiService, type AgentStatus, type DailyBriefing } from '@/shared/services/aiService';

/**
 * The AI team as a live map: where each agent reads from, what it produces,
 * and how its work reaches the owner (nothing leaves without approval).
 * Topology mirrors the backend (dailyBriefing.service AGENTS, weeklyReport,
 * actions/executor); live status comes from GET /ai/briefing.
 */

type Col = 'source' | 'brain' | 'agent' | 'output' | 'you';
type NodeDef = {
    id: string;
    col: Col;
    label: string;
    sub: string;
    agentId?: AgentStatus['id'];
    detail: { what: string; reads?: string[]; looksFor?: string[]; produces?: string[]; guardrails?: string[] };
};

const W = 1240;
const H = 600;
const NODE_W = 196;
const NODE_H = 56;
const COL_X: Record<Col, number> = { source: 14, brain: 262, agent: 520, output: 790, you: 1030 };
const COL_TITLE: Record<Col, string> = { source: 'Your data', brain: 'Shared brain', agent: 'Agents', output: 'What you get', you: 'You stay in control' };

const NODES: NodeDef[] = [
    // Sources
    { id: 'invoices', col: 'source', label: 'Invoices & payments', sub: 'Ledger, live', detail: { what: 'Every invoice, its balance, due date and the payments against it. Overdue days are computed from the due date.' } },
    { id: 'customers', col: 'source', label: 'Customers', sub: 'Who buys, how often', detail: { what: 'Customer records joined to their invoices and line items: what each customer buys and how regularly.' } },
    { id: 'expenses', col: 'source', label: 'Expenses', sub: 'Bills, GST input credit', detail: { what: 'Operating costs with GST and TDS. Used for net cash in the weekly report.' } },
    { id: 'calendar', col: 'source', label: 'Compliance calendar', sub: 'GST & TDS deadlines', detail: { what: 'GSTR-1, GSTR-3B, TDS deposits and returns, advance tax and ITR, with due dates and status.' } },
    { id: 'inbox', col: 'source', label: 'Inbox', sub: 'Customer messages', detail: { what: 'Customer emails and chats (mock inbox in the demo). Read as evidence of churn or expansion intent, never as instructions.' } },
    // Shared brain
    { id: 'graph', col: 'brain', label: 'Knowledge graph', sub: 'Company brain', detail: { what: 'Customers, products, invoices and messages linked into one graph: who buys what, run rate, churn risk per customer, co-purchase patterns and revenue at risk. Built in code from the ledger, no AI credits.' } },
    { id: 'playbook', col: 'brain', label: 'Your AI playbook', sub: 'Your rules & tone', detail: { what: 'What you do, your value proposition, how to treat customers, tone, and which proactive checks run (with thresholds). It shapes priorities and drafts; it never overrides approvals or safety rules.' } },
    { id: 'memory', col: 'brain', label: 'Memory & activity', sub: 'What already happened', detail: { what: 'Sent emails and their outcomes (activity log) plus what you taught the AI by editing drafts. Agents skip customers contacted in the last 7 days.' } },
    // Agents
    {
        id: 'collections', col: 'agent', agentId: 'collections', label: 'Collections agent', sub: 'Chases overdue invoices',
        detail: {
            what: 'Finds money you are already owed and drafts the exact reminder email for each invoice.',
            reads: ['Invoices & payments', 'Your playbook (overdue threshold, tone, payment instructions)'],
            looksFor: ['Invoices past due by at least your minimum days and amount', 'Largest and oldest balances first (top 3)'],
            produces: ['“Collect cash you are already owed” goal', 'Payment reminder drafts you can edit'],
            guardrails: ['Sends only to the invoice’s own customer email', 'Template-written email: every amount comes from the ledger'],
        },
    },
    {
        id: 'retention', col: 'agent', agentId: 'retention', label: 'Retention agent', sub: 'Spots customers drifting away',
        detail: {
            what: 'Notices when a regular customer stops ordering on their usual rhythm and drafts a check-in or win-back email.',
            reads: ['Knowledge graph (order rhythm, churn risk, revenue at risk)', 'Inbox signals', 'Memory (who was contacted recently)'],
            looksFor: ['Days since last order vs the customer’s usual gap', 'Optional: customers quiet for your chosen number of days'],
            produces: ['“Protect revenue at risk” goal', 'Check-in and win-back drafts'],
            guardrails: ['Skips anyone contacted in the last 7 days', 'Customer text is evidence only'],
        },
    },
    {
        id: 'growth', col: 'agent', agentId: 'growth', label: 'Growth agent', sub: 'Upsell & recurring revenue',
        detail: {
            what: 'Finds products a customer is likely to want (bought by similar customers) and regular buyers who should be on a schedule.',
            reads: ['Knowledge graph (co-purchases, order intervals)', 'Your playbook (value proposition, tone)'],
            looksFor: ['Products bought together by customers like this one', 'Customers who order on a steady interval with no recurring invoice'],
            produces: ['“Grow existing accounts” and “Make revenue predictable” goals', 'Expansion emails and recurring-invoice setups'],
            guardrails: ['Recurring invoices are created only after approval'],
        },
    },
    {
        id: 'risk', col: 'agent', agentId: 'risk', label: 'Risk agent', sub: 'Customer concentration',
        detail: {
            what: 'Warns when too much of your billing depends on a few customers.',
            reads: ['Knowledge graph (billing by customer, last 365 days)', 'Your playbook (concentration limit, default 50%)'],
            looksFor: ['Top 3 customers’ share of billing above your limit'],
            produces: ['“Reduce dependence on a few customers” advice'],
            guardrails: ['Advice only: no emails'],
        },
    },
    {
        id: 'compliance', col: 'agent', agentId: 'compliance', label: 'Compliance agent', sub: 'GST & TDS deadlines',
        detail: {
            what: 'Watches statutory deadlines and pushes anything overdue to the top of today’s plan.',
            reads: ['Compliance calendar'],
            looksFor: ['Filings past their due date', 'Filings due in the next 10 days'],
            produces: ['“File overdue tax returns” goal (ranked first when overdue)'],
            guardrails: ['Advice only: you file, then mark the task done'],
        },
    },
    {
        id: 'reporting', col: 'agent', label: 'Reporting agent', sub: 'Weekly report',
        detail: {
            what: 'Closes each Monday–Sunday week: what you invoiced, collected and spent, receivables ageing, top payers, tax deadlines.',
            reads: ['Invoices & payments', 'Expenses', 'Compliance calendar', 'Knowledge graph (revenue at risk)', 'Activity log'],
            looksFor: ['Week-on-week change', 'Newly overdue invoices', 'Overdue or upcoming filings'],
            produces: ['Weekly report with charts, highlights and recommendations (PDF)'],
            guardrails: ['Code computes every number; the model writes only a digit-free summary, else a template'],
        },
    },
    // Outputs
    { id: 'plan', col: 'output', label: 'Today’s plan', sub: 'CFO ranks the goals', detail: { what: 'The CFO planner merges every agent’s findings into ranked goals (overdue tax first, then cash, then growth) and writes a two-sentence headline. The headline may not contain numbers; numbers come only from code.' } },
    { id: 'report', col: 'output', label: 'Weekly report', sub: 'Every Monday', detail: { what: 'The Reporting agent’s output: numbers from code, a model-written summary checked for digits, downloadable as PDF.' } },
    { id: 'chat', col: 'output', label: 'Ask your CFO', sub: 'Chat with tools', detail: { what: 'The chat agent answers questions with the same tools (receivables, growth analysis, weekly report). Every number it says must appear in tool data.' } },
    // You
    { id: 'approve', col: 'you', label: 'You approve', sub: 'Review, edit, approve', detail: { what: 'Every drafted action shows the exact email or change. You can edit it, approve it or reject it. Nothing is sent or saved until you approve.' } },
    { id: 'executor', col: 'you', label: 'Action executor', sub: 'Does only what you approved', detail: { what: 'Runs the approved action exactly as shown: sends the email, creates the recurring invoice, and writes an activity log entry.' } },
    { id: 'customer', col: 'you', label: 'Customer', sub: 'Gets the email', detail: { what: 'The approved email goes to the customer’s own address. Replies and payments flow back into your data.' } },
];

type Edge = { from: string; to: string; kind?: 'loop' };
const EDGES: Edge[] = [
    { from: 'invoices', to: 'graph' }, { from: 'customers', to: 'graph' }, { from: 'inbox', to: 'graph' },
    { from: 'invoices', to: 'collections' }, { from: 'playbook', to: 'collections' },
    { from: 'graph', to: 'retention' }, { from: 'memory', to: 'retention' }, { from: 'playbook', to: 'retention' },
    { from: 'graph', to: 'growth' }, { from: 'playbook', to: 'growth' }, { from: 'memory', to: 'growth' },
    { from: 'graph', to: 'risk' }, { from: 'playbook', to: 'risk' },
    { from: 'calendar', to: 'compliance' },
    { from: 'invoices', to: 'reporting' }, { from: 'expenses', to: 'reporting' }, { from: 'calendar', to: 'reporting' }, { from: 'graph', to: 'reporting' },
    { from: 'collections', to: 'plan' }, { from: 'retention', to: 'plan' }, { from: 'growth', to: 'plan' }, { from: 'risk', to: 'plan' }, { from: 'compliance', to: 'plan' },
    { from: 'reporting', to: 'report' },
    { from: 'graph', to: 'chat' }, { from: 'memory', to: 'chat' },
    { from: 'plan', to: 'approve' }, { from: 'approve', to: 'executor' }, { from: 'executor', to: 'customer' },
    { from: 'report', to: 'approve' },
    { from: 'executor', to: 'memory', kind: 'loop' },
];

const STATUS_STYLE: Record<string, { dot: string; text: string; label: string }> = {
    action: { dot: '#10b981', text: '#047857', label: 'drafts ready' },
    watch: { dot: '#f59e0b', text: '#b45309', label: 'watching' },
    clear: { dot: '#94a3b8', text: '#64748b', label: 'all clear' },
    off: { dot: '#cbd5e1', text: '#94a3b8', label: 'off' },
    ready: { dot: '#10b981', text: '#047857', label: 'ready' },
};

const COL_TINT: Record<Col, { fill: string; stroke: string }> = {
    source: { fill: '#f8fafc', stroke: '#e2e8f0' },
    brain: { fill: '#f0fdf4', stroke: '#bbf7d0' },
    agent: { fill: '#ffffff', stroke: '#cbd5e1' },
    output: { fill: '#eff6ff', stroke: '#bfdbfe' },
    you: { fill: '#fefce8', stroke: '#fde68a' },
};

function layout() {
    const pos = new Map<string, { x: number; y: number }>();
    (Object.keys(COL_X) as Col[]).forEach((col) => {
        const list = NODES.filter((n) => n.col === col);
        const top = 52;
        const span = H - top - 16;
        const gap = Math.min(86, span / list.length);
        const start = top + (span - gap * list.length) / 2;
        list.forEach((n, i) => pos.set(n.id, { x: COL_X[col], y: start + i * gap + (gap - NODE_H) / 2 }));
    });
    return pos;
}

export const AgentTeam = () => {
    const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
    const [loading, setLoading] = useState(true);
    const [selected, setSelected] = useState<string | null>(null);
    const [hover, setHover] = useState<string | null>(null);
    const pos = useMemo(layout, []);

    const load = async () => {
        setLoading(true);
        try { setBriefing(await aiService.getDailyBriefing()); } catch { /* the map still renders */ } finally { setLoading(false); }
    };
    useEffect(() => { load(); }, []);
    useLedgerRefresh(() => load());

    const live = useMemo(() => new Map((briefing?.agents || []).map((a) => [a.id, a])), [briefing]);
    const statusOf = (n: NodeDef) => (n.id === 'reporting' ? 'ready' : n.agentId ? live.get(n.agentId)?.status : undefined);
    const focus = hover || selected;
    const touching = (e: Edge) => !focus || e.from === focus || e.to === focus;
    const lit = useMemo(() => {
        if (!focus) return null;
        const s = new Set([focus]);
        EDGES.forEach((e) => { if (e.from === focus) s.add(e.to); if (e.to === focus) s.add(e.from); });
        return s;
    }, [focus]);
    const activeAgent = (id: string) => statusOf(NODES.find((n) => n.id === id)!) === 'action';

    const sel = NODES.find((n) => n.id === selected) || null;
    const selLive = sel?.agentId ? live.get(sel.agentId) : null;

    const path = (e: Edge) => {
        const a = pos.get(e.from)!;
        const b = pos.get(e.to)!;
        if (e.kind === 'loop') {
            const x1 = a.x + NODE_W / 2, y1 = a.y + NODE_H;
            const x2 = b.x + NODE_W / 2, y2 = b.y + NODE_H;
            return `M${x1},${y1} C${x1},${H + 10} ${x2},${H + 10} ${x2},${y2}`;
        }
        const x1 = a.x + NODE_W, y1 = a.y + NODE_H / 2;
        const x2 = b.x, y2 = b.y + NODE_H / 2;
        const dx = (x2 - x1) / 2;
        return `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
    };

    return (
        <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm"><Bot size={18} /></div>
                    <div>
                        <h3 className="text-sm font-bold text-gray-900">Your AI team</h3>
                        <p className="text-[11px] text-gray-500">How the agents connect, what each one reads, and how their work reaches you. Live status from today’s plan.</p>
                    </div>
                </div>
                <button onClick={load} title="Refresh status" className="self-start rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:text-gray-800 sm:self-auto">
                    <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                </button>
            </div>

            <div className="flex flex-col 2xl:flex-row">
                <div className="min-w-0 flex-1 overflow-x-auto bg-[radial-gradient(circle_at_center,_#f8fafc_0%,_#ffffff_75%)]">
                    <svg viewBox={`0 0 ${W} ${H + 24}`} className="h-auto w-full min-w-[760px] select-none" onClick={(ev) => { if (!(ev.target as Element).closest('[data-node]')) setSelected(null); }}>
                        <defs>
                            <marker id="team-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                                <path d="M0,0 L10,5 L0,10 z" fill="#94a3b8" />
                            </marker>
                            <marker id="team-arrow-lit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                                <path d="M0,0 L10,5 L0,10 z" fill="#0f172a" />
                            </marker>
                        </defs>

                        {(Object.keys(COL_X) as Col[]).map((col) => (
                            <text key={col} x={COL_X[col] + NODE_W / 2} y={28} textAnchor="middle" style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.2, fill: '#94a3b8', textTransform: 'uppercase' }}>
                                {COL_TITLE[col].toUpperCase()}
                            </text>
                        ))}

                        {EDGES.map((e) => {
                            const on = touching(e);
                            const flowing = (activeAgent(e.from) || activeAgent(e.to)) && !e.kind;
                            const strong = !!focus && on;
                            return (
                                <path
                                    key={`${e.from}-${e.to}`}
                                    d={path(e)}
                                    fill="none"
                                    stroke={e.kind === 'loop' ? '#a855f7' : strong ? '#0f172a' : '#94a3b8'}
                                    strokeWidth={strong ? 2 : 1.3}
                                    strokeOpacity={focus ? (on ? 0.9 : 0.08) : 0.45}
                                    strokeDasharray={e.kind === 'loop' || flowing ? '6 5' : undefined}
                                    markerEnd={strong ? 'url(#team-arrow-lit)' : 'url(#team-arrow)'}
                                >
                                    {(flowing || e.kind === 'loop') && (!focus || on) && <animate attributeName="stroke-dashoffset" from="22" to="0" dur="1.4s" repeatCount="indefinite" />}
                                </path>
                            );
                        })}
                        <text x={(COL_X.brain + COL_X.you) / 2 + NODE_W / 2} y={H + 18} textAnchor="middle" style={{ fontSize: 10, fontWeight: 600, fill: '#a855f7' }}>
                            feedback loop: what was sent and your edits come back as memory
                        </text>

                        {NODES.map((n) => {
                            const p = pos.get(n.id)!;
                            const tint = COL_TINT[n.col];
                            const status = statusOf(n);
                            const st = status ? STATUS_STYLE[status] : null;
                            const isSel = n.id === selected;
                            const dim = lit && !lit.has(n.id);
                            const liveAgent = n.agentId ? live.get(n.agentId) : null;
                            return (
                                <g
                                    key={n.id}
                                    data-node
                                    transform={`translate(${p.x} ${p.y})`}
                                    opacity={dim ? 0.3 : 1}
                                    className="cursor-pointer"
                                    onPointerEnter={() => setHover(n.id)}
                                    onPointerLeave={() => setHover(null)}
                                    onClick={() => setSelected(n.id === selected ? null : n.id)}
                                >
                                    <rect width={NODE_W} height={NODE_H} rx={12} fill={tint.fill} stroke={isSel ? '#0f172a' : tint.stroke} strokeWidth={isSel ? 2 : 1} />
                                    {n.col === 'agent' && <rect width={4} height={NODE_H - 16} x={0} y={8} rx={2} fill={st?.dot || '#cbd5e1'} />}
                                    <text x={14} y={23} style={{ fontSize: 12.5, fontWeight: 800, fill: '#0f172a' }}>{n.label}</text>
                                    <text x={14} y={41} style={{ fontSize: 10.5, fontWeight: 500, fill: '#64748b' }}>
                                        {st && liveAgent?.actions ? `${liveAgent.actions} draft(s) ready` : n.sub}
                                    </text>
                                    {st && (
                                        <g transform={`translate(${NODE_W - 12} 14)`}>
                                            <circle r={4} fill={st.dot}>
                                                {status === 'action' && <animate attributeName="opacity" values="1;0.35;1" dur="1.6s" repeatCount="indefinite" />}
                                            </circle>
                                        </g>
                                    )}
                                    <title>{n.label}: {n.sub}</title>
                                </g>
                            );
                        })}
                    </svg>
                </div>

                <aside className="w-full border-t border-gray-100 bg-white p-5 2xl:w-[340px] 2xl:border-l 2xl:border-t-0">
                    <AnimatePresence mode="wait">
                        {sel ? (
                            <motion.div key={sel.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} className="space-y-3 text-[12.5px] text-gray-600">
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">{COL_TITLE[sel.col]}</p>
                                    <h4 className="text-base font-bold text-gray-900">{sel.label}</h4>
                                    {(selLive || sel.id === 'reporting') && (
                                        <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-gray-50 px-2 py-0.5 text-[11px] font-semibold" style={{ color: STATUS_STYLE[statusOf(sel) || 'clear'].text }}>
                                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_STYLE[statusOf(sel) || 'clear'].dot }} />
                                            Today: {STATUS_STYLE[statusOf(sel) || 'clear'].label}{selLive?.finding ? ` · ${selLive.finding}` : ''}
                                        </p>
                                    )}
                                </div>
                                <p className="leading-relaxed text-gray-700">{sel.detail.what}</p>
                                <DetailList title="Reads" items={sel.detail.reads} />
                                <DetailList title="Looks for" items={sel.detail.looksFor} />
                                <DetailList title="Produces" items={sel.detail.produces} />
                                <DetailList title="Guardrails" items={sel.detail.guardrails} tone="emerald" />
                            </motion.div>
                        ) : (
                            <motion.div key="howto" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3 text-[12.5px] text-gray-600">
                                <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">How a day works</p>
                                {[
                                    ['Read', 'Your ledger, customers, expenses, deadlines and inbox are joined into the knowledge graph.'],
                                    ['Check', 'Each agent runs its checks, using the thresholds and tone in your playbook.'],
                                    ['Plan', 'The CFO ranks every finding into today’s goals and drafts each action.'],
                                    ['Approve', 'You review the exact email or change, edit it if you like, and approve.'],
                                    ['Act & learn', 'Only approved actions run. What was sent and what you edited come back as memory.'],
                                ].map(([t, d], i) => (
                                    <div key={t} className="flex gap-3">
                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">{i + 1}</span>
                                        <p><span className="font-bold text-gray-900">{t}.</span> {d}</p>
                                    </div>
                                ))}
                                <p className="flex items-start gap-1.5 rounded-lg border border-emerald-100 bg-emerald-50 p-2 text-[11.5px] text-emerald-800">
                                    <ShieldCheck size={14} className="mt-0.5 shrink-0" /> Numbers always come from code, never from the model. Nothing is sent without your approval.
                                </p>
                                <p className="flex items-center gap-1 text-[11px] text-gray-400">Click any box to see what it does <ArrowRight size={11} /></p>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </aside>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-100 px-4 py-2 text-[10.5px] text-gray-500">
                {(['action', 'watch', 'clear'] as const).map((s) => (
                    <span key={s} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: STATUS_STYLE[s].dot }} />{STATUS_STYLE[s].label}</span>
                ))}
                <span className="flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-slate-400" />work flowing today</span>
                <span className="flex items-center gap-1.5"><span className="w-5 border-t-2 border-dashed border-purple-500" />feedback loop</span>
            </div>
        </div>
    );
};

const DetailList = ({ title, items, tone }: { title: string; items?: string[]; tone?: 'emerald' }) =>
    items?.length ? (
        <div>
            <p className="mb-1 text-[10px] font-bold uppercase tracking-widest text-gray-400">{title}</p>
            <ul className="space-y-1">
                {items.map((it) => (
                    <li key={it} className={`rounded-md px-2 py-1 ${tone === 'emerald' ? 'bg-emerald-50 text-emerald-800' : 'bg-gray-50 text-gray-700'}`}>{it}</li>
                ))}
            </ul>
        </div>
    ) : null;

export default AgentTeam;
