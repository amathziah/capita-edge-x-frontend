import { useLedgerRefresh } from '@/shared/hooks/useLedgerRefresh';
import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
    FileBarChart2, ChevronLeft, ChevronRight, Download, RefreshCw, TrendingUp, TrendingDown, Minus,
    CheckCircle2, AlertTriangle, Circle, Lightbulb, Info,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { aiService, type WeeklyReport as Report } from '@/shared/services/aiService';
import { inr, inrCompact } from '@/shared/utils/money';

/**
 * Weekly report, written by the Reporting agent. Every figure is computed in
 * code from the books; the agent writes only the summary and recommendations.
 */

const fmtDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtRange = (r: Report) =>
    `${fmtDay(r.week.start)} – ${new Date(`${r.week.end}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`;

const AGEING = [
    { key: 'd0_30', label: '1–30 days', color: '#fbbf24' },
    { key: 'd31_60', label: '31–60 days', color: '#f97316' },
    { key: 'd61_90', label: '61–90 days', color: '#ef4444' },
    { key: 'd90_plus', label: '90+ days', color: '#991b1b' },
] as const;

export const WeeklyReport = () => {
    const [offset, setOffset] = useState(1);
    const [report, setReport] = useState<Report | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async (o: number) => {
        setLoading(true);
        setError(null);
        try {
            setReport(await aiService.getWeeklyReport(o));
        } catch (err: any) {
            setError(err?.message || 'Could not generate the weekly report');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(offset); }, [offset, load]);
    useLedgerRefresh(() => load(offset));

    const weekLabel = offset === 0 ? 'This week so far' : offset === 1 ? 'Last week' : `${offset} weeks ago`;

    return (
        <div className="print-area space-y-4">
            <style>{`@media print {
                body * { visibility: hidden !important; }
                .print-area, .print-area * { visibility: visible !important; }
                .print-area { position: absolute; left: 0; top: 0; width: 100%; padding: 24px; }
                .no-print { display: none !important; }
            }`}</style>

            {/* Header */}
            <div className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-white px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white"><FileBarChart2 size={18} /></div>
                    <div>
                        <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-600">Weekly report · {weekLabel}</p>
                        <h2 className="text-lg font-black tracking-tight text-gray-900">{report ? fmtRange(report) : '…'}</h2>
                        <p className="text-[11px] text-gray-500">
                            Prepared by your Reporting agent{report ? ` · ${new Date(report.week.asOf).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}
                            {report?.week.partial && ' · compared with the same days last week'}
                        </p>
                    </div>
                </div>
                <div className="no-print flex items-center gap-1.5">
                    <div className="flex items-center rounded-lg border border-gray-200">
                        <button onClick={() => setOffset((o) => Math.min(52, o + 1))} className="p-2 text-gray-500 hover:text-gray-900" title="Previous week"><ChevronLeft size={15} /></button>
                        <span className="border-x border-gray-200 px-3 py-1.5 text-[12px] font-semibold text-gray-700">{weekLabel}</span>
                        <button onClick={() => setOffset((o) => Math.max(0, o - 1))} disabled={offset === 0} className="p-2 text-gray-500 hover:text-gray-900 disabled:opacity-30" title="Next week"><ChevronRight size={15} /></button>
                    </div>
                    <button onClick={() => load(offset)} className="rounded-lg border border-gray-200 p-2 text-gray-500 hover:text-gray-900" title="Regenerate">
                        <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                    </button>
                    <button onClick={() => window.print()} disabled={!report} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-[12px] font-bold text-white hover:bg-black disabled:opacity-40">
                        <Download size={14} /> Download PDF
                    </button>
                </div>
            </div>

            {error && <div className="rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

            {loading && !report ? (
                <div className="grid gap-3 sm:grid-cols-4">
                    {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-gray-100" />)}
                    <div className="col-span-full h-64 animate-pulse rounded-2xl bg-gray-100" />
                </div>
            ) : report && (
                <motion.div key={report.week.start} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`space-y-4 ${loading ? 'opacity-60' : ''}`}>
                    {/* Executive summary */}
                    <section className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/70 to-white p-5">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">Summary</p>
                        <p className="mt-1.5 text-[15px] font-semibold leading-relaxed text-gray-900">{report.narrative.summary}</p>
                    </section>

                    {/* KPIs */}
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <Kpi label="Collected" value={report.metrics.collected.value} change={report.metrics.collected.changePct} sub={`${report.metrics.collected.count ?? 0} payment(s)`} goodWhenUp />
                        <Kpi label="Invoiced" value={report.metrics.invoiced.value} change={report.metrics.invoiced.changePct} sub={`${report.metrics.invoiced.count ?? 0} invoice(s)`} goodWhenUp />
                        <Kpi label="Expenses" value={report.metrics.expenses.value} change={report.metrics.expenses.changePct} sub="recorded this week" />
                        <Kpi label="Net cash" value={report.metrics.netCash.value} sub={`last week ${inrCompact(report.metrics.netCash.previous)}`} tone={report.metrics.netCash.value < 0 ? 'bad' : undefined} />
                    </div>

                    <div className="grid gap-4 lg:grid-cols-5">
                        {/* Trend */}
                        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm lg:col-span-3">
                            <Heading title="Last 8 weeks" note="Invoiced vs collected, by week" />
                            <div className="h-56">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={report.trend.map((w) => ({ ...w, label: fmtDay(w.weekStart) }))} barGap={2} margin={{ left: 0, right: 4, top: 4 }}>
                                        <CartesianGrid vertical={false} stroke="#f1f5f9" />
                                        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
                                        <YAxis tickLine={false} axisLine={false} width={58} tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v) => inrCompact(v)} />
                                        <Tooltip formatter={(v: any, name: any) => [inr(Number(v)), name]} cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 10, border: '1px solid #e2e8f0', fontSize: 12 }} />
                                        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                                        <Bar dataKey="invoiced" name="Invoiced" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} />
                                        <Bar dataKey="collected" name="Collected" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={18} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                            {report.trend.every((w) => !w.invoiced && !w.collected) && (
                                <p className="mt-1 text-center text-[11px] text-gray-400">No invoices or payments in the last 8 weeks.</p>
                            )}
                        </section>

                        {/* Receivables */}
                        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm lg:col-span-2">
                            <Heading title="Receivables" note="Current balances" />
                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Outstanding</p>
                                    <p className="text-xl font-black text-gray-900">{inrCompact(report.metrics.outstanding)}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Overdue</p>
                                    <p className="text-xl font-black text-red-600">{inrCompact(report.metrics.overdue.value)}</p>
                                    <p className="text-[10px] text-gray-400">{report.metrics.overdue.count} invoice(s)</p>
                                </div>
                            </div>
                            <p className="mb-1.5 mt-4 text-[10px] font-semibold uppercase tracking-wide text-gray-400">Overdue by age</p>
                            <div className="flex h-3 overflow-hidden rounded-full bg-gray-100">
                                {AGEING.map((b) => {
                                    const v = report.ageing[b.key];
                                    const w = report.metrics.overdue.value ? (v / report.metrics.overdue.value) * 100 : 0;
                                    return w > 0 ? <div key={b.key} style={{ width: `${w}%`, background: b.color }} title={`${b.label}: ${inr(v)}`} /> : null;
                                })}
                            </div>
                            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
                                {AGEING.map((b) => (
                                    <p key={b.key} className="flex items-center justify-between text-[11px]">
                                        <span className="flex items-center gap-1.5 text-gray-500"><span className="h-2 w-2 rounded-full" style={{ background: b.color }} />{b.label}</span>
                                        <span className="font-semibold text-gray-800">{inrCompact(report.ageing[b.key])}</span>
                                    </p>
                                ))}
                            </div>
                            {report.metrics.collectionRatePct !== null && (
                                <p className="mt-3 text-[11px] text-gray-500">Collected {report.metrics.collectionRatePct}% of what was invoiced this week.</p>
                            )}
                        </section>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                        {/* Highlights */}
                        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                            <Heading title="What happened" note="From your books" />
                            <ul className="space-y-2">
                                {report.highlights.map((h, i) => (
                                    <li key={i} className="flex items-start gap-2 text-[13px] text-gray-700">
                                        {h.tone === 'good' ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-500" />
                                            : h.tone === 'bad' ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-red-500" />
                                                : <Circle size={15} className="mt-0.5 shrink-0 text-gray-300" />}
                                        {h.text}
                                    </li>
                                ))}
                            </ul>
                        </section>

                        {/* Recommendations */}
                        <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                            <Heading title="Focus for next week" note={report.narrative.source === 'model' ? 'Recommended by your Reporting agent' : 'Standard recommendations'} />
                            {report.narrative.recommendations.length ? (
                                <ol className="space-y-2">
                                    {report.narrative.recommendations.map((r, i) => (
                                        <li key={i} className="flex items-start gap-2.5 text-[13px] text-gray-700">
                                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-[11px] font-bold text-emerald-700">{i + 1}</span>
                                            {r}
                                        </li>
                                    ))}
                                </ol>
                            ) : (
                                <p className="flex items-center gap-2 text-[13px] text-gray-500"><Lightbulb size={15} /> Nothing urgent. Keep billing and collecting on schedule.</p>
                            )}
                        </section>
                    </div>

                    {/* Detail tables */}
                    <div className="grid gap-4 lg:grid-cols-3">
                        <Table title="Top payers" empty="No payments this week" rows={report.topPayers.map((p) => [p.name, inr(p.amount)])} />
                        <Table title="Largest invoices" empty="No invoices this week" rows={report.largestInvoices.map((i) => [`${i.invoiceNumber} · ${i.customer}`, inr(i.amount)])} />
                        <Table title="Spending by category" empty="No expenses this week" rows={report.expenseCategories.map((c) => [c.category, inr(c.amount)])} />
                    </div>

                    <p className="flex items-start gap-1.5 px-1 text-[10.5px] leading-relaxed text-gray-400">
                        <Info size={12} className="mt-0.5 shrink-0" />
                        {report.basis} The Reporting agent writes the summary and recommendations; it never writes figures.
                    </p>
                </motion.div>
            )}
        </div>
    );
};

