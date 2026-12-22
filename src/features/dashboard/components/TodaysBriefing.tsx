import { useLedgerRefresh } from '@/shared/hooks/useLedgerRefresh';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Sparkles, RefreshCw, ChevronDown, Wallet, ShieldAlert, TrendingUp, Repeat, Scale,
    CheckCircle2, Target, MessageSquare, TrendingDown, Clock, BookOpen, Bot, FileBarChart2, CalendarClock,
} from 'lucide-react';
import { inrCompact } from '@/shared/utils/money';
import { aiService, type DailyBriefing, type BriefingGoal, type AgentStatus } from '@/shared/services/aiService';
import { GrowthPlanActions } from '@/features/ai/components/GrowthPlanActions';

/**
 * Today's plan: the agent prepares goals and drafted actions every time the
 * Control Room opens. Numbers and actions come from code; the model writes
 * only the headline. Every action waits for the owner's approval.
 */

const GOAL_STYLE: Record<string, { icon: typeof Wallet; tint: string; ring: string }> = {
    collect: { icon: Wallet, tint: 'bg-sky-50 text-sky-600', ring: 'border-sky-100' },
    quiet: { icon: Clock, tint: 'bg-slate-100 text-slate-600', ring: 'border-slate-200' },
    protect: { icon: ShieldAlert, tint: 'bg-red-50 text-red-600', ring: 'border-red-100' },
    expand: { icon: TrendingUp, tint: 'bg-emerald-50 text-emerald-600', ring: 'border-emerald-100' },
    recurring: { icon: Repeat, tint: 'bg-violet-50 text-violet-600', ring: 'border-violet-100' },
    concentration: { icon: Scale, tint: 'bg-amber-50 text-amber-600', ring: 'border-amber-100' },
    comply: { icon: CalendarClock, tint: 'bg-rose-50 text-rose-600', ring: 'border-rose-100' },
};

const COLLAPSE_KEY = 'capita.briefing.collapsed';

/** Render **bold** spans from the code-built lines. */
const Rich = ({ text }: { text: string }) => (
    <>
        {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
            part.startsWith('**') && part.endsWith('**')
                ? <strong key={i} className="font-semibold text-gray-900">{part.slice(2, -2)}</strong>
                : <span key={i}>{part}</span>)}
    </>
);

