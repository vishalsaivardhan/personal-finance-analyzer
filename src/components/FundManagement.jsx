import { useMemo, useState } from "react";

const money = (value) => `₹${(Number(value) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayISO = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export default function FundManagement({ supabase, userId, funds = [], darkMode = false, initialFundType = "cash", onRefresh }) {
  const [name, setName] = useState("");
  const [fundType, setFundType] = useState(initialFundType);
  const [openingBalance, setOpeningBalance] = useState("0");
  const [description, setDescription] = useState("");
  const [editingFundId, setEditingFundId] = useState("");
  const [editingFundName, setEditingFundName] = useState("");
  const [fromFund, setFromFund] = useState("");
  const [toFund, setToFund] = useState("");
  const [transferAmount, setTransferAmount] = useState("");
  const [transferDate, setTransferDate] = useState(todayISO());
  const [transferNote, setTransferNote] = useState("");
  const [adjustFund, setAdjustFund] = useState("");
  const [adjustType, setAdjustType] = useState("deposit");
  const [adjustDirection, setAdjustDirection] = useState("increase");
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustDate, setAdjustDate] = useState(todayISO());
  const [adjustNote, setAdjustNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const activeFunds = useMemo(() => funds.filter((fund) => fund.is_active), [funds]);
  const totalBalance = useMemo(() => activeFunds.reduce((sum, fund) => sum + (Number(fund.current_balance) || 0), 0), [activeFunds]);
  const card = `rounded-2xl border p-4 sm:p-5 ${darkMode ? "border-white/10 bg-slate-900/80" : "border-slate-200 bg-white"}`;
  const field = `w-full rounded-xl border px-3 py-2 text-sm ${darkMode ? "border-white/10 bg-slate-800 text-white" : "border-slate-300 bg-white text-slate-900"}`;

  async function perform(action) {
    setBusy(true); setError(""); setMessage("");
    try {
      await action();
      await onRefresh?.();
    } catch (err) {
      setError(err?.message || "The operation could not be completed.");
    } finally { setBusy(false); }
  }

  async function addFund(event) {
    event.preventDefault();
    const cleanName = name.trim();
    const balance = Number(openingBalance);
    if (!cleanName) return setError("Enter a fund name.");
    if (!Number.isFinite(balance) || balance < 0) return setError("Opening balance must be 0 or greater.");
    await perform(async () => {
      const { error: dbError } = await supabase.from("funds").insert({
        user_id: userId, name: cleanName, fund_type: fundType,
        opening_balance: balance, description: description.trim() || "",
      });
      if (dbError) throw dbError;
      setName(""); setOpeningBalance("0"); setDescription("");
      setMessage("Fund created.");
    });
  }

  function startFundRename(fund) {
    setEditingFundId(fund.id);
    setEditingFundName(fund.name || "");
    setError("");
    setMessage("");
  }

  async function saveFundName(fund) {
    const cleanName = editingFundName.trim();
    if (!cleanName) return setError("Fund name cannot be empty.");
    if (funds.some((item) => item.id !== fund.id && String(item.name).trim().toLowerCase() === cleanName.toLowerCase())) {
      return setError("A fund with this name already exists.");
    }
    await perform(async () => {
      const { data, error: dbError } = await supabase.from("funds").update({ name: cleanName }).eq("id", fund.id).eq("user_id", userId).select("id, name").maybeSingle();
      if (dbError) throw dbError;
      if (!data) throw new Error("The fund name could not be updated. Refresh the page and try again.");
      setEditingFundId("");
      setEditingFundName("");
      setMessage("Fund name updated. All linked records remain connected.");
    });
  }

  async function setFundActive(fund, isActive, skipConfirm = false) {
    if (!skipConfirm && !window.confirm(`${isActive ? "Activate" : "Deactivate"} “${fund.name}”? Transaction history will be preserved.`)) return;
    await perform(async () => {
      const { data, error: dbError } = await supabase.from("funds").update({ is_active: isActive }).eq("id", fund.id).eq("user_id", userId).select("id, is_active").maybeSingle();
      if (dbError) throw dbError;
      if (!data) throw new Error("The fund could not be updated. Refresh the page and try again.");
      setMessage(`${fund.name} ${isActive ? "activated" : "deactivated"}. Its history is preserved.`);
    });
  }

  async function deleteFund(fund) {
    const confirmed = window.confirm(
      `Permanently delete "${fund.name}"?\n\n` +
      `This will remove the fund itself, but preserve its linked expenses, transfers, adjustments, and recurring templates.\n\n` +
      `Historical records will keep the original fund name marked as (Deleted). This cannot be undone.`
    );
    if (!confirmed) return;

    await perform(async () => {
      const { data, error: dbError } = await supabase.rpc(
        "delete_fund_preserve_history",
        { p_fund_id: fund.id }
      );
      if (dbError) throw dbError;

      if (data === "deleted" || data === "deleted_with_history") {
        setEditingFundId("");
        setEditingFundName("");
        setMessage(
          data === "deleted_with_history"
            ? `"${fund.name}" was permanently deleted. All linked historical records were preserved with the original fund name (Deleted).`
            : `"${fund.name}" was permanently deleted.`
        );
        return;
      }
      if (data === "not_found") throw new Error("This fund was not found or you do not have permission to delete it.");
      throw new Error("Unexpected response while deleting the fund. Refresh and try again.");
    });
  }

  async function submitTransfer(event) {
    event.preventDefault();
    const amount = Number(transferAmount);
    if (!fromFund || !toFund) return setError("Select both source and destination funds.");
    if (fromFund === toFund) return setError("Source and destination funds must be different.");
    if (!Number.isFinite(amount) || amount <= 0) return setError("Transfer amount must be greater than 0.");
    const source = funds.find((fund) => fund.id === fromFund);
    const insufficient = amount > Number(source?.current_balance || 0);
    const confirmedOverdraft = insufficient && window.confirm("This transfer exceeds the source fund balance. Continue with an overdraft?");
    if (insufficient && !confirmedOverdraft) return;
    await perform(async () => {
      const { error: dbError } = await supabase.rpc("create_fund_transfer", {
        p_from_fund_id: fromFund,
        p_to_fund_id: toFund,
        p_amount: amount,
        p_transfer_date: transferDate,
        p_note: transferNote.trim() || null,
        p_allow_overdraft: insufficient && confirmedOverdraft,
      });
      if (dbError) throw dbError;
      setTransferAmount(""); setTransferNote("");
      setMessage("Transfer recorded.");
    });
  }

  async function submitAdjustment(event) {
    event.preventDefault();
    const amount = Number(adjustAmount);
    if (!adjustFund) return setError("Select a fund.");
    if (!Number.isFinite(amount) || amount <= 0) return setError("Adjustment amount must be greater than 0.");
    let amountDelta = adjustType === "withdrawal" ? -amount : amount;
    if (adjustType === "correction" && adjustDirection === "decrease") amountDelta = -amount;
    await perform(async () => {
      const { error: dbError } = await supabase.from("fund_adjustments").insert({
        user_id: userId, fund_id: adjustFund, adjustment_type: adjustType,
        amount_delta: amountDelta, adjustment_date: adjustDate, note: adjustNote.trim() || `${adjustType.charAt(0).toUpperCase()}${adjustType.slice(1)} adjustment`,
      });
      if (dbError) throw dbError;
      setAdjustAmount(""); setAdjustNote("");
      setMessage("Fund adjustment recorded.");
    });
  }

  return (
    <section className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <article className={card}><p className="text-xs opacity-60">Total funds balance</p><p className="mt-2 text-2xl font-bold tabular-nums">{money(totalBalance)}</p></article>
        <article className={card}><p className="text-xs opacity-60">Active funds</p><p className="mt-2 text-2xl font-bold">{activeFunds.length}</p></article>
        <article className={card}><p className="text-xs opacity-60">Inactive funds</p><p className="mt-2 text-2xl font-bold">{funds.length - activeFunds.length}</p></article>
      </div>

      {error && <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-500">{error}</p>}
      {message && <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-600">{message}</p>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className={card}>
          <h3 className="mb-3 font-bold">Your funds</h3>
          {funds.length === 0 ? <p className="text-sm opacity-60">No funds found. Create your first fund below.</p> : <div className="space-y-2">
            {funds.map((fund) => <div key={fund.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-500/15 p-3">
              <div className="min-w-0 flex-1">
                {editingFundId === fund.id ? <div className="flex flex-wrap gap-2">
                  <input className={`${field} min-w-[180px] flex-1`} value={editingFundName} onChange={(e) => setEditingFundName(e.target.value)} maxLength={80} aria-label="New fund name" />
                  <button type="button" disabled={busy} onClick={() => saveFundName(fund)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Save</button>
                  <button type="button" disabled={busy} onClick={() => { setEditingFundId(""); setEditingFundName(""); }} className="rounded-lg border border-slate-500/30 px-3 py-2 text-xs font-semibold disabled:opacity-50">Cancel</button>
                </div> : <p className="font-semibold">{fund.name} {!fund.is_active && <span className="ml-1 text-xs text-amber-500">Inactive</span>}</p>}
                <p className="text-xs capitalize opacity-60">{String(fund.fund_type || "other").replaceAll("_", " ")}</p>
              </div>
              <div className="text-right">
                <p className="font-bold tabular-nums">{money(fund.current_balance)}</p>
                <div className="mt-1 flex flex-wrap justify-end gap-3">
                  {editingFundId !== fund.id && <button type="button" disabled={busy} onClick={() => startFundRename(fund)} className="text-xs font-semibold text-sky-500 hover:underline">Edit name</button>}
                  {fund.is_active ? <button type="button" disabled={busy} onClick={() => setFundActive(fund, false)} className="text-xs font-semibold text-amber-500 hover:underline">Deactivate</button> : <button type="button" disabled={busy} onClick={() => setFundActive(fund, true)} className="text-xs font-semibold text-emerald-500 hover:underline">Activate</button>}
                  <button type="button" disabled={busy} onClick={() => deleteFund(fund)} className="text-xs font-semibold text-rose-500 hover:underline">Delete</button>
                </div>
              </div>
            </div>)}
          </div>}
        </section>

        <section className={card}>
          <h3 className="mb-3 font-bold">Create a fund</h3>
          <form onSubmit={addFund} className="space-y-3">
            <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Fund name (e.g. SBI Savings)" required />
            <select className={field} value={fundType} onChange={(e) => setFundType(e.target.value)} required>
              <option value="cash">Cash</option><option value="bank_account">Bank account</option><option value="digital_wallet">Digital wallet</option><option value="other">Other</option>
            </select>
            <input className={field} type="number" min="0" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} placeholder="Opening balance" required />
            <input className={field} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optional)" />
            <button disabled={busy} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving..." : "Create fund"}</button>
          </form>
        </section>

        <section className={card}>
          <h3 className="mb-3 font-bold">Transfer between funds</h3>
          <form onSubmit={submitTransfer} className="space-y-3">
            <select className={field} value={fromFund} onChange={(e) => setFromFund(e.target.value)} required><option value="">From fund</option>{activeFunds.map((f) => <option key={f.id} value={f.id}>{f.name} · {money(f.current_balance)}</option>)}</select>
            <select className={field} value={toFund} onChange={(e) => setToFund(e.target.value)} required><option value="">To fund</option>{activeFunds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
            <input className={field} type="number" min="0.01" step="0.01" value={transferAmount} onChange={(e) => setTransferAmount(e.target.value)} placeholder="Amount" required />
            <input className={field} type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} required />
            <input className={field} value={transferNote} onChange={(e) => setTransferNote(e.target.value)} placeholder="Note (optional)" />
            <button disabled={busy || activeFunds.length < 2} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Record transfer</button>
          </form>
          <p className="mt-2 text-xs opacity-60">Transfers change each fund's balance but are not counted as expenses. Overdrafts require a separate confirmation.</p>
        </section>

        <section className={card}>
          <h3 className="mb-3 font-bold">Adjust a fund balance</h3>
          <form onSubmit={submitAdjustment} className="space-y-3">
            <select className={field} value={adjustFund} onChange={(e) => setAdjustFund(e.target.value)} required><option value="">Select fund</option>{activeFunds.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
            <select className={field} value={adjustType} onChange={(e) => setAdjustType(e.target.value)}><option value="deposit">Deposit / add money</option><option value="withdrawal">Withdrawal / remove money</option><option value="correction">Correction</option></select>
            {adjustType === "correction" && <select className={field} value={adjustDirection} onChange={(e) => setAdjustDirection(e.target.value)}><option value="increase">Increase balance</option><option value="decrease">Decrease balance</option></select>}
            <input className={field} type="number" min="0.01" step="0.01" value={adjustAmount} onChange={(e) => setAdjustAmount(e.target.value)} placeholder="Amount" required />
            <input className={field} type="date" value={adjustDate} onChange={(e) => setAdjustDate(e.target.value)} required />
            <input className={field} value={adjustNote} onChange={(e) => setAdjustNote(e.target.value)} placeholder="Reason / note (optional)" />
            <button disabled={busy || activeFunds.length === 0} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save adjustment</button>
          </form>
        </section>
      </div>
    </section>
  );
}