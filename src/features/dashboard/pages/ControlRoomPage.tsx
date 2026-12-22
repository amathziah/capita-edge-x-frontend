import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '@/app/providers/DataContext';
import { usePersona } from '@/app/providers/PersonaContext';
import {
    AlertTriangle,
    TrendingUp,
    Clock,
    CheckCircle2,
    Activity,
    Users,
    FileText,
    CreditCard,
    LayoutGrid,
    Network,
    AlertCircle,
    ChevronDown,
    Plus,
    Brain
} from 'lucide-react';
import { CompanyBrain } from '@/features/dashboard/components/CompanyBrain';
import { TodaysBriefing } from '@/features/dashboard/components/TodaysBriefing';
import { motion, AnimatePresence } from 'framer-motion';
import { InvoiceQuickView } from '@/features/invoices/components/InvoiceQuickView';
import { SYNC_STEPS } from '@/shared/utils/aiLoadingSteps';

const getInvoiceBalanceDue = (invoice: any) => {
    const explicitBalance = invoice.balance_due ?? invoice.balanceDue;
    if (explicitBalance !== undefined && explicitBalance !== null) {
        return Number(explicitBalance) || 0;
    }

    const totalAmount = Number(invoice.netReceivable ?? invoice.net_receivable ?? invoice.total ?? 0);
    const amountPaid = Number(invoice.amountPaid ?? invoice.amount_paid ?? 0);
    return Math.max(totalAmount - amountPaid, 0);
};

const isOpenInvoiceStatus = (status?: string) =>
    ['sent', 'partially_paid', 'overdue'].includes((status || '').toLowerCase().trim());

const isOverdueInvoiceStatus = (status?: string) =>
    (status || '').toLowerCase().trim() === 'overdue';

const interactiveMetricCardClass =
    'group relative overflow-hidden rounded-2xl border p-4 sm:p-6 shadow-sm transition-all duration-300 cursor-pointer hover:shadow-lg';

const staticMetricCardClass =
    'group relative overflow-hidden rounded-2xl border p-4 sm:p-6 shadow-sm transition-all duration-300';

const metricValueClass = 'text-xl sm:text-2xl font-bold text-gray-900';
const metricValueStrongClass = 'text-xl sm:text-2xl font-black tracking-tight text-gray-900';
const panelClass =
    'relative overflow-hidden rounded-[28px] border border-emerald-100/60 bg-white/80 p-4 shadow-sm backdrop-blur-xl sm:p-6 lg:p-7';

