import { useLedgerRefresh } from '@/shared/hooks/useLedgerRefresh';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Brain, RefreshCw, X, Users, Package, MessageSquare, Sparkles, ZoomIn, ZoomOut, Maximize2, Info } from 'lucide-react';
import { aiService, type BrainEdge, type BrainNode, type CompanyBrain as Brain_ } from '@/shared/services/aiService';

/**
 * Company brain: the knowledge graph the growth agent reasons over, drawn as
 * a force-directed map. Data comes from GET /ai/brain (no AI credits); the
 * layout is a small in-house force simulation, so no graph library is needed.
 */

const W = 1200;
const H = 720;
const CX = W / 2;
const CY = H / 2;

type Pos = { x: number; y: number };
type Layer = 'products' | 'signals' | 'opportunities';
type LabelBox = { x: number; y: number; anchor: 'start' | 'middle' | 'end'; text: string };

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
const SEGMENT_ORDER: Record<string, number> = { lapsing: 0, at_risk: 1, healthy: 2 };

const nodeColor = (n: BrainNode) => {
    if (n.type === 'business') return '#0f172a';
    if (n.type === 'customer') return SEGMENT_COLOR[n.segment || 'healthy'] || '#10b981';
    if (n.type === 'product') return '#3b82f6';
    return SIGNAL_COLOR[n.kinds?.[0] || ''] || '#94a3b8';
};

const radiusFor = (n: BrainNode, maxValue: number) => {
    if (n.type === 'business') return 26;
    if (n.type === 'customer') return 6 + 11 * Math.sqrt((n.annualValue || 0) / (maxValue || 1));
    if (n.type === 'product') return 5 + Math.min(8, (n.buyers || 0) * 1.2);
    return 5;
};

const shortLabel = (label: string, max = 22) => (label.length > max ? `${label.slice(0, max - 1)}…` : label);

/**
 * Deterministic radial layout: the business in the middle, customers on an
 * inner ring grouped by health (lapsing → at risk → healthy, biggest first),
 * products on an outer ring placed near the customers who buy them (so the
 * "bought" lines stay short and rarely cross), messages beside their sender.
 * A short collision pass then separates any overlapping nodes.
 */
