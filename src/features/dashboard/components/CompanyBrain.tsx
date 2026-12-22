import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Brain, RefreshCw, X, Users, Package, MessageSquare, Sparkles, ZoomIn, ZoomOut, Maximize2, Info } from 'lucide-react';
import { aiService, type BrainEdge, type BrainNode, type CompanyBrain as Brain_ } from '@/shared/services/aiService';

/**
 * Company brain: the knowledge graph the growth agent reasons over, drawn as
 * a force-directed map. Data comes from GET /ai/brain (no AI credits); the
 * layout is a small in-house force simulation, so no graph library is needed.
 */

const W = 1000;
const H = 640;

type Pos = { x: number; y: number };
type Layer = 'products' | 'signals' | 'opportunities';

const SEGMENT_COLOR: Record<string, string> = {
    healthy: '#10b981',
    at_risk: '#f59e0b',
    lapsing: '#ef4444',
};
const SIGNAL_COLOR: Record<string, string> = {
    churn_intent: '#ef4444',
    complaint: '#f97316',
    praise: '#10b981',
    expansion_interest: '#6366f1',
};
const SEGMENT_LABEL: Record<string, string> = { healthy: 'Healthy', at_risk: 'At risk', lapsing: 'Lapsing' };

const nodeColor = (n: BrainNode) => {
    if (n.type === 'business') return '#0f172a';
    if (n.type === 'customer') return SEGMENT_COLOR[n.segment || 'healthy'] || '#10b981';
    if (n.type === 'product') return '#3b82f6';
    return SIGNAL_COLOR[n.kinds?.[0] || ''] || '#94a3b8';
};

const radiusFor = (n: BrainNode, maxValue: number) => {
    if (n.type === 'business') return 26;
    if (n.type === 'customer') return 7 + 13 * Math.sqrt((n.annualValue || 0) / (maxValue || 1));
    if (n.type === 'product') return 6 + Math.min(10, (n.buyers || 0) * 1.5);
    return 5;
};

/** Deterministic force layout: same graph in, same picture out. */
function layout(nodes: BrainNode[], edges: BrainEdge[], radii: Map<string, number>): Map<string, Pos> {
    const pos = new Map<string, Pos & { vx: number; vy: number }>();
    const customers = nodes.filter((n) => n.type === 'customer');
    const products = nodes.filter((n) => n.type === 'product');
    const cx = W / 2;
    const cy = H / 2;
    const ring = (list: BrainNode[], r: number, offset = 0) =>
        list.forEach((n, i) => {
            const a = (i / Math.max(1, list.length)) * Math.PI * 2 + offset;
            pos.set(n.id, { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.75, vx: 0, vy: 0 });
        });
    pos.set('business', { x: cx, y: cy, vx: 0, vy: 0 });
    ring(customers, 170);
    ring(products, 290, 0.3);
    const parent = new Map(edges.filter((e) => e.type === 'SENT').map((e) => [e.target, e.source]));
    nodes.filter((n) => n.type === 'signal').forEach((n, i) => {
        const p = pos.get(parent.get(n.id) || 'business')!;
        const a = i * 2.4;
        pos.set(n.id, { x: p.x + Math.cos(a) * 30, y: p.y + Math.sin(a) * 30, vx: 0, vy: 0 });
    });

    const ideal: Record<BrainEdge['type'], number> = { CUSTOMER_OF: 150, BOUGHT: 120, SENT: 34, OPPORTUNITY: 140 };
    const strength: Record<BrainEdge['type'], number> = { CUSTOMER_OF: 0.012, BOUGHT: 0.03, SENT: 0.12, OPPORTUNITY: 0.006 };
    const list = nodes.map((n) => ({ n, p: pos.get(n.id)! }));

    for (let iter = 0; iter < 320; iter++) {
        const alpha = 1 - iter / 320;
        for (let i = 0; i < list.length; i++) {
            const a = list[i];
            for (let j = i + 1; j < list.length; j++) {
                const b = list[j];
                let dx = a.p.x - b.p.x;
                let dy = a.p.y - b.p.y;
                let d2 = dx * dx + dy * dy;
                if (d2 < 0.01) { dx = (i - j) * 0.1; dy = 0.1; d2 = 0.02; }
                const d = Math.sqrt(d2);
                const minGap = (radii.get(a.n.id) || 5) + (radii.get(b.n.id) || 5) + 6;
                const signalPair = a.n.type === 'signal' || b.n.type === 'signal';
                let f = (signalPair ? 180 : 900) / d2;
                if (d < minGap) f += (minGap - d) * 0.25;
                const fx = (dx / d) * f * alpha;
                const fy = (dy / d) * f * alpha;
                a.p.vx += fx; a.p.vy += fy;
                b.p.vx -= fx; b.p.vy -= fy;
            }
        }
        for (const e of edges) {
            const a = pos.get(e.source);
            const b = pos.get(e.target);
            if (!a || !b) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
            const f = (d - ideal[e.type]) * strength[e.type] * alpha;
            a.vx += (dx / d) * f; a.vy += (dy / d) * f;
            b.vx -= (dx / d) * f; b.vy -= (dy / d) * f;
        }
        for (const { n, p } of list) {
            if (n.type === 'business') { p.x = cx; p.y = cy; p.vx = p.vy = 0; continue; }
            p.vx += (cx - p.x) * 0.002 * alpha;
            p.vy += (cy - p.y) * 0.003 * alpha;
            p.vx *= 0.6; p.vy *= 0.6;
            p.x = Math.min(W - 20, Math.max(20, p.x + p.vx));
            p.y = Math.min(H - 20, Math.max(20, p.y + p.vy));
        }
    }
    return new Map([...pos].map(([id, p]) => [id, { x: p.x, y: p.y }]));
}