export const ControlRoom = () => {
    const { businessType, loading: personaLoading } = usePersona();
    const navigate = useNavigate();
    const { invoices, payments, customers, expenses, stats, loading, refreshData } = useData();
    const [viewMode, setViewMode] = useState<'grid' | 'map' | 'brain'>('grid');
    const [currentStep, setCurrentStep] = useState(SYNC_STEPS[0]);
    const [showQuickActions, setShowQuickActions] = useState(false);


    useEffect(() => {
        refreshData(['invoices', 'stats', 'payments', 'customers', 'expenses']);
    }, [refreshData]);

    useEffect(() => {
        const closeMenu = () => setShowQuickActions(false);
        window.addEventListener('click', closeMenu);
        return () => window.removeEventListener('click', closeMenu);
    }, []);

    // Sync Step cycling
    useEffect(() => {
        if (!loading && !personaLoading) {
            setCurrentStep(SYNC_STEPS[0]);
            return;
        }
        let stepIdx = 0;
        const interval = setInterval(() => {
            stepIdx = (stepIdx + 1) % SYNC_STEPS.length;
            setCurrentStep(SYNC_STEPS[stepIdx]);
        }, 1800);
        return () => clearInterval(interval);
    }, [loading, personaLoading]);

    const isSolopreneur = businessType === 'solopreneur';



    const metrics = useMemo(() => {
        const overdue = Array.isArray(invoices) ? invoices.filter(i => isOverdueInvoiceStatus(i.status)) : [];

        // SaaS Specifics
        const monthlyExpenses = Array.isArray(expenses) ? expenses.reduce((sum: number, e: any) => sum + e.amount, 0) : 0;
        const collected = stats.total_revenue ?? (Array.isArray(invoices) ? invoices.filter(i => i.status === 'paid').reduce((sum: number, i: any) => sum + i.total, 0) : 0);
        const runway = monthlyExpenses > 0 ? Math.floor(collected / (monthlyExpenses / 3 || 1)) : 12;

        return {
            overdueInvoices: overdue,
            totalPending: stats.pending_payments ?? (Array.isArray(invoices) ? invoices.filter(i => isOpenInvoiceStatus(i.status)).reduce((sum, i) => sum + getInvoiceBalanceDue(i), 0) : 0),
            totalOverdue: stats.overdue_revenue ?? overdue.reduce((sum, i) => sum + getInvoiceBalanceDue(i), 0),
            totalCollected: collected,
            pendingCount: stats.pending_invoices ?? (Array.isArray(invoices) ? invoices.filter(i => isOpenInvoiceStatus(i.status)).length : 0),
            overdueCount: stats.overdue_invoices ?? overdue.length,
            // SaaS Extensions
            growthRate: 8.4, // Fallback placeholder but ideally calculated from historical stats
            churnRate: 1.2,
            cashRunway: Math.min(runway || 12, 24),
            activeSubscriptions: stats.total_customers ?? (Array.isArray(customers) ? customers.length : 0),
            // Agency Extensions
            retainerUsage: 78,
            unbilledHours: (stats.pending_invoices ?? 0) * 8
        };
    }, [invoices, stats, expenses, customers]);

    const {
        overdueInvoices,
        totalPending,
        totalOverdue,
        totalCollected,
        pendingCount,
        overdueCount,
        growthRate,
        churnRate,
        cashRunway,
        activeSubscriptions,
        retainerUsage,
        unbilledHours
    } = metrics;

    const activityFeed = useMemo(() => {
        return {
            recentPayments: Array.isArray(payments) ? payments.slice(0, 3) : [],
            recentInvoices: Array.isArray(invoices) ? invoices.filter(i => i.status !== 'overdue').slice(0, 3) : []
        };
    }, [payments, invoices]);

    const { recentPayments, recentInvoices } = activityFeed;

    const quickActions = [
        { label: 'Create Invoice', href: '/dashboard/invoices/new' },
        { label: 'Record Payment', href: '/dashboard/payments' },
        { label: 'Add Customer', href: '/dashboard/customers' },
        { label: 'Log Expense', href: '/dashboard/expenses' },
    ];

    const solopreneurMetrics = useMemo(() => {
        if (!isSolopreneur) return null;

        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();

        const isInCurrentMonth = (dateStr?: string) => {
            if (!dateStr) return false;
            const d = new Date(dateStr);
            return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
        };

        // 1. Total Invoiced (This Month)
        const monthlyInvoices = invoices.filter(i => isInCurrentMonth(i.date) && i.status !== 'draft');
        const totalInvoicedMonth = monthlyInvoices.reduce((sum, i) => sum + (i.total || 0), 0);

        // 2. True overdue list based on resolved invoice status from API
        const overdueList = invoices.filter(i => isOverdueInvoiceStatus(i.status));
        const totalOverdueAmount = overdueList.reduce((sum, i) => sum + getInvoiceBalanceDue(i), 0);
        
        // 3. Cash Collected (This Month)
        const monthlyPayments = payments.filter(p => isInCurrentMonth(p.date || p.createdAt));
        const totalCollectedMonth = monthlyPayments.reduce((sum, p) => sum + (p.amount || 0), 0);
        
        // Collection rate calculation
        const collectionRate = totalInvoicedMonth > 0 ? Math.round((totalCollectedMonth / totalInvoicedMonth) * 100) : 0;

        // 4. Net Receivable (Total Unpaid Pipeline)
        const unpaidInvoices = invoices.filter(i => isOpenInvoiceStatus(i.status));
        const netReceivableTotal = unpaidInvoices.reduce((sum, i) => sum + getInvoiceBalanceDue(i), 0);

        // Who Owes Me - Full accurate list
        const whoOwesMe = [...overdueList]
            .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''))
            .slice(0, 10); // Expanded for better visibility


        return {
            totalInvoicedMonth,
            totalOverdueAmount,
            overdueCount: overdueList.length,
            totalCollectedMonth,
            collectionRate,
            netReceivableTotal,
            whoOwesMe
        };
    }, [invoices, payments, isSolopreneur]);

    if ((loading && invoices.length === 0) || personaLoading) {
        return (
            <div className="flex min-h-[60vh] flex-col items-center justify-center space-y-4 bg-gray-50/50 px-4 py-10 sm:p-12">
                <div className="relative mb-8">
                    <div className="w-20 h-20 border-4 border-emerald-400 border-dotted rounded-full animate-spin [animation-duration:3s]"></div>
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-12 h-12 bg-emerald-500 rounded-full opacity-10 animate-ping [animation-duration:1.5s]"></div>
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div className="w-3 h-3 bg-emerald-600 rounded-full shadow-[0_0_15px_rgba(16,185,129,0.5)]"></div>
                    </div>
                </div>
                <div className="space-y-2 text-center">
                    <h3 className="text-sm font-semibold tracking-widest text-emerald-800 uppercase">{currentStep}</h3>
                    <div className="flex justify-center gap-1">
                        <span className="w-1 h-1 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.3s]"></span>
                        <span className="w-1 h-1 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.15s]"></span>
                        <span className="w-1 h-1 bg-emerald-400 rounded-full animate-bounce"></span>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="relative h-full w-full">
            <div className="absolute inset-0 -z-10 bg-[radial-gradient(circle_at_top,_#e8f5e9_0%,_#f1f8f6_45%,_#f6fbf7_100%)]"></div>
            <div className="absolute -top-16 -right-16 h-64 w-64 rounded-full bg-emerald-200/40 blur-3xl -z-10"></div>
            <div className="absolute bottom-10 left-10 h-72 w-72 rounded-full bg-emerald-200/30 blur-[110px] -z-10"></div>

            <div className="mx-auto max-w-7xl px-3 pb-8 pt-4 sm:px-4 sm:pb-10 sm:pt-5 lg:px-8 lg:pt-8">
                {/* Header */}
                <motion.div
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4 }}
                    className="mb-6 flex flex-col gap-4 sm:mb-8 md:flex-row md:items-center md:justify-between"
                >
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-600 sm:text-xs sm:tracking-[0.2em]">
                            {isSolopreneur ? "Control Room" : "Mission Control"}
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                        </div>
                        <h1 className="mt-2 text-2xl font-black tracking-tight text-gray-900 sm:text-3xl">
                            {isSolopreneur ? "Control Room" : "Control Room"}
                        </h1>
                        <p className="mt-1 text-[11px] font-bold tracking-wide text-gray-500 sm:text-xs">
                            {isSolopreneur ? "Your financial overview" : `${businessType || 'New'} Persona Matrix Active`}
                        </p>
                        {isSolopreneur && (
                            <p className="mt-2 max-w-2xl text-[11px] font-medium text-gray-400 sm:text-xs">
                                Monthly cards show this month. Overdue shows unpaid late invoices across your workspace right now.
                            </p>
                        )}
                    </div>
                    <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
                        <div className="flex w-full items-center justify-center rounded-xl border border-gray-200 bg-white p-1 shadow-sm sm:w-auto sm:justify-start">
                            <button
                                onClick={() => setViewMode('grid')}
                                className={`flex min-h-[44px] flex-1 items-center justify-center rounded-lg px-3 transition-all sm:min-w-[44px] sm:flex-none sm:px-2 ${viewMode === 'grid' ? 'bg-gray-100 text-gray-900 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                title="Grid View"
                            >
                                <LayoutGrid size={18} />
                            </button>
                                <button
                                    onClick={() => setViewMode('map')}
                                    className={`flex min-h-[44px] flex-1 items-center justify-center rounded-lg px-3 transition-all sm:min-w-[44px] sm:flex-none sm:px-2 ${viewMode === 'map' ? 'bg-emerald-50 text-emerald-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                    title="Workflow Map"
                                >
                                    <Network size={18} />
                                </button>
                                <button
                                    onClick={() => setViewMode('brain')}
                                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3 transition-all sm:flex-none ${viewMode === 'brain' ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-sm' : 'text-gray-400 hover:text-gray-600'}`}
                                    title="Company Brain"
                                >
                                    <Brain size={18} />
                                    <span className="text-xs font-bold">Brain</span>
                                </button>
                        </div>

                        <div className="relative w-full sm:w-auto">
                            <button
                                onClick={(event) => {
                                    event.stopPropagation();
                                    setShowQuickActions((value) => !value);
                                }}
                                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white shadow-xl shadow-slate-900/10 transition hover:bg-black sm:w-auto sm:justify-start"
                            >
                                <Plus size={16} />
                                Quick Action
                                <ChevronDown size={16} className={`transition-transform ${showQuickActions ? 'rotate-180' : ''}`} />
                            </button>

                            {showQuickActions && (
                                <div
                                    onClick={(event) => event.stopPropagation()}
                                    className="absolute left-0 right-0 top-[calc(100%+10px)] z-20 rounded-2xl border border-gray-200 bg-white p-2 shadow-2xl shadow-slate-900/10 sm:left-auto sm:right-0 sm:w-56"
                                >
                                    {quickActions.map((action) => (
                                        <button
                                            key={action.label}
                                            onClick={() => {
                                                setShowQuickActions(false);
                                                navigate(action.href);
                                            }}
                                            className="flex min-h-[44px] w-full items-center rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-slate-900"
                                        >
                                            {action.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </motion.div>

                <div className="mb-6 sm:mb-8"><TodaysBriefing /></div>

                <AnimatePresence mode="wait">
                    {viewMode === 'brain' ? (
                        <motion.div
                            key="brain"
                            initial={{ opacity: 0, scale: 0.98 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.98 }}
                        >
                            <CompanyBrain />
                        </motion.div>
                    ) : viewMode === 'map' ? (
                        <motion.div
                            key="map"
                            initial={{ opacity: 0, scale: 0.98 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.98 }}
                            className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
                        >
                            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
                                <h3 className="text-sm font-bold text-gray-900">Invoice Snapshot</h3>
                                <button
                                    onClick={() => navigate('/dashboard/invoices')}
                                    className="text-xs font-semibold text-teal-600 hover:text-teal-700 transition-colors"
                                >
                                    View all →
                                </button>
                            </div>
                            <InvoiceQuickView invoices={invoices} />
                        </motion.div>
                    ) : (
                        <motion.div
                            key="grid"
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -12 }}
                        >
                            {/* SaaS Metrics or Standard Stats Grid */}
                            <div className={`mb-8 grid grid-cols-1 gap-4 sm:mb-10 sm:gap-5 md:grid-cols-2 ${isSolopreneur ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
                                {businessType === 'subscription' ? (
                                    <>
                                        {/* Card 1: MRR */}
                                        <div
                                            onClick={() => navigate('/dashboard/invoices')}
                                            className={`${interactiveMetricCardClass} border-indigo-100 bg-gradient-to-br from-white to-indigo-50/30 hover:border-indigo-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-indigo-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <Activity size={20} />
                                                    </div>
                                                    <div className="flex items-center text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-100">
                                                        <TrendingUp size={12} className="mr-1" /> +{growthRate}%
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Monthly Recurring Revenue</p>
                                                    <h3 className={metricValueClass}>₹{(totalCollected / 1000).toFixed(1)}k</h3>
                                                    <p className="text-sm text-indigo-600 mt-2 font-medium">Growth Mode Active</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card 2: Churn Rate */}
                                        <div
                                            onClick={() => navigate('/dashboard/customers')}
                                            className={`${interactiveMetricCardClass} border-rose-100 bg-gradient-to-br from-white to-rose-50/30 hover:border-rose-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-rose-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-rose-100 text-rose-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <AlertTriangle size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Churn Rate</p>
                                                    <h3 className={metricValueClass}>{churnRate}%</h3>
                                                    <p className="text-sm text-rose-600 mt-2 font-medium">Below Target (1.5%)</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card 3: Cash Runway */}
                                        <div
                                            className={`${interactiveMetricCardClass} border-emerald-100 bg-gradient-to-br from-white to-emerald-50/30 hover:border-emerald-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <Activity size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Cash Runway</p>
                                                    <h3 className={metricValueClass}>{cashRunway} Months</h3>
                                                    <div className="w-full bg-gray-100 h-2 rounded-full mt-4 overflow-hidden">
                                                        <div className="bg-gradient-to-r from-emerald-400 to-teal-600 h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, (cashRunway / 12) * 100)}%` }} />
                                                    </div>
                                                    <p className="text-sm text-emerald-600 mt-2 font-medium">Status: {cashRunway > 6 ? 'Stable' : 'Critical'}</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card 4: Active Subs */}
                                        <div
                                            onClick={() => navigate('/dashboard/customers')}
                                            className={`${interactiveMetricCardClass} border-emerald-100 bg-gradient-to-br from-white to-emerald-50/30 hover:border-emerald-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <Users size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Active Subscriptions</p>
                                                    <h3 className={metricValueClass}>{activeSubscriptions}</h3>
                                                    <p className="text-sm text-emerald-600 mt-2 font-medium">Investor View Active</p>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                ) : businessType === 'services_firm' ? (
                                    <>
                                        {/* Agency Card 1: Pending Revenue */}
                                        <div
                                            onClick={() => navigate('/dashboard/invoices')}
                                            className={`${interactiveMetricCardClass} border-emerald-100 bg-gradient-to-br from-white to-emerald-50/30 hover:border-emerald-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <FileText size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Pending Revenue</p>
                                                    <h3 className={metricValueClass}>₹{(totalPending / 1000).toFixed(1)}k</h3>
                                                    <p className="text-sm text-emerald-600 mt-2 font-medium">{pendingCount} active invoices</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Agency Card 2: Cash Collected */}
                                        <div
                                            onClick={() => navigate('/dashboard/payments')}
                                            className={`${interactiveMetricCardClass} border-emerald-100 bg-gradient-to-br from-white to-emerald-50/30 hover:border-emerald-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <Activity size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Cash Collected</p>
                                                    <h3 className={metricValueClass}>₹{(totalCollected / 1000).toFixed(1)}k</h3>
                                                    <p className="text-sm text-emerald-600 mt-2 font-medium">This month</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Agency Card 3: Retainer Usage */}
                                        <div
                                            className={`${interactiveMetricCardClass} border-indigo-100 bg-gradient-to-br from-white to-indigo-50/30 hover:border-indigo-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-indigo-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-indigo-100 text-indigo-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <Clock size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Retainer Usage</p>
                                                    <h3 className={metricValueClass}>{retainerUsage}%</h3>
                                                    <div className="w-full bg-gray-100 h-2 rounded-full mt-4 overflow-hidden">
                                                        <div className="bg-gradient-to-r from-indigo-500 to-purple-600 h-full rounded-full" style={{ width: `${retainerUsage}%` }} />
                                                    </div>
                                                    <p className="text-sm text-indigo-600 mt-2 font-medium">Avg. across clients</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Agency Card 4: Unbilled Hours */}
                                        <div
                                            className={`${interactiveMetricCardClass} border-amber-100 bg-gradient-to-br from-white to-amber-50/30 hover:border-amber-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-amber-100/40 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-amber-100 text-amber-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <Users size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Unbilled Hours</p>
                                                    <h3 className={`${metricValueStrongClass} text-center`}>
                                                        {unbilledHours}h
                                                    </h3>
                                                    <p className="text-sm text-amber-600 mt-2 font-medium">Ready to invoice</p>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                ) : isSolopreneur && solopreneurMetrics ? (
                                    <>
                                        {/* Card 1: Total Invoiced */}
                                        <div
                                            className={`${staticMetricCardClass} border-gray-100 bg-white`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-gray-50 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-gray-100 text-gray-600 rounded-xl group-hover:scale-110 transition-transform">
                                                        <FileText size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Invoiced This Month</p>
                                                    <h3 className={metricValueStrongClass}>₹{solopreneurMetrics.totalInvoicedMonth.toLocaleString()}</h3>
                                                    <p className="text-xs text-gray-500 mt-2 font-medium">Invoices dated in the current month</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card 2: Overdue */}
                                        <div
                                            className={`${staticMetricCardClass} border-amber-100 bg-white`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-amber-50 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-amber-100 text-amber-600 rounded-xl group-hover:scale-110 transition-transform">
                                                        <AlertTriangle size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-amber-600 uppercase tracking-widest mb-1">Total Overdue Now</p>
                                                    <h3 className={metricValueStrongClass}>₹{solopreneurMetrics.totalOverdueAmount.toLocaleString()}</h3>
                                                    <p className="text-xs text-amber-600 mt-2 font-bold">{solopreneurMetrics.overdueCount} late invoices still unpaid</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Card 3: Cash Collected */}
                                        <div
                                            className={`${staticMetricCardClass} border-emerald-100 bg-white`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-50 rounded-full blur-2xl" />
                                            <div className="relative">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform">
                                                        <CheckCircle2 size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Collected This Month</p>
                                                    <h3 className={metricValueStrongClass}>₹{solopreneurMetrics.totalCollectedMonth.toLocaleString()}</h3>
                                                    <p className="text-xs text-emerald-600 mt-2 font-medium">{solopreneurMetrics.collectionRate}% of this month&apos;s invoiced amount</p>
                                                </div>
                                            </div>
                                        </div>


                                    </>
                                ) : (
                                    <>
                                        {/* Default Card 1: Pending Revenue */}
                                        <div
                                            onClick={() => navigate('/dashboard/invoices')}
                                            className={`${interactiveMetricCardClass} border-emerald-100 bg-white hover:border-emerald-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-100/40 rounded-full blur-2xl" />
                                            <div className="relative text-left">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <FileText size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Pending Revenue</p>
                                                    <h3 className={metricValueClass}>₹{(totalPending / 1000).toFixed(1)}k</h3>
                                                    <p className="text-sm text-emerald-600 mt-2 font-medium">{pendingCount} invoices pending</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Default Card 2: Action Required */}
                                        <div
                                            onClick={() => navigate('/dashboard/invoices')}
                                            className={`${interactiveMetricCardClass} border-emerald-100 bg-white hover:border-emerald-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-100/40 rounded-full blur-2xl" />
                                            {overdueCount > 0 && <div className="absolute top-4 right-4 w-2.5 h-2.5 bg-amber-500 rounded-full animate-pulse shadow-lg shadow-amber-500/50" />}
                                            <div className="relative text-left">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-amber-100 text-amber-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <AlertTriangle size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Action Required</p>
                                                    <h3 className={metricValueClass}>₹{(totalOverdue / 1000).toFixed(1)}k</h3>
                                                    <p className="text-sm text-amber-600 mt-2 font-medium">{overdueCount} overdue payments</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Default Card 3: Collected */}
                                        <div
                                            onClick={() => navigate('/dashboard/payments')}
                                            className={`${interactiveMetricCardClass} border-emerald-100 bg-white hover:border-emerald-200`}
                                        >
                                            <div className="absolute -top-8 -right-8 w-24 h-24 bg-emerald-100/40 rounded-full blur-2xl" />
                                            <div className="relative text-left">
                                                <div className="flex justify-between items-start mb-4">
                                                    <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:scale-110 transition-transform duration-200">
                                                        <Activity size={20} />
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-1">Cash Collected</p>
                                                    <h3 className={metricValueClass}>₹{(totalCollected / 1000).toFixed(1)}k</h3>
                                                    <p className="text-sm text-emerald-600 mt-2 font-medium">This year</p>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3 lg:gap-8">
                                {/* Left Column: Monitoring (Hidden for Solopreneurs) */}
                                {!isSolopreneur && (
                                    <div className={`lg:col-span-2 ${panelClass}`}>
                                        <div className="absolute top-0 right-0 w-64 h-64 bg-emerald-100/20 rounded-full blur-3xl -z-10 transform translate-x-1/2 -translate-y-1/2"></div>
                                        <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-center sm:justify-between">
                                            <h2 className="flex items-center gap-2 text-base font-bold text-gray-900 sm:text-lg">
                                                <Activity size={18} className="text-emerald-500" />
                                                Live Monitoring
                                            </h2>
                                            <span className="inline-flex items-center self-start rounded-lg border border-emerald-100 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-600 sm:self-auto sm:text-xs">
                                                <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full mr-2 animate-pulse"></div>
                                                Systems Nominal
                                            </span>
                                        </div>

                                        <div className="space-y-4 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                                            {recentPayments.map((pay) => (
                                                <div key={pay.id} className="flex items-start gap-3 rounded-2xl border border-emerald-100 bg-white/70 p-3.5 shadow-sm transition-colors hover:border-emerald-200 sm:gap-4 sm:p-4">
                                                    <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg shrink-0"><CreditCard size={16} /></div>
                                                    <div className="min-w-0">
                                                        <h3 className="text-sm font-bold text-gray-900">Payment Received</h3>
                                                        <p className="mt-0.5 text-sm text-gray-500">₹{pay.amount.toLocaleString()} via {pay.method}</p>
                                                        <span className="text-xs text-emerald-500 mt-2 block">{new Date(pay.createdAt || 0).toLocaleTimeString()}</span>
                                                    </div>
                                                </div>
                                            ))}
                                            {overdueInvoices.slice(0, 2).map((inv) => (
                                                <div key={inv.id} className="group flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-100 bg-white/70 p-3.5 shadow-sm transition-colors hover:border-amber-200 sm:gap-4 sm:p-4" onClick={() => navigate('/dashboard/invoices')}>
                                                    <div className="p-2 bg-amber-100 text-amber-600 rounded-lg shrink-0 group-hover:scale-110 transition-transform"><AlertTriangle size={16} /></div>
                                                    <div className="min-w-0">
                                                        <h3 className="text-sm font-bold text-gray-900">Collection Alert</h3>
                                                        <p className="mt-0.5 text-sm text-gray-500">#{inv.invoiceNumber} for {inv.buyer?.name} is overdue.</p>
                                                        <span className="text-xs text-amber-500 mt-2 block font-medium">Action: Send Follow-up</span>
                                                    </div>
                                                </div>
                                            ))}
                                            {recentInvoices.map((inv) => (
                                                <div key={inv.id} className="flex items-start gap-3 rounded-2xl border border-emerald-100 bg-white/70 p-3.5 shadow-sm transition-colors hover:border-emerald-200 sm:gap-4 sm:p-4">
                                                    <div className="p-2 bg-emerald-100 text-emerald-600 rounded-lg shrink-0"><CheckCircle2 size={16} /></div>
                                                    <div className="min-w-0">
                                                        <h3 className="text-sm font-bold text-gray-900">Invoice {inv.status === 'draft' ? 'Draft' : 'Sent'}</h3>
                                                        <p className="mt-0.5 text-sm text-gray-500">#{inv.invoiceNumber} to {inv.buyer?.name} - ₹{inv.total.toLocaleString()}</p>
                                                        <span className="text-xs text-gray-400 mt-2 block">{new Date(inv.createdAt || new Date()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}

                                {/* Priority Queue (Always shown, full width for solopreneurs) */}
                                <div className={`${isSolopreneur ? 'lg:col-span-3' : 'lg:col-span-1'} ${panelClass}`}>
                                    <h2 className="mb-5 flex flex-col gap-3 text-base font-bold text-gray-900 sm:mb-6 sm:flex-row sm:items-center sm:justify-between sm:text-lg">
                                        <div className="flex items-center gap-2">
                                            <div className="p-2 bg-amber-50 text-amber-600 rounded-lg">
                                                <AlertCircle size={18} />
                                            </div>
                                            {isSolopreneur ? "Who Owes Me" : (businessType === 'subscription' ? 'Failed Subscriptions' : 'Priority Queue')}
                                        </div>
                                        {isSolopreneur && solopreneurMetrics && (
                                            <span className="inline-flex self-start rounded-full border border-amber-100 bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-tighter text-amber-600 sm:self-auto">
                                                {solopreneurMetrics.overdueCount} Pending Actions
                                            </span>
                                        )}
                                    </h2>

                                    <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                                        {isSolopreneur && solopreneurMetrics && solopreneurMetrics.whoOwesMe.length > 0 ? (
                                            solopreneurMetrics.whoOwesMe.map((inv) => {
                                                const dueDate = new Date(inv.dueDate);
                                                const diff = Math.floor((new Date().getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
                                                
                                                return (
                                                    <div key={inv.id} className="group flex flex-col gap-3 rounded-2xl border border-gray-100 p-4 transition hover:bg-gray-50 sm:flex-row sm:items-center sm:justify-between">
                                                        <div className="flex items-center gap-3 sm:gap-4">
                                                            <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-500 uppercase">
                                                                {inv.buyer?.name?.substring(0, 2) || "C"}
                                                            </div>
                                                            <div className="min-w-0">
                                                                <div className="text-sm font-bold text-gray-900">{inv.buyer?.name || "Customer"}</div>
                                                                <div className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{diff} days overdue</div>
                                                            </div>
                                                        </div>
                                                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
                                                            <div className="text-left sm:text-right">
                                                                <div className="text-sm font-black text-gray-900">₹{getInvoiceBalanceDue(inv).toLocaleString()}</div>
                                                                <div className="text-[10px] text-amber-500 font-bold uppercase">Overdue</div>
                                                            </div>
                                                            <button 
                                                                disabled 
                                                                className="min-h-[40px] rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-emerald-600 opacity-50 cursor-not-allowed sm:w-auto"
                                                            >
                                                                Remind
                                                            </button>
                                                        </div>
                                                    </div>
                                                );
                                            })
                                        ) : overdueInvoices.length > 0 ? (
                                            overdueInvoices.map((inv) => (
                                                <div key={inv.id} className="group flex cursor-pointer flex-col gap-2 rounded-2xl border border-gray-100 p-3 transition hover:border-amber-100 hover:bg-amber-50/50 sm:flex-row sm:items-center sm:justify-between" onClick={() => navigate('/dashboard/invoices')}>
                                                    <div className="flex items-center gap-3">
                                                        <div className="w-1.5 h-1.5 rounded-full bg-amber-500 group-hover:scale-125 transition-transform"></div>
                                                        <div className="min-w-0">
                                                            <div className="text-sm font-semibold text-gray-900">{inv.buyer?.name}</div>
                                                            <div className="text-xs text-gray-500">{inv.invoiceNumber}</div>
                                                        </div>
                                                    </div>
                                                    <div className="text-left sm:text-right">
                                                        <div className="text-sm font-bold text-gray-900">₹{getInvoiceBalanceDue(inv).toLocaleString()}</div>
                                                        <div className="text-xs text-amber-500 group-hover:font-medium">Overdue</div>
                                                    </div>
                                                </div>
                                            ))
                                        ) : (
                                            <div className="rounded-2xl border-2 border-dashed border-gray-100 bg-gray-50/50 py-10 text-center sm:py-12">
                                                <h3 className="text-sm font-bold text-gray-900">
                                                    {isSolopreneur ? "No overdue invoices — you're all caught up!" : "No urgent items."}
                                                </h3>
                                                <p className="text-xs text-gray-400 mt-1">Check back later for updates</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>
        </div>
    );
};