function layout(nodes: BrainNode[], edges: BrainEdge[], radii: Map<string, number>): Map<string, Pos> {
    const pos = new Map<string, Pos>();
    pos.set('business', { x: CX, y: CY });

    const customers = nodes
        .filter((n) => n.type === 'customer')
        .sort((a, b) => (SEGMENT_ORDER[a.segment || 'healthy'] ?? 3) - (SEGMENT_ORDER[b.segment || 'healthy'] ?? 3) || (b.annualValue || 0) - (a.annualValue || 0));
    const stagger = customers.length > 22;
    const angleOf = new Map<string, number>();
    customers.forEach((n, i) => {
        const a = -Math.PI / 2 + (i / Math.max(1, customers.length)) * Math.PI * 2;
        const k = stagger ? (i % 2 ? 1.14 : 0.9) : 1;
        angleOf.set(n.id, a);
        pos.set(n.id, { x: CX + Math.cos(a) * 250 * k, y: CY + Math.sin(a) * 165 * k });
    });

    // Products: circular mean of their buyers' angles, then spread evenly in that order.
    const buyersOf = new Map<string, string[]>();
    edges.filter((e) => e.type === 'BOUGHT').forEach((e) => buyersOf.set(e.target, [...(buyersOf.get(e.target) || []), e.source]));
    const products = nodes.filter((n) => n.type === 'product').map((n, i) => {
        const angles = (buyersOf.get(n.id) || []).map((c) => angleOf.get(c)).filter((v): v is number => v !== undefined);
        const want = angles.length
            ? Math.atan2(angles.reduce((s, a) => s + Math.sin(a), 0), angles.reduce((s, a) => s + Math.cos(a), 0))
            : (i / Math.max(1, nodes.length)) * Math.PI * 2;
        return { n, want: (want + Math.PI * 2.5) % (Math.PI * 2) }; // 0 = top, clockwise
    }).sort((a, b) => a.want - b.want);
    products.forEach(({ n, want }, i) => {
        const even = (i / Math.max(1, products.length)) * Math.PI * 2;
        const a = even + (products[0]?.want || 0) - Math.PI / 2; // buyer order, evenly spaced
        void want;
        pos.set(n.id, { x: CX + Math.cos(a) * 430, y: CY + Math.sin(a) * 270 });
    });

    // Messages: just outside their sender.
    const sender = new Map(edges.filter((e) => e.type === 'SENT').map((e) => [e.target, e.source]));
    const perSender = new Map<string, number>();
    nodes.filter((n) => n.type === 'signal').forEach((n) => {
        const from = sender.get(n.id) || 'business';
        const p = pos.get(from) || { x: CX, y: CY };
        const k = perSender.get(from) || 0;
        perSender.set(from, k + 1);
        const a = Math.atan2(p.y - CY, p.x - CX) + (k - 0.5) * 0.35;
        pos.set(n.id, { x: p.x + Math.cos(a) * 30, y: p.y + Math.sin(a) * 30 });
    });

    // Collision pass: push apart overlapping nodes, keep the centre fixed.
    const list = nodes.map((n) => ({ id: n.id, r: radii.get(n.id) || 5, p: pos.get(n.id)! })).filter((x) => x.p);
    for (let iter = 0; iter < 80; iter++) {
        let moved = false;
        for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
                const a = list[i];
                const b = list[j];
                const dx = b.p.x - a.p.x;
                const dy = b.p.y - a.p.y;
                const d = Math.hypot(dx, dy) || 0.01;
                const min = a.r + b.r + 4;
                if (d >= min) continue;
                const push = (min - d) / 2;
                const ux = dx / d;
                const uy = dy / d;
                if (a.id !== 'business') { a.p.x -= ux * push; a.p.y -= uy * push; }
                if (b.id !== 'business') { b.p.x += ux * push; b.p.y += uy * push; }
                moved = true;
            }
        }
        if (!moved) break;
    }
    for (const { p } of list) {
        p.x = Math.min(W - 16, Math.max(16, p.x));
        p.y = Math.min(H - 16, Math.max(16, p.y));
    }
    return pos;
}

/** Label sits radially outside its node: right side reads left-to-right, left side right-to-left. */
function labelFor(n: BrainNode, p: Pos, r: number, full = false): LabelBox {
    const text = full ? n.label : n.type === 'business' ? shortLabel(n.label, 28) : shortLabel(n.label);
    if (n.type === 'business') return { x: p.x, y: p.y + r + 16, anchor: 'middle', text };
    const dx = p.x - CX;
    const dy = p.y - CY;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const gap = r + 5;
    if (Math.abs(ux) < 0.3) return { x: p.x, y: p.y + (uy < 0 ? -gap - 2 : gap + 9), anchor: 'middle', text };
    return { x: p.x + ux * gap, y: p.y + uy * gap + 3.5, anchor: ux > 0 ? 'start' : 'end', text };
}