export const TodaysBriefing = ({ onOpenReport, onOpenTeam }: { onOpenReport?: () => void; onOpenTeam?: () => void }) => {
    const navigate = useNavigate();
    const [briefing, setBriefing] = useState<DailyBriefing | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [openGoal, setOpenGoal] = useState<string | null>(null);
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1');

    const load = useCallback(async (refresh = false) => {
        setLoading(true);
        setError(null);
        try {
            const data = await aiService.getDailyBriefing(refresh);
            setBriefing(data);
            setOpenGoal((current) => current ?? data.goals.find((g) => g.actions.length)?.id ?? null);
        } catch (err: any) {
            setError(err?.message || 'Could not prepare today\'s plan');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);
    // Books changed elsewhere: rebuild the plan. Its own approvals are already shown on the cards.
    useLedgerRefresh(() => load(), { ignore: (c) => c.endpoint.startsWith('/ai/actions') });

    const toggleCollapsed = () => {
        setCollapsed((c) => {
            localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
            return !c;
        });
    };

    const money = (v?: number | null) => inrCompact(v);
    const openGoalFor = (agent: AgentStatus) => {
        if (agent.goalIds[0]) {
            setOpenGoal(agent.goalIds[0]);
            if (collapsed) toggleCollapsed();
            setTimeout(() => document.getElementById(`goal-${agent.goalIds[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        }
    };

    // Local date of when the plan was made (the server's date is UTC).
    const dateLabel = new Date(briefing?.generatedAt || Date.now()).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
    const timeLabel = briefing ? new Date(briefing.generatedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
    const asOf = (briefing as any)?.asOf as string | null | undefined;

    return (
        <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="overflow-hidden rounded-[24px] border border-emerald-100/70 bg-white shadow-sm"
        >
            {/* Header */}
            <div className="relative overflow-hidden bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-900 px-5 py-4 text-white sm:px-6">
                <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-emerald-400/20 blur-3xl" />
                <div className="relative flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                            <Sparkles size={13} />
                            Today's plan · {dateLabel}
                        </div>
                        {loading && !briefing ? (
                            <div className="mt-3 space-y-2">
                                <div className="h-4 w-3/4 animate-pulse rounded bg-white/15" />
                                <div className="h-4 w-1/2 animate-pulse rounded bg-white/10" />
                                <p className="pt-1 text-[11px] text-slate-400">Your AI CFO is reading your books, customers and inbox…</p>
                            </div>
                        ) : error ? (
                            <p className="mt-2 text-sm text-red-300">{error}</p>
                        ) : briefing && (
                            <>
                                <p className="mt-2 max-w-3xl text-[15px] font-semibold leading-snug sm:text-base">{briefing.headline}</p>
                                <p className="mt-1.5 text-[11px] text-slate-400">
                                    {asOf ? <>Read as of the data's last day · numbers come straight from your books</> : <>Prepared by your AI CFO at {timeLabel} · numbers come straight from your books</>}
                                    {briefing.skippedAsDone > 0 && ` · ${briefing.skippedAsDone} already handled this week`}
                                </p>
                            </>
                        )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                        <button onClick={() => load(true)} title="Re-plan now" className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white">
                            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                        </button>
                        <button onClick={toggleCollapsed} title={collapsed ? 'Show plan' : 'Hide plan'} className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-white">
                            <ChevronDown size={16} className={`transition-transform ${collapsed ? '' : 'rotate-180'}`} />
                        </button>
                    </div>
                </div>

                {briefing && !collapsed && (
                    <div className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <Kpi label="Run rate (yearly)" value={money(briefing.kpis.runRate)} trend={briefing.kpis.runRateTrendPct}
                            sub={!briefing.kpis.runRate ? 'no invoices in the last 90 days' : 'last 90 days × 4'} />
                        <Kpi label="Overdue" value={money(briefing.kpis.overdue)} sub={`${briefing.kpis.overdueCount} invoice(s)`} />
                        <Kpi label="Revenue at risk" value={money(briefing.kpis.revenueAtRisk)} sub={`${briefing.kpis.customersAtRisk} customer(s)`} />
                        <Kpi label="Ready for you" value={String(briefing.actionCount)} sub="drafted actions" />
                    </div>
                )}

                {briefing?.agents && !collapsed && (
                    <div className="relative mt-3">
                        <p className="mb-1.5 flex items-center justify-between gap-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                            <span className="flex items-center gap-1.5"><Bot size={12} /> Your AI team today</span>
                            {onOpenTeam && <button onClick={onOpenTeam} className="normal-case tracking-normal text-[11px] font-semibold text-emerald-300 hover:text-emerald-200">See how they work together →</button>}
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                            {briefing.agents.map((a) => <AgentCard key={a.id} agent={a} onClick={() => openGoalFor(a)} />)}
                            <button
                                onClick={onOpenReport}
                                className="group rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left transition hover:bg-white/10"
                            >
                                <span className="flex items-center justify-between">
                                    <span className="text-[12px] font-bold text-white">Reporting agent</span>
                                    <StatusDot status="ready" />
                                </span>
                                <span className="mt-0.5 flex items-center gap-1 text-[10.5px] text-slate-400"><FileBarChart2 size={10} /> Weekly report ready →</span>
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Goals */}
            <AnimatePresence initial={false}>
                {briefing && !collapsed && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                    >
                        {briefing.goals.length === 0 ? (
                            <div className="flex items-center gap-3 px-6 py-6 text-sm text-gray-600">
                                <CheckCircle2 className="text-emerald-500" size={20} />
                                All clear today. Nothing is overdue and your customers are buying on schedule.
                            </div>
                        ) : (
                            <ol className="divide-y divide-gray-100">
                                {briefing.goals.map((goal, index) => (
                                    <GoalRow
                                        key={goal.id}
                                        goal={goal}
                                        index={index}
                                        open={openGoal === goal.id}
                                        onToggle={() => setOpenGoal(openGoal === goal.id ? null : goal.id)}
                                    />
                                ))}
                            </ol>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50/60 px-5 py-2.5 text-[11px] text-gray-500 sm:px-6">
                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                Nothing is sent or saved until you approve it.
                                <button
                                    onClick={() => navigate('/dashboard/settings?tab=ai')}
                                    title={briefing.playbook?.checks?.join('\n')}
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${briefing.playbook?.configured ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}
                                >
                                    <BookOpen size={11} />
                                    {briefing.playbook?.configured
                                        ? `Following your playbook · ${briefing.playbook.checks.length} checks · ${briefing.playbook.tone} tone`
                                        : 'Teach Capita your business →'}
                                </button>
                            </span>
                            <button
                                onClick={() => navigate('/dashboard/ai')}
                                className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800"
                            >
                                <MessageSquare size={12} /> Ask your CFO about this plan
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.section>
    );
};

const STATUS_STYLE: Record<string, { dot: string; label: string }> = {
    action: { dot: 'bg-emerald-400', label: 'drafts ready' },
    watch: { dot: 'bg-amber-400', label: 'watching' },
    clear: { dot: 'bg-slate-500', label: 'all clear' },
    off: { dot: 'bg-slate-700', label: 'off' },
    ready: { dot: 'bg-sky-400', label: 'ready' },
};

const StatusDot = ({ status }: { status: string }) => (
    <span className="flex items-center gap-1 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
        <span className={`h-1.5 w-1.5 rounded-full ${STATUS_STYLE[status]?.dot || 'bg-slate-500'} ${status === 'action' ? 'animate-pulse' : ''}`} />
        {STATUS_STYLE[status]?.label}
    </span>
);

const AgentCard = ({ agent, onClick }: { agent: AgentStatus; onClick: () => void }) => (
    <button
        onClick={onClick}
        disabled={!agent.goalIds.length}
        title={agent.finding}
        className={`rounded-xl border border-white/10 px-3 py-2 text-left transition ${agent.status === 'off' ? 'bg-white/[0.02] opacity-60' : 'bg-white/5 hover:bg-white/10'} disabled:cursor-default`}
    >
        <span className="flex items-center justify-between gap-2">
            <span className="truncate text-[12px] font-bold text-white">{agent.name}</span>
            <StatusDot status={agent.status} />
        </span>
        <span className="mt-0.5 block truncate text-[10.5px] text-slate-400">
            {agent.status === 'action' ? `${agent.actions} draft(s) · ${agent.role.toLowerCase()}` : agent.status === 'off' ? 'Off in your playbook' : agent.role}
        </span>
    </button>
);

const Kpi = ({ label, value, sub, trend }: { label: string; value: string; sub?: string; trend?: number | null }) => (
    <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 backdrop-blur">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-base font-black tracking-tight sm:text-lg">
            {value}
            {trend !== undefined && trend !== null && (
                <span className={`inline-flex items-center gap-0.5 text-[11px] font-bold ${trend >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {trend >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                    {trend > 0 ? '+' : ''}{trend}%
                </span>
            )}
        </p>
        {sub && <p className="text-[10px] text-slate-400">{sub}</p>}
    </div>
);

const GoalRow = ({ goal, index, open, onToggle }: { goal: BriefingGoal; index: number; open: boolean; onToggle: () => void }) => {
    const style = GOAL_STYLE[goal.id] || GOAL_STYLE.collect;
    const Icon = style.icon;
    return (
        <li id={`goal-${goal.id}`} className="scroll-mt-24">
            <button onClick={onToggle} className="flex w-full items-center gap-3 px-5 py-3.5 text-left transition hover:bg-gray-50/70 sm:px-6">
                <span className="w-4 text-xs font-black text-gray-300">{index + 1}</span>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.tint}`}>
                    <Icon size={17} />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-gray-900">{goal.title}</span>
                    <span className="block truncate text-xs text-gray-500">{goal.metric}</span>
                </span>
                {goal.horizon && (
                    <span className="hidden rounded-full border border-gray-200 px-2 py-0.5 text-[10px] font-semibold text-gray-500 sm:inline">{goal.horizon}</span>
                )}
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${goal.actions.length ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>
                    {goal.actions.length ? `${goal.actions.length} ready` : 'Advice'}
                </span>
                <ChevronDown size={15} className={`shrink-0 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                    >
                        <div className="space-y-3 px-5 pb-5 pl-[4.75rem] sm:px-6 sm:pl-[5.25rem]">
                            <ul className="space-y-1.5">
                                {goal.lines.map((line, i) => (
                                    <li key={i} className="text-[12.5px] leading-relaxed text-gray-600"><Rich text={line} /></li>
                                ))}
                            </ul>
                            <p className={`flex items-start gap-2 rounded-xl border ${style.ring} bg-white px-3 py-2 text-[12px] text-gray-700`}>
                                <Target size={13} className="mt-0.5 shrink-0 text-gray-400" />
                                <span><span className="font-semibold">Goal:</span> {goal.target}</span>
                            </p>
                            {goal.actions.length > 0 && <GrowthPlanActions actions={goal.actions} flow="daily_briefing" />}
                            {goal.id === 'comply' && (
                                <Link to="/dashboard/compliance" className="inline-flex items-center gap-1 text-[12px] font-semibold text-rose-600 hover:text-rose-700">
                                    Open the compliance calendar →
                                </Link>
                            )}
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </li>
    );
};

export default TodaysBriefing;