const Heading = ({ title, note }: { title: string; note?: string }) => (
    <div className="mb-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-gray-900">{title}</h3>
        {note && <span className="text-[10.5px] text-gray-400">{note}</span>}
    </div>
);

const Kpi = ({ label, value, change, sub, goodWhenUp, tone }: { label: string; value: number; change?: number | null; sub?: string; goodWhenUp?: boolean; tone?: 'bad' }) => {
    const hasChange = change !== undefined && change !== null;
    const up = hasChange && change! > 0;
    const good = hasChange && change !== 0 && (goodWhenUp ? up : !up);
    return (
        <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">{label}</p>
            <p className={`mt-1 text-xl font-black tracking-tight sm:text-2xl ${tone === 'bad' ? 'text-red-600' : 'text-gray-900'}`} title={inr(value)}>{inrCompact(value)}</p>
            <div className="mt-1 flex items-center gap-2 text-[11px]">
                {hasChange ? (
                    <span className={`inline-flex items-center gap-0.5 font-bold ${change === 0 ? 'text-gray-400' : good ? 'text-emerald-600' : 'text-red-600'}`}>
                        {change === 0 ? <Minus size={11} /> : up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                        {change! > 0 ? '+' : ''}{change}%
                    </span>
                ) : label !== 'Net cash' && <span className="text-gray-300">no comparison</span>}
                {sub && <span className="text-gray-400">{sub}</span>}
            </div>
        </div>
    );
};

const Table = ({ title, rows, empty }: { title: string; rows: string[][]; empty: string }) => (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <Heading title={title} />
        {rows.length ? (
            <ul className="divide-y divide-gray-50">
                {rows.map(([k, v], i) => (
                    <li key={i} className="flex items-center justify-between gap-3 py-1.5 text-[12.5px]">
                        <span className="truncate text-gray-600">{k}</span>
                        <span className="shrink-0 font-semibold text-gray-900">{v}</span>
                    </li>
                ))}
            </ul>
        ) : <p className="text-[12px] text-gray-400">{empty}</p>}
    </section>
);

export default WeeklyReport;
