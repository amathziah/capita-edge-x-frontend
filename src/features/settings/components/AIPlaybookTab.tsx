import { useEffect, useMemo, useState } from 'react';
import {
    Sparkles, Building2, HeartHandshake, Radar, Save, Loader2, CheckCircle2, Wand2, ShieldCheck, Mail,
} from 'lucide-react';
import { aiService, type AIPlaybook, type AIPlaybookInput, type PlaybookTone, type PlaybookChecks } from '@/shared/services/aiService';
import { useToast } from '@/app/providers/ToastContext';

/**
 * AI playbook: the owner tells Capita what the business is, how to treat
 * customers, and which proactive checks to run. Used by chat answers,
 * Today's plan in the Control Room, and every customer email draft.
 */

const DEFAULT_CHECKS: PlaybookChecks = {
    overdue: { enabled: true, minDays: 1, minAmount: 0 },
    quietCustomers: { enabled: false, days: 60 },
    churnRisk: { enabled: true },
    upsell: { enabled: true },
    recurring: { enabled: true },
    concentration: { enabled: true, maxSharePct: 50 },
};

const EMPTY: AIPlaybookInput = {
    whatWeDo: '', valueProposition: '', idealCustomers: '', customerTreatment: '', neverDo: '',
    tone: 'warm', checks: DEFAULT_CHECKS,
};

const EXAMPLES: { label: string; value: Partial<AIPlaybookInput> }[] = [
    {
        label: 'Agency',
        value: {
            whatWeDo: 'We design and build websites and run digital marketing for clinics and small healthcare practices.',
            valueProposition: 'Your new website goes live in two weeks, and we look after it every month so you never have to.',
            idealCustomers: 'Clinics with 2–10 doctors who want more patient bookings and a monthly retainer.',
            customerTreatment: 'Long-standing clients get a phone call before any reminder email. Always offer a quick call when something goes wrong.',
            neverDo: 'Never offer discounts over 10%. Never chase a client the same week we delivered work.',
            tone: 'warm',
        },
    },
    {
        label: 'Wholesaler',
        value: {
            whatWeDo: 'We supply packaged foods and staples to retail stores and restaurants across the city.',
            valueProposition: 'Next-day delivery on every order, with credit terms for regular buyers.',
            idealCustomers: 'Stores and restaurants that reorder every week or two.',
            customerTreatment: 'Be direct and businesslike. Regular buyers who slow down get a check-in before they switch suppliers.',
            neverDo: 'Never extend credit beyond 30 days without owner approval.',
            tone: 'professional',
        },
    },
    {
        label: 'Freelancer',
        value: {
            whatWeDo: 'I am an independent brand designer working with early-stage startups.',
            valueProposition: 'A complete brand identity in three weeks, from someone who has done it for 40+ startups.',
            idealCustomers: 'Seed-stage founders preparing for a launch or a fundraise.',
            customerTreatment: 'Keep it friendly and personal. Follow up on past clients when they are likely to raise their next round.',
            neverDo: 'Never send more than one reminder a week.',
            tone: 'friendly',
        },
    },
];

const TONES: { id: PlaybookTone; label: string; greeting: string; closing: string }[] = [
    { id: 'warm', label: 'Warm', greeting: 'Hi Asha,', closing: 'Thanks for being a customer.' },
    { id: 'professional', label: 'Professional', greeting: 'Dear Asha,', closing: 'Kind regards.' },
    { id: 'friendly', label: 'Friendly', greeting: 'Hey Asha!', closing: 'Cheers!' },
];

const inputCls =
    'w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-primary/20 ' +
    'focus:border-primary outline-none transition-all placeholder:text-gray-400 text-sm';