const boxOf = (l: LabelBox, size: number) => {
    const w = l.text.length * size * 0.56;
    const x0 = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2;
    return { x0: x0 - 2, x1: x0 + w + 2, y0: l.y - size, y1: l.y + 3 };
};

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
    useLedgerRefresh(() => load());

    const money = useMemo(() => {
        const fmt = new Intl.NumberFormat((brain?.currency || 'INR') === 'INR' ? 'en-IN' : 'en-GB', { style: 'currency', currency: brain?.currency || 'INR', maximumFractionDigits: 0 });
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

    /**
     * Labels that fit: greedy by priority (focus first, then the business, customers
     * needing attention, biggest customers, best-selling products); a label that would
     * overlap one already placed is skipped. Hover or click shows any node's name.
     */
    const labels = useMemo(() => {
        const size = (n: BrainNode) => (n.type === 'business' ? 13 : 10);
        const rank = (n: BrainNode) => {
            if (n.id === selectedId || n.id === hoverId) return 0;
            if (neighbours?.has(n.id)) return 1;
            if (n.type === 'business') return 2;
            if (n.type === 'customer' && n.segment === 'lapsing') return 3 - Math.min(0.9, (radii.get(n.id) || 0) / 30);
            if (n.type === 'customer' && n.segment === 'at_risk') return 4 - Math.min(0.9, (radii.get(n.id) || 0) / 30);
            if (n.type === 'customer') return 5 - Math.min(0.9, (radii.get(n.id) || 0) / 30);
            if (n.type === 'product') return 6 - Math.min(0.9, (n.buyers || 0) / 20);
            return 9;
        };
        const candidates = nodes
            .filter((n) => visible(n) && n.type !== 'signal' && (!neighbours || neighbours.has(n.id)))
            .sort((a, b) => rank(a) - rank(b));
        const placed: { id: string; label: LabelBox; size: number; box: ReturnType<typeof boxOf> }[] = [];
        for (const n of candidates) {
            const p = positions.get(n.id);
            if (!p) continue;
            const label = labelFor(n, p, radii.get(n.id) || 6, n.id === selectedId || n.id === hoverId);
            const box = boxOf(label, size(n));
            const clash = placed.some((o) => box.x0 < o.box.x1 && box.x1 > o.box.x0 && box.y0 < o.box.y1 && box.y1 > o.box.y0);
            if (clash && rank(n) > 1) continue;
            placed.push({ id: n.id, label, size: size(n), box });
        }
        return placed;
    }, [nodes, positions, radii, visible, neighbours, selectedId, hoverId]);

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
                        className="h-[460px] w-full cursor-grab touch-none select-none active:cursor-grabbing sm:h-[620px]"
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
                                const base = { x1: a.x, y1: a.y, x2: b.x, y2: b.y, opacity: neighbours ? (lit ? 1 : 0.06) : e.type === 'OPPORTUNITY' ? 0.3 : 0.7 };
                                const key = `${e.source}-${e.type}-${e.target}`;
                                if (e.type === 'CUSTOMER_OF') return <line key={key} {...base} stroke="#cbd5e1" strokeWidth={0.8} strokeOpacity={0.5} />;
                                if (e.type === 'SENT') return <line key={key} {...base} stroke="#a855f7" strokeWidth={1} strokeOpacity={0.6} />;
                                if (e.type === 'OPPORTUNITY') {
                                    const r = radii.get(e.target) || 6;
                                    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
                                    return (
                                        <line key={key} {...base} x2={b.x - ((b.x - a.x) / d) * (r + 3)} y2={b.y - ((b.y - a.y) / d) * (r + 3)}
                                            stroke="#10b981" strokeWidth={neighbours && lit ? 2 : 1.4} strokeDasharray="6 5" markerEnd="url(#brain-arrow)">
                                            {(neighbours ? lit : shownEdges.length < 60) && <animate attributeName="stroke-dashoffset" from="22" to="0" dur="1.2s" repeatCount="indefinite" />}
                                        </line>
                                    );
                                }
                                return <line key={key} {...base} stroke="#94a3b8" strokeWidth={Math.min(4, 0.6 + e.weight * 0.4)} strokeOpacity={neighbours ? 0.7 : 0.28} />;
                            })}

                            {nodes.filter(visible).map((n) => {
                                const p = positions.get(n.id)!;
                                const r = radii.get(n.id) || 6;
                                const lit = !neighbours || neighbours.has(n.id);
                                const isSelected = n.id === selectedId;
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
                                        <title>{n.label}</title>
                                    </g>
                                );
                            })}

                            {labels.map(({ id, label, size }) => (
                                <text
                                    key={`label-${id}`}
                                    x={label.x}
                                    y={label.y}
                                    textAnchor={label.anchor}
                                    className="pointer-events-none"
                                    style={{ fontSize: size, fontWeight: id === 'business' ? 800 : id === selectedId ? 800 : 600, fill: id === selectedId ? '#0f172a' : '#334155', paintOrder: 'stroke', stroke: 'white', strokeWidth: 3, strokeLinejoin: 'round' }}
                                >
                                    {label.text}
                                </text>
                            ))}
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