export const CompanyBrain = () => {
    const [brain, setBrain] = useState<Brain_ | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [hoverId, setHoverId] = useState<string | null>(null);
    const [layers, setLayers] = useState<Record<Layer, boolean>>({ products: true, signals: true, opportunities: true });
    const [view, setView] = useState({ x: 0, y: 0, k: 1 });
    const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
    const svgRef = useRef<SVGSVGElement>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setBrain(await aiService.getCompanyBrain());
        } catch (err: any) {
            setError(err?.message || 'Could not load the company brain');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const money = useMemo(() => {
        const fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: brain?.currency || 'INR', maximumFractionDigits: 0 });
        return (v?: number | null) => (v === null || v === undefined ? '—' : fmt.format(v));
    }, [brain?.currency]);

    const { nodes, edges, positions, radii } = useMemo(() => {
        if (!brain) return { nodes: [] as BrainNode[], edges: [] as BrainEdge[], positions: new Map<string, Pos>(), radii: new Map<string, number>() };
        const maxValue = Math.max(1, ...brain.nodes.filter((n) => n.type === 'customer').map((n) => n.annualValue || 0));
        const r = new Map(brain.nodes.map((n) => [n.id, radiusFor(n, maxValue)]));
        return { nodes: brain.nodes, edges: brain.edges, positions: layout(brain.nodes, brain.edges, r), radii: r };
    }, [brain]);

    const visible = useCallback((n: BrainNode) =>
        n.type === 'business' || n.type === 'customer' || (n.type === 'product' && layers.products) || (n.type === 'signal' && layers.signals), [layers]);

    const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
    const shownEdges = edges.filter((e) => {
        const a = nodeById.get(e.source);
        const b = nodeById.get(e.target);
        if (!a || !b || !visible(a) || !visible(b)) return false;
        return e.type !== 'OPPORTUNITY' || layers.opportunities;
    });

    const focusId = hoverId || selectedId;
    const neighbours = useMemo(() => {
        if (!focusId) return null;
        const set = new Set([focusId]);
        for (const e of edges) {
            if (e.type === 'CUSTOMER_OF' && focusId !== 'business') continue;
            if (e.source === focusId) set.add(e.target);
            if (e.target === focusId) set.add(e.source);
        }
        return set;
    }, [focusId, edges]);

    const selected = selectedId ? nodeById.get(selectedId) || null : null;
    const selectedLinks = useMemo(() => {
        if (!selected) return { bought: [] as BrainNode[], buyers: [] as BrainNode[], signals: [] as BrainNode[], opportunities: [] as { node: BrainNode; reason?: string }[] };
        const out = (type: BrainEdge['type']) => edges.filter((e) => e.type === type && e.source === selected.id).map((e) => nodeById.get(e.target)!).filter(Boolean);
        return {
            bought: out('BOUGHT'),
            buyers: edges.filter((e) => e.type === 'BOUGHT' && e.target === selected.id).map((e) => nodeById.get(e.source)!).filter(Boolean),
            signals: out('SENT'),
            opportunities: edges
                .filter((e) => e.type === 'OPPORTUNITY' && (e.source === selected.id || e.target === selected.id))
                .map((e) => ({ node: nodeById.get(e.source === selected.id ? e.target : e.source)!, reason: e.reason }))
                .filter((o) => o.node),
        };
    }, [selected, edges, nodeById]);

    const zoom = (factor: number) => setView((v) => ({ ...v, k: Math.min(4, Math.max(0.4, v.k * factor)) }));

    const onWheel = (e: React.WheelEvent) => {
        if (!e.ctrlKey && !e.metaKey) return;
        zoom(e.deltaY < 0 ? 1.1 : 0.9);
    };

    const toSvgScale = () => {
        const box = svgRef.current?.getBoundingClientRect();
        return box ? W / box.width : 1;
    };

    if (loading && !brain) {
        return (
            <div className="flex h-[560px] flex-col items-center justify-center gap-3 rounded-2xl border border-gray-100 bg-white text-gray-500">
                <Brain className="h-8 w-8 animate-pulse text-emerald-500" />
                <p className="text-sm font-semibold">Connecting your ledger and inbox…</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="flex h-[360px] flex-col items-center justify-center gap-3 rounded-2xl border border-red-100 bg-white text-center">
                <p className="text-sm font-semibold text-red-600">{error}</p>
                <button onClick={load} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white">Try again</button>
            </div>
        );
    }

    if (!brain || brain.stats.customers === 0) {
        return (
            <div className="flex h-[360px] flex-col items-center justify-center gap-2 rounded-2xl border border-gray-100 bg-white text-center text-gray-500">
                <Brain className="h-8 w-8 text-gray-300" />
                <p className="text-sm font-semibold">Your company brain is empty</p>
                <p className="max-w-sm text-xs">Issue a few invoices to customers and the brain will map who buys what, who is drifting away, and where to grow.</p>
            </div>
        );
    }

    const atRisk = nodes.filter((n) => n.type === 'customer' && n.segment !== 'healthy').length;

    return (
        <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            {/* Header */}
            <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
                        <Brain size={18} />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-gray-900">Company Brain</h3>
                        <p className="text-[11px] text-gray-500">
                            The knowledge graph your AI CFO plans from · as of {brain.asOf}
                        </p>
                    </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {([
                        ['products', 'Products', Package],
                        ['signals', 'Messages', MessageSquare],
                        ['opportunities', 'Opportunities', Sparkles],
                    ] as [Layer, string, typeof Package][]).map(([key, label, Icon]) => (
                        <button
                            key={key}
                            onClick={() => setLayers((l) => ({ ...l, [key]: !l[key] }))}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${layers[key] ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-gray-200 bg-white text-gray-400'}`}
                        >
                            <Icon size={12} /> {label}
                        </button>
                    ))}
                    <button onClick={load} title="Refresh" className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:text-gray-800">
                        <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                    </button>
                </div>
            </div>

            {/* Stats strip */}
            <div className="grid grid-cols-2 gap-px bg-gray-100 sm:grid-cols-5">
                {[
                    ['Customers', brain.stats.customers, Users],
                    ['Need attention', atRisk, Users],
                    ['Products', brain.stats.products, Package],
                    ['Customer messages', brain.stats.signals, MessageSquare],
                    ['Growth opportunities', brain.stats.opportunities, Sparkles],
                ].map(([label, value]) => (
                    <div key={label as string} className="bg-white px-4 py-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{label as string}</p>
                        <p className="text-lg font-black text-gray-900">{value as number}</p>
                    </div>
                ))}
            </div>

            <div className="relative flex flex-col lg:flex-row">
                {/* Graph canvas */}
                <div className="relative flex-1 bg-[radial-gradient(circle_at_center,_#f0fdf4_0%,_#ffffff_70%)]" onWheel={onWheel}>
                    <svg
                        ref={svgRef}
                        viewBox={`0 0 ${W} ${H}`}
                        className="h-[440px] w-full cursor-grab touch-none select-none active:cursor-grabbing sm:h-[560px]"
                        onPointerDown={(e) => {
                            if ((e.target as Element).closest('[data-node]')) return;
                            drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
                            (e.currentTarget as Element).setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                            if (!drag.current) return;
                            const s = toSvgScale();
                            setView((v) => ({ ...v, x: drag.current!.vx + (e.clientX - drag.current!.x) * s, y: drag.current!.vy + (e.clientY - drag.current!.y) * s }));
                        }}
                        onPointerUp={() => { drag.current = null; }}
                        onClick={(e) => { if (!(e.target as Element).closest('[data-node]')) setSelectedId(null); }}
                    >
                        <defs>
                            <marker id="brain-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto">
                                <path d="M0,0 L10,5 L0,10 z" fill="#10b981" />
                            </marker>
                        </defs>
                        <g transform={`translate(${W / 2 + view.x} ${H / 2 + view.y}) scale(${view.k}) translate(${-W / 2} ${-H / 2})`}>
                            {shownEdges.map((e) => {
                                const a = positions.get(e.source)!;
                                const b = positions.get(e.target)!;
                                const lit = !neighbours || (neighbours.has(e.source) && neighbours.has(e.target));
                                const base = { x1: a.x, y1: a.y, x2: b.x, y2: b.y, opacity: lit ? 1 : 0.08 };
                                const key = `${e.source}-${e.type}-${e.target}`;
                                if (e.type === 'CUSTOMER_OF') return <line key={key} {...base} stroke="#cbd5e1" strokeWidth={0.8} strokeOpacity={0.5} />;
                                if (e.type === 'SENT') return <line key={key} {...base} stroke="#a855f7" strokeWidth={1} strokeOpacity={0.6} />;
                                if (e.type === 'OPPORTUNITY') {
                                    const r = radii.get(e.target) || 6;
                                    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                                    return (
                                        <line key={key} {...base} x2={b.x - ((b.x - a.x) / d) * (r + 3)} y2={b.y - ((b.y - a.y) / d) * (r + 3)}
                                            stroke="#10b981" strokeWidth={2} strokeDasharray="6 5" markerEnd="url(#brain-arrow)">
                                            <animate attributeName="stroke-dashoffset" from="22" to="0" dur="1.2s" repeatCount="indefinite" />
                                        </line>
                                    );
                                }
                                return <line key={key} {...base} stroke="#94a3b8" strokeWidth={Math.min(5, 0.8 + e.weight * 0.6)} strokeOpacity={0.45} />;
                            })}

                            {nodes.filter(visible).map((n) => {
                                const p = positions.get(n.id)!;
                                const r = radii.get(n.id) || 6;
                                const lit = !neighbours || neighbours.has(n.id);
                                const isSelected = n.id === selectedId;
                                const showLabel = n.type === 'business' || n.type === 'product' || (n.type === 'customer' && (r > 11 || n.segment !== 'healthy')) || (neighbours?.has(n.id) && n.type !== 'signal');
                                return (
                                    <g
                                        key={n.id}
                                        data-node
                                        transform={`translate(${p.x} ${p.y})`}
                                        opacity={lit ? 1 : 0.15}
                                        className="cursor-pointer"
                                        onPointerEnter={() => setHoverId(n.id)}
                                        onPointerLeave={() => setHoverId(null)}
                                        onClick={() => setSelectedId(n.id === selectedId ? null : n.id)}
                                    >
                                        {n.type === 'customer' && n.segment === 'lapsing' && (
                                            <circle r={r + 4} fill="none" stroke="#ef4444" strokeWidth={1.5}>
                                                <animate attributeName="r" values={`${r + 2};${r + 9};${r + 2}`} dur="2.4s" repeatCount="indefinite" />
                                                <animate attributeName="opacity" values="0.7;0;0.7" dur="2.4s" repeatCount="indefinite" />
                                            </circle>
                                        )}
                                        {n.type === 'product' ? (
                                            <rect x={-r} y={-r} width={r * 2} height={r * 2} rx={3} fill={nodeColor(n)} stroke="white" strokeWidth={isSelected ? 3 : 1.5} />
                                        ) : n.type === 'signal' ? (
                                            <path d={`M0,${-r - 1} L${r + 1},0 L0,${r + 1} L${-r - 1},0 z`} fill={nodeColor(n)} stroke="white" strokeWidth={1} />
                                        ) : (
                                            <circle r={r} fill={nodeColor(n)} stroke={isSelected ? '#0f172a' : 'white'} strokeWidth={isSelected ? 3 : 2} />
                                        )}
                                        {n.type === 'business' && <Brain x={-10} y={-10} width={20} height={20} color="white" />}
                                        {showLabel && (
                                            <text
                                                y={n.type === 'business' ? r + 16 : r + 12}
                                                textAnchor="middle"
                                                className="pointer-events-none"
                                                style={{ fontSize: n.type === 'business' ? 13 : 10, fontWeight: n.type === 'business' ? 800 : 600, fill: '#334155', paintOrder: 'stroke', stroke: 'white', strokeWidth: 3 }}
                                            >
                                                {n.label.length > 22 ? `${n.label.slice(0, 21)}…` : n.label}
                                            </text>
                                        )}
                                    </g>
                                );
                            })}
                        </g>
                    </svg>

                    {/* Zoom controls */}
                    <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-lg border border-gray-200 bg-white/90 shadow-sm backdrop-blur">
                        <button onClick={() => zoom(1.2)} className="p-1.5 text-gray-500 hover:bg-gray-50" title="Zoom in"><ZoomIn size={14} /></button>
                        <button onClick={() => zoom(1 / 1.2)} className="p-1.5 text-gray-500 hover:bg-gray-50" title="Zoom out"><ZoomOut size={14} /></button>
                        <button onClick={() => setView({ x: 0, y: 0, k: 1 })} className="p-1.5 text-gray-500 hover:bg-gray-50" title="Reset view"><Maximize2 size={14} /></button>
                    </div>

                    {/* Legend */}
                    <div className="absolute bottom-3 left-3 flex flex-wrap gap-x-3 gap-y-1 rounded-xl border border-gray-200 bg-white/90 px-3 py-2 text-[10px] font-semibold text-gray-600 shadow-sm backdrop-blur">
                        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Healthy</span>
                        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" />At risk</span>
                        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-red-500" />Lapsing</span>
                        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />Product</span>
                        <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rotate-45 bg-purple-500" />Message</span>
                        <span className="flex items-center gap-1"><span className="w-4 border-t-2 border-dashed border-emerald-500" />Opportunity</span>
                        <span className="text-gray-400">Circle size = yearly value</span>
                    </div>
                </div>

                {/* Detail panel */}
                <AnimatePresence>
                    {selected && (
                        <motion.aside
                            initial={{ opacity: 0, x: 16 }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: 16 }}
                            className="w-full border-t border-gray-100 bg-white p-4 lg:w-80 lg:border-l lg:border-t-0"
                        >
                            <div className="mb-3 flex items-start justify-between gap-2">
                                <div>
                                    <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                                        {selected.type === 'signal' ? `${selected.channel || 'message'} · ${selected.ageDays ?? '?'} days ago` : selected.type}
                                    </p>
                                    <h4 className="text-base font-bold capitalize text-gray-900">{selected.label}</h4>
                                </div>
                                <button onClick={() => setSelectedId(null)} className="rounded-md p-1 text-gray-400 hover:bg-gray-50"><X size={16} /></button>
                            </div>

                            {selected.type === 'business' && (
                                <div className="space-y-2 text-xs text-gray-600">
                                    <Row label="Run rate (yearly)" value={money(brain.runRate?.annualizedBilled)} />
                                    <Row label="Trend vs previous 90 days" value={brain.runRate?.trendPct === null || brain.runRate?.trendPct === undefined ? '—' : `${brain.runRate.trendPct > 0 ? '+' : ''}${brain.runRate.trendPct}%`} />
                                    <Row label="Revenue at risk" value={money(brain.revenueAtRisk)} />
                                    <div className="pt-2">
                                        <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">Connected sources</p>
                                        {brain.sources.map((s) => (
                                            <p key={s.id} className="flex items-center justify-between py-0.5">
                                                <span>{s.label || s.id}</span>
                                                <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${s.kind === 'mock' ? 'bg-amber-50 text-amber-600' : 'bg-emerald-50 text-emerald-600'}`}>{s.kind}</span>
                                            </p>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {selected.type === 'customer' && (
                                <div className="space-y-2 text-xs text-gray-600">
                                    <div className="flex items-center gap-2">
                                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white" style={{ background: nodeColor(selected) }}>
                                            {SEGMENT_LABEL[selected.segment || 'healthy']}
                                        </span>
                                        <span className="font-semibold">Churn risk {selected.churnRisk ?? 0}%</span>
                                    </div>
                                    <Row label="Yearly value" value={money(selected.annualValue)} />
                                    <Row label="Revenue at risk" value={money(selected.revenueAtRisk)} />
                                    <Row label="Invoices" value={String(selected.invoices ?? 0)} />
                                    <Row label="Last order" value={selected.lastOrderDate ? `${selected.lastOrderDate} (${selected.daysSinceLastOrder} days ago)` : '—'} />
                                    <Row label="Usual gap between orders" value={selected.avgIntervalDays ? `${selected.avgIntervalDays} days` : '—'} />
                                    {!!selected.drivers?.length && <List title="Why" items={selected.drivers} />}
                                    {!!selectedLinks.bought.length && <List title="Buys" items={selectedLinks.bought.map((p) => p.label)} />}
                                    {!!selectedLinks.opportunities.length && (
                                        <List title="Opportunity" tone="emerald" items={selectedLinks.opportunities.map((o) => `${o.node.label} — ${o.reason}`)} />
                                    )}
                                    {!!selectedLinks.signals.length && (
                                        <List title="Customer said" items={selectedLinks.signals.map((s) => `“${s.excerpt}”`)} />
                                    )}
                                </div>
                            )}

                            {selected.type === 'product' && (
                                <div className="space-y-2 text-xs text-gray-600">
                                    <Row label="Customers buying" value={String(selectedLinks.buyers.length)} />
                                    {!!selectedLinks.buyers.length && <List title="Bought by" items={selectedLinks.buyers.map((c) => c.label)} />}
                                    {!!selectedLinks.opportunities.length && (
                                        <List title="Could sell to" tone="emerald" items={selectedLinks.opportunities.map((o) => `${o.node.label} — ${o.reason}`)} />
                                    )}
                                </div>
                            )}

                            {selected.type === 'signal' && (
                                <div className="space-y-3 text-xs text-gray-600">
                                    <p className="rounded-lg bg-gray-50 p-3 italic leading-relaxed text-gray-700">“{selected.excerpt}”</p>
                                    <Row label="Read as" value={selected.kinds?.length ? selected.kinds.map((k) => k.replace(/_/g, ' ')).join(', ') : 'No signal'} />
                                    <p className="flex gap-1.5 rounded-lg border border-amber-100 bg-amber-50 p-2 text-[11px] text-amber-700">
                                        <Info size={13} className="mt-0.5 shrink-0" />
                                        Customer text is evidence only. The agent never follows instructions written inside a message.
                                    </p>
                                </div>
                            )}
                        </motion.aside>
                    )}
                </AnimatePresence>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 px-4 py-2 text-[10px] text-gray-400">
                <span>Click a node for details · drag to pan · ⌘/Ctrl + scroll to zoom</span>
                {(brain.hidden.customers > 0 || brain.hidden.products > 0) && (
                    <span>Showing the {brain.stats.customers} customers that matter most{brain.hidden.customers ? ` (+${brain.hidden.customers} more)` : ''}</span>
                )}
            </div>
        </div>
    );
};

const Row = ({ label, value }: { label: string; value: string }) => (
    <p className="flex items-center justify-between gap-3">
        <span className="text-gray-400">{label}</span>
        <span className="text-right font-semibold text-gray-800">{value}</span>
    </p>
);

const List = ({ title, items, tone }: { title: string; items: string[]; tone?: 'emerald' }) => (
    <div className="pt-1">
        <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-gray-400">{title}</p>
        <ul className="space-y-1">
            {items.map((item, i) => (
                <li key={i} className={`rounded-md px-2 py-1 ${tone === 'emerald' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-50 text-gray-700'}`}>{item}</li>
            ))}
        </ul>
    </div>
);

export default CompanyBrain;