export function AIPlaybookTab() {
    const { showToast } = useToast();
    const [form, setForm] = useState<AIPlaybookInput>(EMPTY);
    const [saved, setSaved] = useState<AIPlaybook | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        aiService.getPlaybook()
            .then((p) => {
                setSaved(p);
                setForm({
                    whatWeDo: p.whatWeDo, valueProposition: p.valueProposition, idealCustomers: p.idealCustomers,
                    customerTreatment: p.customerTreatment, neverDo: p.neverDo, tone: p.tone, checks: { ...DEFAULT_CHECKS, ...p.checks },
                });
            })
            .catch(() => showToast('Could not load your AI playbook.', 'error'))
            .finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const set = <K extends keyof AIPlaybookInput>(key: K, value: AIPlaybookInput[K]) => setForm((f) => ({ ...f, [key]: value }));
    const setCheck = <K extends keyof PlaybookChecks>(name: K, patch: Partial<PlaybookChecks[K]>) =>
        setForm((f) => ({ ...f, checks: { ...f.checks, [name]: { ...f.checks[name], ...patch } } }));

    const dirty = useMemo(() => {
        if (!saved) return true;
        const { configured, updatedAt, checkSummary, ...savedInput } = saved;
        return JSON.stringify(savedInput) !== JSON.stringify(form);
    }, [saved, form]);

    const save = async () => {
        setSaving(true);
        try {
            const p = await aiService.savePlaybook(form);
            setSaved(p);
            setForm({
                whatWeDo: p.whatWeDo, valueProposition: p.valueProposition, idealCustomers: p.idealCustomers,
                customerTreatment: p.customerTreatment, neverDo: p.neverDo, tone: p.tone, checks: p.checks,
            });
            showToast('AI playbook saved. Capita will use it from your next question and in today\'s plan.', 'success');
        } catch (err: any) {
            showToast(err?.message || 'Could not save the playbook.', 'error');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="flex h-48 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>;
    }

    const tone = TONES.find((t) => t.id === form.tone) || TONES[0];

    return (
        <div className="space-y-5">
            {/* Intro */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 to-emerald-900 p-5 text-white">
                <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-emerald-400/20 blur-3xl" />
                <div className="relative flex items-start gap-3">
                    <div className="rounded-xl bg-white/10 p-2"><Sparkles size={18} className="text-emerald-300" /></div>
                    <div>
                        <h3 className="text-sm font-bold">Teach Capita your business</h3>
                        <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-slate-300">
                            Every business runs differently. Tell your AI CFO what you sell, why customers choose you and how you like
                            them treated. It uses this in chat answers, in <span className="font-semibold text-white">Today's plan</span> and
                            in every customer email it drafts.
                        </p>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="flex items-center gap-1 text-[11px] text-slate-400"><Wand2 size={12} /> Start from an example:</span>
                            {EXAMPLES.map((ex) => (
                                <button
                                    key={ex.label}
                                    onClick={() => setForm((f) => ({ ...f, ...ex.value }))}
                                    className="rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/15"
                                >
                                    {ex.label}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Business */}
            <Card icon={Building2} title="Your business" description="What the AI should know before it gives advice.">
                <Area label="What you do" value={form.whatWeDo} max={1000} onChange={(v) => set('whatWeDo', v)}
                    placeholder="e.g. We build websites and run marketing for clinics." />
                <Area label="Value proposition" hint="Why customers choose you. Added to win-back, check-in and upsell emails." value={form.valueProposition} max={600}
                    onChange={(v) => set('valueProposition', v)} placeholder="e.g. Live in two weeks, and we look after it every month." rows={2} />
                <Area label="Ideal customers" value={form.idealCustomers} max={600} onChange={(v) => set('idealCustomers', v)}
                    placeholder="e.g. Clinics with 2–10 doctors who want a monthly retainer." rows={2} />
            </Card>

            {/* Customers */}
            <Card icon={HeartHandshake} title="How to treat customers" description="Shapes the tone and judgement of every draft.">
                <div>
                    <p className="mb-1.5 text-[13px] font-semibold text-text-main">Tone</p>
                    <div className="grid grid-cols-3 gap-2">
                        {TONES.map((t) => (
                            <button
                                key={t.id}
                                onClick={() => set('tone', t.id)}
                                className={`rounded-xl border px-3 py-2 text-left transition ${form.tone === t.id ? 'border-primary bg-primary/5 ring-2 ring-primary/15' : 'border-gray-200 hover:border-gray-300'}`}
                            >
                                <span className="block text-[13px] font-bold text-gray-900">{t.label}</span>
                                <span className="block text-[11px] text-gray-500">“{t.greeting}”</span>
                            </button>
                        ))}
                    </div>
                </div>
                <Area label="How you treat customers" value={form.customerTreatment} max={1000} onChange={(v) => set('customerTreatment', v)}
                    placeholder="e.g. Long-standing clients get a call before any reminder email." />
                <Area label="Never do" hint="Hard lines for the AI. Approvals and safety rules always apply on top." value={form.neverDo} max={600}
                    onChange={(v) => set('neverDo', v)} placeholder="e.g. Never offer discounts over 10%." rows={2} />

                {/* Live preview */}
                <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                    <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-400"><Mail size={11} /> Preview: a check-in email</p>
                    <div className="whitespace-pre-line text-[12px] leading-relaxed text-gray-700">
                        {`${tone.greeting}\n\nWe last worked together on 12 October, and we wanted to check in. How are things going, and is there anything we can help with this month?`}
                        {form.valueProposition.trim() && `\n\n${form.valueProposition.trim()}`}
                        {`\n\n${tone.closing}`}
                    </div>
                </div>
            </Card>

            {/* Checks */}
            <Card icon={Radar} title="Proactive checks" description="What your AI CFO looks for every day. Results appear in Today's plan in the Control Room.">
                <Check label="Overdue invoices" detail="Draft payment reminders for invoices that are past due."
                    on={form.checks.overdue.enabled} onToggle={(v) => setCheck('overdue', { enabled: v })}>
                    <Num label="overdue by at least" suffix="days" value={form.checks.overdue.minDays} min={1} max={365} onChange={(v) => setCheck('overdue', { minDays: v })} />
                    <Num label="worth at least" prefix="₹" value={form.checks.overdue.minAmount} min={0} max={1e9} step={1000} onChange={(v) => setCheck('overdue', { minAmount: v })} />
                </Check>
                <Check label="Customers ordering less than usual" detail="Compares each customer to their own buying rhythm, plus complaints in messages."
                    on={form.checks.churnRisk.enabled} onToggle={(v) => setCheck('churnRisk', { enabled: v })} />
                <Check label="Quiet customers" detail="Check in with anyone who hasn't ordered for a while, even if that's normal for them."
                    on={form.checks.quietCustomers.enabled} onToggle={(v) => setCheck('quietCustomers', { enabled: v })}>
                    <Num label="no order for" suffix="days" value={form.checks.quietCustomers.days} min={7} max={730} onChange={(v) => setCheck('quietCustomers', { days: v })} />
                </Check>
                <Check label="Upsell opportunities" detail="Products that similar customers buy and this customer doesn't."
                    on={form.checks.upsell.enabled} onToggle={(v) => setCheck('upsell', { enabled: v })} />
                <Check label="Recurring billing" detail="Regular buyers who could move to a schedule."
                    on={form.checks.recurring.enabled} onToggle={(v) => setCheck('recurring', { enabled: v })} />
                <Check label="Customer concentration" detail="Warn when a few customers make up too much of your billing."
                    on={form.checks.concentration.enabled} onToggle={(v) => setCheck('concentration', { enabled: v })}>
                    <Num label="top 3 customers above" suffix="% of billing" value={form.checks.concentration.maxSharePct} min={10} max={100} onChange={(v) => setCheck('concentration', { maxSharePct: v })} />
                </Check>
            </Card>

            {/* Save bar */}
            <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gray-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
                <p className="flex items-center gap-1.5 text-[11.5px] text-gray-500">
                    <ShieldCheck size={13} className="text-emerald-600" />
                    The AI treats this as your preferences. Numbers still come from your books, and every action still needs your approval.
                </p>
                <div className="flex items-center gap-3">
                    {saved?.updatedAt && !dirty && (
                        <span className="flex items-center gap-1 text-[11px] text-emerald-600"><CheckCircle2 size={12} /> Saved {new Date(saved.updatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                    )}
                    <button
                        onClick={save}
                        disabled={saving || !dirty}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-[13px] font-bold text-white transition hover:bg-black disabled:opacity-40"
                    >
                        {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                        Save playbook
                    </button>
                </div>
            </div>
        </div>
    );
}

const Card = ({ icon: Icon, title, description, children }: { icon: typeof Building2; title: string; description: string; children: React.ReactNode }) => (
    <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start gap-3">
            <div className="rounded-lg bg-primary/10 p-1.5"><Icon size={16} className="text-primary" /></div>
            <div>
                <h3 className="text-sm font-bold text-text-main">{title}</h3>
                <p className="text-[12px] text-text-muted">{description}</p>
            </div>
        </div>
        <div className="space-y-4">{children}</div>
    </section>
);

const Area = ({ label, hint, value, onChange, placeholder, max, rows = 3 }: {
    label: string; hint?: string; value: string; onChange: (v: string) => void; placeholder?: string; max: number; rows?: number;
}) => (
    <div className="flex flex-col gap-1">
        <div className="flex items-baseline justify-between">
            <label className="text-[13px] font-semibold text-text-main">{label}</label>
            <span className={`text-[10px] ${value.length > max * 0.9 ? 'text-amber-600' : 'text-gray-300'}`}>{value.length}/{max}</span>
        </div>
        <textarea className={`${inputCls} resize-y`} rows={rows} maxLength={max} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        {hint && <p className="text-[11px] text-text-light">{hint}</p>}
    </div>
);

const Check = ({ label, detail, on, onToggle, children }: { label: string; detail: string; on: boolean; onToggle: (v: boolean) => void; children?: React.ReactNode }) => (
    <div className={`rounded-xl border p-3 transition ${on ? 'border-emerald-100 bg-emerald-50/30' : 'border-gray-100'}`}>
        <div className="flex items-start justify-between gap-3">
            <div>
                <p className="text-[13px] font-semibold text-gray-900">{label}</p>
                <p className="text-[11.5px] text-gray-500">{detail}</p>
            </div>
            <button
                role="switch"
                aria-checked={on}
                aria-label={label}
                onClick={() => onToggle(!on)}
                className={`relative h-5 w-9 shrink-0 rounded-full transition ${on ? 'bg-emerald-500' : 'bg-gray-300'}`}
            >
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? 'left-[18px]' : 'left-0.5'}`} />
            </button>
        </div>
        {on && children && <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-2">{children}</div>}
    </div>
);

const Num = ({ label, value, onChange, min, max, step = 1, prefix, suffix }: {
    label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; prefix?: string; suffix?: string;
}) => (
    <label className="flex items-center gap-1.5 text-[12px] text-gray-600">
        <span>{label}</span>
        {prefix && <span className="text-gray-400">{prefix}</span>}
        <input
            type="number"
            className="w-24 rounded-md border border-gray-200 bg-white px-2 py-1 text-[12px] focus:border-primary focus:outline-none"
            value={value}
            min={min}
            max={max}
            step={step}
            onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || min)))}
        />
        {suffix && <span>{suffix}</span>}
    </label>
);

export default AIPlaybookTab;
