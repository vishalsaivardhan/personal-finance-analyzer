import { useEffect, useRef, useState } from "react";

const PRESET_COLORS = [
  "#10b981",
  "#0ea5e9",
  "#6366f1",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6", "#22c55e", "#84cc16", "#eab308", "#f97316", "#dc2626",
  "#be185d", "#d946ef", "#a855f7", "#7c3aed", "#4f46e5", "#2563eb",
  "#0284c7", "#0891b2", "#0f766e", "#65a30d", "#a16207", "#78716c",
];

function getTodayLocalISO() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  return tags
    .map((t) => String(t || "").trim().replace(/^#/, "").toLowerCase())
    .filter(Boolean);
}

function buildExpenseFingerprint({
  amount,
  expense_date,
  category_id,
  description,
  payment_method,
  tags,
}) {
  const normAmt = Number(amount || 0).toFixed(2);
  const normDate = String(expense_date || "").slice(0, 10);
  const normCat = category_id || "";
  const normDesc = String(description || "").trim().toLowerCase();
  const normPay = String(payment_method || "UPI").trim().toLowerCase();
  const normTags = normalizeTags(tags).sort().join("|");

  return `${normAmt}::${normDate}::${normCat}::${normDesc}::${normPay}::${normTags}`;
}

function buildTemplateFingerprint({ label, amount, category_id, payment_method, tags }) {
  const normLabel = String(label || "").trim().toLowerCase();
  const normAmt = Number(amount || 0).toFixed(2);
  const normCat = category_id || "";
  const normPay = String(payment_method || "UPI").trim().toLowerCase();
  const normTags = normalizeTags(tags).sort().join("|");

  return `${normLabel}::${normAmt}::${normCat}::${normPay}::${normTags}`;
}

export default function SettingsPanel({
  budgetStatus,
  startingBalance = 0,
  lowBalanceThreshold = 500,
  totalSpent = 0,
  categories = [],
  expenses = [],
  templates = [],
  funds = [],
  darkMode = false,
  fundBalanceColorLimit = 1000,
  hiddenFundIds = [],
  onFundBalanceColorLimitChange,
  onToggleFundsVisibility,
  onSaveLimits,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onAddTemplate,
  onDeleteTemplate,
  onExportBackup,
  onRestoreBackup,
}) {
  const [startingBalanceInput, setStartingBalanceInput] = useState("0");
  const [thresholdInput, setThresholdInput] = useState("500");
  const [fundColorLimitInput, setFundColorLimitInput] = useState(String(fundBalanceColorLimit ?? 1000));
  const [fundVisibilityPassword, setFundVisibilityPassword] = useState("");
  const [fundVisibilityPromptOpen, setFundVisibilityPromptOpen] = useState(false);
  const [fundVisibilityTarget, setFundVisibilityTarget] = useState(null);
  const [fundVisibilityNextHidden, setFundVisibilityNextHidden] = useState(false);
  const [fundVisibilityBusy, setFundVisibilityBusy] = useState(false);
  const [fundVisibilityMsg, setFundVisibilityMsg] = useState("");
  const [fundVisibilityErr, setFundVisibilityErr] = useState("");
  const [dailyLimit, setDailyLimit] = useState("300");
  const [weeklyLimit, setWeeklyLimit] = useState("2000");
  const [monthlyLimit, setMonthlyLimit] = useState("8000");
  const [rolloverUnused, setRolloverUnused] = useState(false);
  const [savingLimits, setSavingLimits] = useState(false);
  const [limitsMsg, setLimitsMsg] = useState("");
  const [limitsErr, setLimitsErr] = useState("");

  // New category form state
  const [catName, setCatName] = useState("");
  const [catColor, setCatColor] = useState("#10b981");
  const [catSublimit, setCatSublimit] = useState("");
  const [addingCat, setAddingCat] = useState(false);
  const [catErr, setCatErr] = useState("");

  // Category inline editing state
  const [editingCatId, setEditingCatId] = useState(null);
  const [catEditDraft, setCatEditDraft] = useState(null);
  const [savingCatEdit, setSavingCatEdit] = useState(false);

  // Recurring template form state
  const [tplLabel, setTplLabel] = useState("");
  const [tplAmount, setTplAmount] = useState("");
  const [tplCategoryId, setTplCategoryId] = useState("");
  const [tplFundId, setTplFundId] = useState("");
  const [tplPaymentMethod, setTplPaymentMethod] = useState("UPI");
  const [tplTags, setTplTags] = useState("");
  const [addingTpl, setAddingTpl] = useState(false);
  const [tplErr, setTplErr] = useState("");

  // Backup / restore state
  const [restoring, setRestoring] = useState(false);
  const [backupMsg, setBackupMsg] = useState("");
  const [backupErr, setBackupErr] = useState("");
  const [pendingRestore, setPendingRestore] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    setStartingBalanceInput(String(Number(startingBalance ?? 0)));
  }, [startingBalance]);

  useEffect(() => {
    setThresholdInput(String(lowBalanceThreshold ?? 500));
  }, [lowBalanceThreshold]);

  useEffect(() => {
    setFundColorLimitInput(String(fundBalanceColorLimit ?? 1000));
  }, [fundBalanceColorLimit]);

  useEffect(() => {
    if (!budgetStatus) return;
    setDailyLimit(String(budgetStatus.daily_limit ?? 300));
    setWeeklyLimit(String(budgetStatus.weekly_limit ?? 2000));
    setMonthlyLimit(String(budgetStatus.monthly_limit ?? 8000));
    setRolloverUnused(Boolean(budgetStatus.rollover_unused));
  }, [budgetStatus]);

  useEffect(() => {
    if (categories.length > 0) {
      setTplCategoryId((prev) => prev || categories[0].id);
    }
  }, [categories]);

  useEffect(() => {
    const firstActive = funds.find((fund) => fund.is_active);
    if (firstActive) setTplFundId((prev) => prev || firstActive.id);
  }, [funds]);

  async function handleFundColorLimitSave(e) {
    e.preventDefault();
    const value = Number(fundColorLimitInput);
    if (!Number.isFinite(value) || value < 0) { setFundVisibilityErr("Fund color limit must be 0 or greater."); return; }
    onFundBalanceColorLimitChange?.(value);
    setFundVisibilityErr("");
    setFundVisibilityMsg("Fund balance color limit saved.");
  }

  async function handleFundVisibilitySubmit(e) {
    e.preventDefault();
    setFundVisibilityBusy(true); setFundVisibilityErr(""); setFundVisibilityMsg("");
    try {
      if (!fundVisibilityTarget?.id) throw new Error("Select a fund first.");
      await onToggleFundsVisibility?.(fundVisibilityTarget.id, fundVisibilityNextHidden, fundVisibilityPassword);
      setFundVisibilityPassword("");
      setFundVisibilityPromptOpen(false);
      setFundVisibilityMsg(`${fundVisibilityTarget.name} is now ${fundVisibilityNextHidden ? "hidden" : "visible"}.`);
      setFundVisibilityTarget(null);
    } catch (err) {
      setFundVisibilityErr(err?.message || "Could not update fund visibility.");
    } finally { setFundVisibilityBusy(false); }
  }

  async function handleLimitsSubmit(e) {
    e.preventDefault();
    setSavingLimits(true);
    setLimitsMsg("");
    setLimitsErr("");

    try {
      const parsedStarting = Number(startingBalanceInput);
      const parsedThreshold = Number(thresholdInput);
      const d = Number(dailyLimit);
      const w = Number(weeklyLimit);
      const m = Number(monthlyLimit);

      if (!Number.isFinite(parsedStarting) || parsedStarting < 0) {
        throw new Error("Starting balance must be 0 or greater.");
      }
      if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0) {
        throw new Error("Low-balance warning threshold must be 0 or greater.");
      }
      if ([d, w, m].some((val) => !Number.isFinite(val) || val <= 0)) {
        throw new Error("All spending limits must be numbers greater than 0.");
      }

      await onSaveLimits({
        starting_balance: parsedStarting,
        low_balance_threshold: parsedThreshold,
        daily_limit: d,
        weekly_limit: w,
        monthly_limit: m,
        rollover_unused: rolloverUnused,
      });
      setLimitsMsg("Balance and budget limits saved.");
    } catch (err) {
      setLimitsErr(err.message || "Could not save limits.");
    } finally {
      setSavingLimits(false);
    }
  }

  async function handleCategorySubmit(e) {
    e.preventDefault();
    const trimmed = catName.trim();
    if (!trimmed) return;

    setAddingCat(true);
    setCatErr("");

    try {
      const sublimitNum = catSublimit.trim() === "" ? null : Number(catSublimit);
      if (sublimitNum !== null && (!Number.isFinite(sublimitNum) || sublimitNum < 0)) {
        throw new Error("Category monthly sub-limit must be 0 or greater.");
      }

      await onAddCategory({
        name: trimmed,
        color_hex: catColor,
        monthly_sublimit: sublimitNum,
        sort_order: categories.length + 1,
      });
      setCatName("");
      setCatSublimit("");
    } catch (err) {
      setCatErr(err.message || "Could not add category.");
    } finally {
      setAddingCat(false);
    }
  }

  function startCategoryEdit(cat) {
    setEditingCatId(cat.id);
    setCatEditDraft({
      name: cat.name || "",
      color_hex: cat.color_hex || "#10b981",
      monthly_sublimit:
        cat.monthly_sublimit == null || cat.monthly_sublimit === ""
          ? ""
          : String(cat.monthly_sublimit),
    });
    setCatErr("");
  }

  function cancelCategoryEdit() {
    setEditingCatId(null);
    setCatEditDraft(null);
  }

  async function handleSaveCategoryEdit(catId) {
    if (!catEditDraft) return;
    const trimmed = String(catEditDraft.name || "").trim();
    if (!trimmed) {
      setCatErr("Category name cannot be empty.");
      return;
    }

    const rawSub = String(catEditDraft.monthly_sublimit ?? "").trim();
    const parsedSub = rawSub === "" ? null : Number(rawSub);
    if (parsedSub !== null && (!Number.isFinite(parsedSub) || parsedSub < 0)) {
      setCatErr("Monthly sub-limit must be 0 or greater.");
      return;
    }

    setSavingCatEdit(true);
    setCatErr("");
    try {
      await onUpdateCategory(catId, {
        name: trimmed,
        color_hex: catEditDraft.color_hex || "#10b981",
        monthly_sublimit: parsedSub,
      });
      setEditingCatId(null);
      setCatEditDraft(null);
    } catch (err) {
      setCatErr(err.message || "Could not update category.");
    } finally {
      setSavingCatEdit(false);
    }
  }

  function requestDeleteCategory(cat) {
    setConfirmDialog({
      title: `Delete "${cat.name}"?`,
      message:
        "Expenses in this category will remain in your ledger as uncategorized. This cannot be undone.",
      confirmLabel: "Delete Category",
      tone: "danger",
      onConfirm: async () => {
        setConfirmDialog(null);
        if (editingCatId === cat.id) {
          cancelCategoryEdit();
        }
        await onDeleteCategory(cat.id);
      },
    });
  }

  async function handleTemplateSubmit(e) {
    e.preventDefault();
    const cleanLabel = tplLabel.trim();
    const amt = Number(tplAmount);
    if (!cleanLabel) {
      setTplErr("Enter a preset label (e.g. Metro Pass, Coffee).");
      return;
    }
    if (!amt || amt <= 0) {
      setTplErr("Enter a preset amount greater than 0.");
      return;
    }

    setAddingTpl(true);
    setTplErr("");
    try {
      const parsedTags = normalizeTags(tplTags.split(","));
      await onAddTemplate({
        label: cleanLabel,
        amount: amt,
        category_id: tplCategoryId || null,
        fund_id: tplFundId || null,
        payment_method: tplPaymentMethod,
        tags: parsedTags,
      });
      setTplLabel("");
      setTplAmount("");
      setTplTags("");
    } catch (err) {
      setTplErr(err.message || "Could not add preset.");
    } finally {
      setAddingTpl(false);
    }
  }

  function requestDeleteTemplate(tpl) {
    setConfirmDialog({
      title: `Delete preset "${tpl.label}"?`,
      message: `Remove the ₹${Number(tpl.amount).toFixed(2)} one-tap preset from your quick log bar.`,
      confirmLabel: "Delete Preset",
      tone: "danger",
      onConfirm: async () => {
        setConfirmDialog(null);
        await onDeleteTemplate(tpl.id);
      },
    });
  }

  function handleFileSelected(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupMsg("");
    setBackupErr("");

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const backupExpenses = Array.isArray(parsed.expenses) ? parsed.expenses : [];
        const backupTemplates = Array.isArray(parsed.templates) ? parsed.templates : [];
        const backupCategories = Array.isArray(parsed.categories) ? parsed.categories : [];

        const currentExpFingerprints = new Set(
          expenses.map((x) => buildExpenseFingerprint(x))
        );
        const currentTplFingerprints = new Set(
          templates.map((t) => buildTemplateFingerprint(t))
        );

        let newExpenses = 0;
        let duplicateExpenses = 0;
        for (const exp of backupExpenses) {
          const amt = Number(exp?.amount);
          if (!amt || amt <= 0) continue;
          const fp = buildExpenseFingerprint({
            amount: amt,
            expense_date: exp.expense_date || getTodayLocalISO(),
            category_id: exp.category_id || "",
            description: String(exp.description || "").trim(),
            payment_method: exp.payment_method || "UPI",
            tags: exp.tags || [],
          });
          if (currentExpFingerprints.size > 0 && currentExpFingerprints.has(fp)) {
            duplicateExpenses += 1;
          } else {
            newExpenses += 1;
          }
        }

        let newTemplates = 0;
        let duplicateTemplates = 0;
        for (const tpl of backupTemplates) {
          const cleanLabel = String(tpl?.label || "").trim();
          const amt = Number(tpl?.amount);
          if (!cleanLabel || !amt || amt <= 0) continue;
          const fp = buildTemplateFingerprint({
            label: cleanLabel,
            amount: amt,
            category_id: tpl.category_id || "",
            payment_method: tpl.payment_method || "UPI",
            tags: tpl.tags || [],
          });
          if (currentTplFingerprints.has(fp)) {
            duplicateTemplates += 1;
          } else {
            newTemplates += 1;
          }
        }

        setPendingRestore({
          fileName: file.name,
          data: parsed,
          categoryCount: backupCategories.length,
          templateCount: backupTemplates.length,
          newTemplates,
          duplicateTemplates,
          expenseCount: backupExpenses.length,
          newExpenses,
          duplicateExpenses,
          hasStartingBalance: parsed.starting_balance != null,
          startingBalanceValue:
            parsed.starting_balance != null ? Number(parsed.starting_balance) : null,
          hasThreshold: parsed.low_balance_threshold != null,
          thresholdValue:
            parsed.low_balance_threshold != null ? Number(parsed.low_balance_threshold) : null,
          hasBudgetStatus: Boolean(parsed.budget_status),
        });
      } catch {
        setBackupErr("Invalid JSON backup file.");
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = "";
      }
    };
    reader.onerror = () => {
      setBackupErr("Could not read selected file.");
      if (fileInputRef.current) fileInputRef.current.value = "";
    };
    reader.readAsText(file);
  }

  async function executePendingRestore() {
    if (!pendingRestore || !onRestoreBackup) return;
    const targetData = pendingRestore.data;
    setPendingRestore(null);
    setRestoring(true);
    setBackupMsg("");
    setBackupErr("");

    try {
      const summary = await onRestoreBackup(targetData);
      setBackupMsg(summary || "Backup restored successfully.");
    } catch (err) {
      setBackupErr(err.message || "Restore failed.");
    } finally {
      setRestoring(false);
    }
  }

  const cardClass = darkMode
    ? "rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-sm"
    : "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  const inputClass = darkMode
    ? "w-full rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100 placeholder-slate-400 focus:border-emerald-500 focus:outline-none"
    : "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-emerald-600 focus:outline-none";

  const previewAvailable =
    (Number(startingBalanceInput) || 0) - (Number(totalSpent) || 0);

  return (
    <div className="space-y-6">
      <section className={cardClass}>
        <h2 className="text-base font-bold">Fund Balance Color Indicator</h2>
        <p className="mt-1 text-xs opacity-70">Choose the minimum balance used for fund card colors. This is only a visual indicator and does not block spending.</p>
        <form onSubmit={handleFundColorLimitSave} className="mt-3 flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] flex-1 text-xs">Minimum balance limit (₹)
            <input type="number" min="0" step="0.01" value={fundColorLimitInput} onChange={(e) => setFundColorLimitInput(e.target.value)} className={`${inputClass} mt-1`} />
          </label>
          <button type="submit" className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Save color limit</button>
        </form>
        <p className="mt-2 text-xs"><span className="font-semibold text-emerald-500">Green:</span> at or above limit · <span className="font-semibold text-rose-500">Red:</span> below limit</p>
      </section>

      <section className={cardClass}>
        <div>
          <h2 className="text-base font-bold">My Funds Visibility</h2>
          <p className="mt-1 text-xs opacity-70">Choose visibility separately for each fund. Select Show or Hide; your password is requested before the change is applied.</p>
        </div>
        {funds.length === 0 ? <p className="mt-3 text-xs opacity-60">Create a fund to manage its visibility.</p> : (
          <div className="mt-4 space-y-3">
            {funds.map((fund) => {
              const isHidden = hiddenFundIds.includes(fund.id);
              return (
                <div key={fund.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-500/15 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">{fund.name}</p>
                    <p className="text-[11px] capitalize opacity-60">{String(fund.fund_type || "other").replaceAll("_", " ")}{!fund.is_active ? " · Inactive" : ""}</p>
                  </div>
                  <fieldset className="flex items-center gap-4 text-xs">
                    <legend className="sr-only">Visibility for {fund.name}</legend>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input type="radio" name={`fund-visibility-${fund.id}`} checked={!isHidden} onChange={() => { setFundVisibilityTarget(fund); setFundVisibilityNextHidden(false); setFundVisibilityPassword(""); setFundVisibilityErr(""); setFundVisibilityPromptOpen(true); }} />
                      Show
                    </label>
                    <label className="flex cursor-pointer items-center gap-1.5">
                      <input type="radio" name={`fund-visibility-${fund.id}`} checked={isHidden} onChange={() => { setFundVisibilityTarget(fund); setFundVisibilityNextHidden(true); setFundVisibilityPassword(""); setFundVisibilityErr(""); setFundVisibilityPromptOpen(true); }} />
                      Hide
                    </label>
                  </fieldset>
                  <span className={`text-[10px] font-semibold ${isHidden ? "text-amber-500" : "text-emerald-500"}`}>{isHidden ? "Hidden" : "Visible"}</span>
                </div>
              );
            })}
          </div>
        )}
        {fundVisibilityMsg && <p className="mt-3 text-xs text-emerald-500">{fundVisibilityMsg}</p>}
        {fundVisibilityErr && <p role="alert" className="mt-2 text-xs text-rose-500">{fundVisibilityErr}</p>}
      </section>

      {fundVisibilityPromptOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="fund-visibility-dialog-title">
          <div className={`${cardClass} w-full max-w-md`}>
            <h3 id="fund-visibility-dialog-title" className="text-base font-bold">Verify your password</h3>
            <p className="mt-1 text-xs opacity-70">Enter your account password to {fundVisibilityNextHidden ? "hide" : "show"} <strong>{fundVisibilityTarget?.name || "this fund"}</strong>.</p>
            <form onSubmit={handleFundVisibilitySubmit} className="mt-4 space-y-3">
              <label className="block text-xs font-medium">Account password
                <input type="password" autoComplete="current-password" required autoFocus value={fundVisibilityPassword} onChange={(e) => setFundVisibilityPassword(e.target.value)} className={`${inputClass} mt-1`} placeholder="Enter your password" />
              </label>
              {fundVisibilityErr && <p role="alert" className="text-xs text-rose-500">{fundVisibilityErr}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={fundVisibilityBusy} onClick={() => { setFundVisibilityPromptOpen(false); setFundVisibilityPassword(""); setFundVisibilityErr(""); setFundVisibilityTarget(null); }} className="rounded-lg border border-slate-500/25 px-4 py-2 text-xs font-semibold">Cancel</button>
                <button type="submit" disabled={fundVisibilityBusy || !fundVisibilityPassword} className={`rounded-lg px-4 py-2 text-xs font-semibold text-white ${fundVisibilityNextHidden ? "bg-rose-600" : "bg-emerald-600"}`}>
                  {fundVisibilityBusy ? "Verifying..." : fundVisibilityNextHidden ? "Hide this fund" : "Show this fund"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Balance, Warning Threshold & Spending Limits */}
      <section className={cardClass}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">Balance, Alert Threshold & Spending Limits</h2>
            <p className="text-xs opacity-70">
              Available Balance = Starting Balance − Total Spendings (₹{previewAvailable.toFixed(2)} preview)
            </p>
          </div>
          <span className="text-xs opacity-65">
            Total Spent: ₹{Number(totalSpent || 0).toFixed(2)}
          </span>
        </div>

        <form onSubmit={handleLimitsSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs opacity-75">Starting Balance (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={startingBalanceInput}
                onChange={(e) => setStartingBalanceInput(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs opacity-75">Low-Balance Alert (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs opacity-75">Daily Limit (₹)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={dailyLimit}
                onChange={(e) => setDailyLimit(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs opacity-75">Weekly Limit (₹)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={weeklyLimit}
                onChange={(e) => setWeeklyLimit(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs opacity-75">Monthly Limit (₹)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                required
                value={monthlyLimit}
                onChange={(e) => setMonthlyLimit(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={rolloverUnused}
                onChange={(e) => setRolloverUnused(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-600"
              />
              <span>Rollover unused daily allowance into remaining days of the week</span>
            </label>

            <button
              type="submit"
              disabled={savingLimits}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {savingLimits ? "Saving..." : "Save Balance & Limits"}
            </button>
          </div>

          {limitsErr && <p className="text-xs font-medium text-rose-500">{limitsErr}</p>}
          {limitsMsg && <p className="text-xs font-medium text-emerald-500">{limitsMsg}</p>}
        </form>
      </section>

      {/* Categories & Sub-Limits Manager */}
      <section className={cardClass}>
        <h2 className="mb-3 text-base font-bold">Categories & Monthly Sub-Limits</h2>

        <form onSubmit={handleCategorySubmit} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            required
            placeholder="New category name (e.g. Groceries)"
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            className={`${inputClass} sm:col-span-2`}
          />

          <input
            type="number"
            step="0.01"
            min="0"
            placeholder="Monthly sub-limit ₹ (optional)"
            value={catSublimit}
            onChange={(e) => setCatSublimit(e.target.value)}
            className={inputClass}
          />

          <button
            type="submit"
            disabled={addingCat}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {addingCat ? "Adding..." : "+ Add Category"}
          </button>

          <div className="flex flex-wrap items-center gap-2 sm:col-span-4">
            <span className="text-xs opacity-70">Color:</span>
            {PRESET_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setCatColor(hex)}
                className={`h-6 w-6 rounded-full border-2 ${
                  catColor === hex ? "scale-110 border-white ring-2 ring-emerald-500" : "border-transparent"
                }`}
                style={{ backgroundColor: hex }}
                aria-label={`Select color ${hex}`}
              />
            ))}
            <label className="ml-1 inline-flex items-center gap-2 text-xs opacity-80">Custom <input type="color" value={catColor} onChange={(e) => setCatColor(e.target.value)} className="h-7 w-9 cursor-pointer rounded border-0 bg-transparent p-0" /></label>
          </div>
        </form>

        {catErr && <p className="mb-3 text-xs font-medium text-rose-500">{catErr}</p>}

        <div className="divide-y divide-slate-500/15">
          {categories.map((cat) => {
            const isEditingCat = editingCatId === cat.id && catEditDraft;

            if (isEditingCat) {
              return (
                <div key={cat.id} className="space-y-2.5 py-3 text-xs">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      type="text"
                      value={catEditDraft.name}
                      onChange={(e) =>
                        setCatEditDraft((d) => ({ ...d, name: e.target.value }))
                      }
                      className={`${inputClass} py-1.5 text-xs`}
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="Monthly sub-limit ₹ (optional)"
                      value={catEditDraft.monthly_sublimit}
                      onChange={(e) =>
                        setCatEditDraft((d) => ({ ...d, monthly_sublimit: e.target.value }))
                      }
                      className={`${inputClass} py-1.5 text-xs`}
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={savingCatEdit}
                        onClick={() => handleSaveCategoryEdit(cat.id)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {savingCatEdit ? "Saving..." : "Save"}
                      </button>
                      <button
                        type="button"
                        disabled={savingCatEdit}
                        onClick={cancelCategoryEdit}
                        className="rounded-lg border border-slate-400/30 px-3 py-1.5 font-medium"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="opacity-70">Color:</span>
                    {PRESET_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setCatEditDraft((d) => ({ ...d, color_hex: hex }))}
                        className={`h-5 w-5 rounded-full border ${
                          catEditDraft.color_hex === hex
                            ? "scale-110 border-white ring-2 ring-emerald-500"
                            : "border-transparent"
                        }`}
                        style={{ backgroundColor: hex }}
                        aria-label={`Edit color ${hex}`}
                      />
                    ))}
                    <label className="ml-1 inline-flex items-center gap-2">Custom <input type="color" value={catEditDraft.color_hex || "#10b981"} onChange={(e) => setCatEditDraft((d) => ({ ...d, color_hex: e.target.value }))} className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0" /></label>
                  </div>
                </div>
              );
            }

            return (
              <div key={cat.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: cat.color_hex || "#10b981" }}
                  />
                  <span className="font-semibold">{cat.name}</span>
                  {cat.monthly_sublimit != null && (
                    <span className="rounded bg-slate-500/15 px-2 py-0.5 opacity-80">
                      Sub-limit: ₹{Number(cat.monthly_sublimit).toFixed(2)}/mo
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => startCategoryEdit(cat)}
                    className="rounded px-2 py-1 opacity-75 hover:bg-emerald-500/15 hover:text-emerald-500 hover:opacity-100"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => requestDeleteCategory(cat)}
                    className="rounded px-2 py-1 opacity-65 hover:bg-rose-500/15 hover:text-rose-500 hover:opacity-100"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 1-Tap Recurring Presets Manager */}
      <section className={cardClass}>
        <h2 className="mb-1 text-base font-bold">1-Tap Expense Presets</h2>
        <p className="mb-3 text-xs opacity-70">
          Create shortcuts for frequent daily expenses so you can log them in one tap.
        </p>

        <form onSubmit={handleTemplateSubmit} className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input
            type="text"
            required
            placeholder="Label (e.g. Metro, Chai)"
            value={tplLabel}
            onChange={(e) => setTplLabel(e.target.value)}
            className={`${inputClass} lg:col-span-2`}
          />

          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            placeholder="Amount (₹)"
            value={tplAmount}
            onChange={(e) => setTplAmount(e.target.value)}
            className={inputClass}
          />

          <select
            value={tplCategoryId}
            onChange={(e) => setTplCategoryId(e.target.value)}
            className={inputClass}
          >
            <option value="">Uncategorized</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={tplFundId}
            onChange={(e) => setTplFundId(e.target.value)}
            className={inputClass}
          >
            <option value="">Choose fund when logging</option>
            {funds.filter((fund) => fund.is_active).map((fund) => (
              <option key={fund.id} value={fund.id}>{fund.name}</option>
            ))}
          </select>

          <select
            value={tplPaymentMethod}
            onChange={(e) => setTplPaymentMethod(e.target.value)}
            className={inputClass}
          >
            {["UPI", "Cash", "Card", "Bank Transfer", "Other"].map((mode) => (
              <option key={mode} value={mode}>
                {mode}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={addingTpl}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {addingTpl ? "Adding..." : "+ Add Preset"}
          </button>

          <input
            type="text"
            placeholder="Optional tags (comma-separated, e.g. commute, daily)"
            value={tplTags}
            onChange={(e) => setTplTags(e.target.value)}
            className={`${inputClass} sm:col-span-2 lg:col-span-6`}
          />
        </form>

        {tplErr && <p className="mb-3 text-xs font-medium text-rose-500">{tplErr}</p>}

        {templates.length === 0 ? (
          <p className="text-xs opacity-65">No presets created yet.</p>
        ) : (
          <div className="divide-y divide-slate-500/15">
            {templates.map((tpl) => {
              const matchedCat = categories.find((c) => c.id === tpl.category_id);
              return (
                <div key={tpl.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <span className="font-semibold">{tpl.label}</span>
                    <span className="ml-2 font-bold text-emerald-500">
                      ₹{Number(tpl.amount).toFixed(2)}
                    </span>
                    <span className="ml-2 opacity-70">
                      · {matchedCat?.name || "Uncategorized"} · {funds.find((fund) => fund.id === tpl.fund_id)?.name || "Choose fund on log"} · {tpl.payment_method || "UPI"}
                      {Array.isArray(tpl.tags) && tpl.tags.length > 0
                        ? ` · #${tpl.tags.join(" #")}`
                        : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => requestDeleteTemplate(tpl)}
                    className="rounded px-2 py-1 opacity-65 hover:bg-rose-500/15 hover:text-rose-500 hover:opacity-100"
                  >
                    Delete
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* JSON Backup & Restore */}
      <section className={cardClass}>
        <h2 className="mb-1 text-base font-bold">JSON Backup & Restore</h2>
        <p className="mb-3 text-xs opacity-70">
          Download a full JSON snapshot of your balance, threshold, limits, categories, presets, and expenses, or restore from a JSON file (duplicate expenses and presets are automatically skipped).
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="rounded-lg border border-slate-400/30 px-3.5 py-2 text-xs font-semibold hover:border-emerald-500/50 hover:text-emerald-500"
          >
            Download JSON Backup
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileSelected}
            className="hidden"
          />

          <button
            type="button"
            disabled={restoring}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-slate-700 dark:hover:bg-slate-600"
          >
            {restoring ? "Restoring..." : "Restore from JSON"}
          </button>
        </div>

        {pendingRestore && (
          <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs">
            <p className="font-bold text-amber-500">
              Confirm Restore from "{pendingRestore.fileName}"
            </p>
            <ul className="mt-1.5 space-y-1 opacity-90">
              <li>• Categories in backup: {pendingRestore.categoryCount}</li>
              <li>
                • Presets: {pendingRestore.newTemplates} new to import (
                {pendingRestore.duplicateTemplates} duplicates will be skipped)
              </li>
              <li>
                • Expenses: {pendingRestore.newExpenses} new to import (
                {pendingRestore.duplicateExpenses} duplicates will be skipped)
              </li>
              {pendingRestore.hasStartingBalance && (
                <li>
                  • Starting balance will update to ₹
                  {Number(pendingRestore.startingBalanceValue).toFixed(2)}
                </li>
              )}
              {pendingRestore.hasThreshold && (
                <li>
                  • Low-balance threshold will update to ₹
                  {Number(pendingRestore.thresholdValue).toFixed(2)}
                </li>
              )}
              {pendingRestore.hasBudgetStatus && (
                <li>• Daily, weekly, and monthly budget limits will be updated</li>
              )}
            </ul>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={executePendingRestore}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                Confirm Restore
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="rounded-lg border border-slate-400/30 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {backupErr && <p className="mt-3 text-xs font-medium text-rose-500">{backupErr}</p>}
        {backupMsg && <p className="mt-3 text-xs font-medium text-emerald-500">{backupMsg}</p>}
      </section>

      {/* Themed Confirmation Modal */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div
            className={`w-full max-w-sm rounded-2xl border p-5 shadow-xl ${
              darkMode
                ? "border-slate-700 bg-slate-900 text-slate-100"
                : "border-slate-200 bg-white text-slate-900"
            }`}
          >
            <h3 className="text-sm font-bold">{confirmDialog.title}</h3>
            <p className="mt-1.5 text-xs opacity-75">{confirmDialog.message}</p>
            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="rounded-lg border border-slate-400/30 px-3 py-1.5 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white ${
                  confirmDialog.tone === "danger"
                    ? "bg-rose-600 hover:bg-rose-500"
                    : "bg-emerald-600 hover:bg-emerald-500"
                }`}
              >
                {confirmDialog.confirmLabel || "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}