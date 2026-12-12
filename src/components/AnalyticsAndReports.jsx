import { useMemo, useState } from "react";
import { exportExpensesToCSV, exportExpensesToPDF } from "../utils/reportExport";

const RANGES = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "all", label: "All time", days: null },
];
const money = (value) => `₹${(Number(value) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const localISO = (date) => {
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};
const monthLabel = (key) => new Date(`${key}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });

export default function AnalyticsAndReports({
  expenses = [], categories = [], funds = [], balanceAdjustments = [], startingBalance = 0,
  lowBalanceThreshold = 500, darkMode = false, userEmail = "",
}) {
  const [rangeId, setRangeId] = useState("30d");
  const [categoryId, setCategoryId] = useState("all");
  const [fundId, setFundId] = useState("all");
  const activeRange = RANGES.find((range) => range.id === rangeId) || RANGES[1];

  const filteredExpenses = useMemo(() => {
    const cutoff = activeRange.days ? new Date() : null;
    if (cutoff) cutoff.setDate(cutoff.getDate() - (activeRange.days - 1));
    const cutoffKey = cutoff ? localISO(cutoff) : null;
    return expenses.filter((expense) => {
      const date = String(expense.expense_date || "").slice(0, 10);
      return (!cutoffKey || date >= cutoffKey) &&
        (categoryId === "all" || expense.category_id === categoryId) &&
        (fundId === "all" || (fundId === "unassigned" ? !expense.fund_id : expense.fund_id === fundId));
    });
  }, [expenses, activeRange.days, categoryId, fundId]);

  const total = useMemo(() => filteredExpenses.reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0), [filteredExpenses]);
  const dailyAverage = total / Math.max(1, new Set(filteredExpenses.map((expense) => String(expense.expense_date || "").slice(0, 10))).size);
  const largestExpense = filteredExpenses.reduce((largest, expense) => Number(expense.amount) > Number(largest?.amount || 0) ? expense : largest, null);
  const categoryTotals = useMemo(() => {
    const map = new Map();
    filteredExpenses.forEach((expense) => {
      const id = expense.category_id || "uncategorized";
      const known = categories.find((category) => category.id === id);
      const current = map.get(id) || { id, name: known?.name || expense.categories?.name || "Uncategorized", color: known?.color_hex || expense.categories?.color_hex || "#64748b", total: 0 };
      current.total += Number(expense.amount) || 0;
      map.set(id, current);
    });
    return [...map.values()].sort((a, b) => b.total - a.total).map((item) => ({ ...item, pct: total ? item.total / total * 100 : 0 }));
  }, [filteredExpenses, categories, total]);

  const trend = useMemo(() => {
    const count = activeRange.days || 30;
    const days = Math.min(count, 90);
    const keys = Array.from({ length: days }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (days - index - 1));
      return localISO(date);
    });
    const map = new Map(keys.map((key) => [key, 0]));
    filteredExpenses.forEach((expense) => {
      const key = String(expense.expense_date || "").slice(0, 10);
      if (map.has(key)) map.set(key, map.get(key) + (Number(expense.amount) || 0));
    });
    return keys.map((key) => ({ key, value: map.get(key) || 0 }));
  }, [filteredExpenses, activeRange.days]);

  const monthly = useMemo(() => {
    const map = new Map();
    expenses.forEach((expense) => {
      const key = String(expense.expense_date || "").slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(key)) return;
      map.set(key, (map.get(key) || 0) + (Number(expense.amount) || 0));
    });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([key, value]) => ({ key, value }));
  }, [expenses]);

  const card = `rounded-2xl border p-4 sm:p-5 ${darkMode ? "border-white/10 bg-slate-900/80" : "border-slate-200 bg-white"}`;
  const muted = "text-xs opacity-60";
  const chartW = 680;
  const chartH = 220;
  const maxTrend = Math.max(1, ...trend.map((point) => point.value));
  const points = trend.map((point, index) => `${trend.length < 2 ? chartW / 2 : 24 + index * (chartW - 48) / (trend.length - 1)},${chartH - 24 - (point.value / maxTrend) * (chartH - 48)}`).join(" ");
  let running = 0;
  const donut = categoryTotals.map((item) => {
    const start = running;
    running += item.pct;
    return `${item.color} ${start}% ${running}%`;
  }).join(", ");
  const numericStarting = Number(startingBalance) || 0;
  const threshold = Math.max(0, Number(lowBalanceThreshold) || 0);

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="text-lg font-bold">Spending analytics</h2><p className={muted}>Insights calculated from your recorded expense transactions</p></div>
        <div className="flex flex-wrap gap-2">
          <div className="flex rounded-xl bg-slate-500/10 p-1">{RANGES.map((range) => <button key={range.id} type="button" onClick={() => setRangeId(range.id)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${rangeId === range.id ? "bg-emerald-600 text-white" : "opacity-70 hover:opacity-100"}`}>{range.label}</button>)}</div>
          <select aria-label="Filter by category" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} className="rounded-xl border border-slate-500/20 bg-transparent px-3 py-2 text-xs"><option value="all">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
          <select aria-label="Filter by fund" value={fundId} onChange={(event) => setFundId(event.target.value)} className="rounded-xl border border-slate-500/20 bg-transparent px-3 py-2 text-xs"><option value="all">All funds</option><option value="unassigned">Historical / unassigned</option>{funds.map((fund) => <option key={fund.id} value={fund.id}>{fund.name}</option>)}</select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <article className={card}><p className={muted}>Total spending · {activeRange.label}</p><p className="mt-2 text-2xl font-bold tabular-nums">{money(total)}</p><p className={`${muted} mt-1`}>{filteredExpenses.length} transactions</p></article>
        <article className={card}><p className={muted}>Average per active spending day</p><p className="mt-2 text-2xl font-bold tabular-nums">{money(dailyAverage)}</p><p className={`${muted} mt-1`}>Based on days with recorded expenses</p></article>
        <article className={card}><p className={muted}>Largest expense</p><p className="mt-2 text-2xl font-bold tabular-nums">{money(largestExpense?.amount || 0)}</p><p className={`${muted} mt-1 truncate`}>{largestExpense?.description || largestExpense?.categories?.name || "No expenses in this range"}</p></article>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <article className={`${card} xl:col-span-3`}>
          <div className="mb-4 flex items-start justify-between gap-3"><div><h3 className="font-bold">Spending trend</h3><p className={muted}>Daily totals · hover a point for the exact amount</p></div><span className="rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-600">₹ INR</span></div>
          {filteredExpenses.length === 0 ? <p className="py-16 text-center text-sm opacity-60">No expenses match this filter.</p> : <div className="w-full overflow-hidden"><svg viewBox={`0 0 ${chartW} ${chartH}`} role="img" aria-label="Daily spending line chart" className="h-auto w-full overflow-visible">
            {[0, 1, 2, 3].map((line) => { const y = 20 + line * 55; return <g key={line}><line x1="24" x2="656" y1={y} y2={y} stroke="currentColor" opacity=".10" strokeDasharray="4 5"/><text x="4" y={y + 4} fill="currentColor" opacity=".45" fontSize="10">{Math.round(maxTrend * (1 - line / 4))}</text></g>; })}
            <polyline points={points} fill="none" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            {trend.map((point, index) => { const x = trend.length < 2 ? chartW / 2 : 24 + index * (chartW - 48) / (trend.length - 1); const y = chartH - 24 - (point.value / maxTrend) * (chartH - 48); return <g key={point.key}><circle cx={x} cy={y} r="5" fill="#10b981" stroke={darkMode ? "#0f172a" : "white"} strokeWidth="2"><title>{`${point.key}: ${money(point.value)}`}</title></circle></g>; })}
          </svg><div className="mt-1 flex justify-between text-[10px] opacity-50"><span>{trend[0]?.key}</span><span>{trend[Math.floor((trend.length - 1) / 2)]?.key}</span><span>{trend.at(-1)?.key}</span></div></div>}
        </article>

        <article className={`${card} xl:col-span-2`}>
          <h3 className="font-bold">Category breakdown</h3><p className={`${muted} mt-1`}>Share of spending in selected range</p>
          {categoryTotals.length === 0 ? <p className="py-14 text-center text-sm opacity-60">No category data available.</p> : <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row xl:flex-col 2xl:flex-row">
            <div className="relative h-40 w-40 shrink-0 rounded-full" style={{ background: `conic-gradient(${donut})` }}><div className={`absolute inset-5 grid place-content-center rounded-full ${darkMode ? "bg-slate-900" : "bg-white"}`}><span className="text-center text-[10px] opacity-55">TOTAL</span><strong className="max-w-[90px] text-center text-sm tabular-nums">{money(total)}</strong></div></div>
            <div className="w-full space-y-2">{categoryTotals.slice(0, 7).map((item) => <div key={item.id} className="flex items-center justify-between gap-2 text-xs"><span className="flex min-w-0 items-center gap-2"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} /><span className="truncate">{item.name}</span></span><span className="shrink-0 font-semibold tabular-nums">{item.pct.toFixed(1)}%</span></div>)}</div>
          </div>}
        </article>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <article className={card}>
          <h3 className="font-bold">Spending by fund</h3><p className={muted}>Expenses assigned to each fund in the selected range</p>
          <div className="mt-3 space-y-2">
            {funds.map((fund) => {
              const value = filteredExpenses.filter((expense) => expense.fund_id === fund.id).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0);
              return <div key={fund.id} className="flex justify-between gap-3 text-xs"><span>{fund.name}{!fund.is_active ? " (inactive)" : ""}</span><strong className="tabular-nums">{money(value)}</strong></div>;
            })}
            <div className="flex justify-between gap-3 border-t border-slate-500/15 pt-2 text-xs"><span>Historical / unassigned</span><strong className="tabular-nums">{money(filteredExpenses.filter((expense) => !expense.fund_id).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0))}</strong></div>
          </div>
        </article>
        <article className={card}>
          <h3 className="font-bold">Spending by payment method</h3><p className={muted}>How payments were made · transfers excluded</p>
          <div className="mt-3 space-y-2">
            {[...new Set(filteredExpenses.map((expense) => expense.payment_method || "Other"))].sort().map((method) => <div key={method} className="flex justify-between gap-3 text-xs"><span>{method}</span><strong className="tabular-nums">{money(filteredExpenses.filter((expense) => (expense.payment_method || "Other") === method).reduce((sum, expense) => sum + (Number(expense.amount) || 0), 0))}</strong></div>)}
          </div>
        </article>
      </div>

      <article className={card}>
        <div className="mb-4"><h3 className="font-bold">Monthly spending comparison</h3><p className={muted}>Last six calendar months · based on all recorded expenses</p></div>
        {monthly.length === 0 ? <p className="py-10 text-center text-sm opacity-60">No monthly data available yet.</p> : <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">{monthly.map((item) => { const max = Math.max(1, ...monthly.map((month) => month.value)); return <div key={item.key} className="flex min-w-0 flex-col items-center gap-2"><div className="flex h-32 w-full items-end rounded-xl bg-slate-500/5 p-2"><div title={`${monthLabel(item.key)}: ${money(item.value)}`} className="w-full rounded-lg bg-emerald-500/80 transition-all" style={{ height: `${Math.max(3, item.value / max * 100)}%` }} /></div><span className="text-[10px] opacity-60">{monthLabel(item.key)}</span><strong className="max-w-full truncate text-[11px] tabular-nums">{money(item.value)}</strong></div>; })}</div>}
      </article>

      <article className={`${card} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
        <div><h3 className="font-bold">Export reports</h3><p className={muted}>Download the filtered expense data. Income is not tracked in this version.</p><p className={`${muted} mt-1`}>Starting balance: {money(numericStarting)} · Low-balance threshold: {money(threshold)} · {balanceAdjustments.length} balance adjustments</p></div>
        <div className="flex gap-2"><button type="button" onClick={() => exportExpensesToCSV({ expenses: filteredExpenses, balanceAdjustments, rangeLabel: activeRange.label, startingBalance: numericStarting, lowBalanceThreshold: threshold })} className="rounded-xl border border-slate-500/20 px-4 py-2 text-xs font-semibold hover:border-emerald-500">Export CSV</button><button type="button" onClick={() => exportExpensesToPDF({ expenses: filteredExpenses, categoryTotals, balanceAdjustments, rangeLabel: activeRange.label, userEmail, startingBalance: numericStarting, lowBalanceThreshold: threshold })} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500">Export PDF</button></div>
      </article>
    </section>
  );
}