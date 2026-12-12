import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import AnalyticsAndReports from "./components/AnalyticsAndReports";
import SettingsPanel from "./components/SettingsPanel";
import FundManagement from "./components/FundManagement";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const hasEnvKeys = Boolean(supabaseUrl && supabaseAnonKey);

const supabase = hasEnvKeys ? createClient(supabaseUrl, supabaseAnonKey) : null;

const TOP_UP_PRESETS = [500, 1000, 2000];
const DEFAULT_LOW_BALANCE_THRESHOLD = 500;
const ADJUSTMENT_DATE_RANGES = [
  { id: "7D", label: "Last 7 Days", days: 7 },
  { id: "30D", label: "Last 30 Days", days: 30 },
  { id: "ALL", label: "All Time", days: null },
];

function getTodayLocalISO() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

function csvCell(value) {
  const str = String(value ?? "");
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

function formatCsvAmount(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : "0.00";
}

function formatCsvSignedDelta(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return "0.00";
  return num > 0 ? `+${num.toFixed(2)}` : `-${Math.abs(num).toFixed(2)}`;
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

function formatAdjustmentBadge(type) {
  switch (type) {
    case "top_up":
      return {
        label: "Top-Up",
        cls: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
      };
    case "undo":
      return {
        label: "Undo",
        cls: "bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25",
      };
    case "restore":
      return {
        label: "Restore",
        cls: "bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25",
      };
    default:
      return {
        label: "Set",
        cls: "bg-slate-500/12 text-slate-600 dark:text-slate-300 border-slate-500/25",
      };
  }
}

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem("pfa-theme");
    if (saved) return saved === "dark";
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  });

  useEffect(() => {
    localStorage.setItem("pfa-theme", darkMode ? "dark" : "light");
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  const [activePage, setActivePage] = useState("overview");

  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authMsg, setAuthMsg] = useState("");
  const [authErr, setAuthErr] = useState("");

  const [startingBalance, setStartingBalance] = useState(0);
  const [lowBalanceThreshold, setLowBalanceThreshold] = useState(DEFAULT_LOW_BALANCE_THRESHOLD);
  const [budgetStatus, setBudgetStatus] = useState(null);
  const [categories, setCategories] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [balanceAdjustments, setBalanceAdjustments] = useState([]);
  const [funds, setFunds] = useState([]);
  const [fundBalanceColorLimit, setFundBalanceColorLimit] = useState(() => {
    const raw = localStorage.getItem("pfa-fund-balance-color-limit");
    const saved = raw === null ? 1000 : Number(raw);
    return Number.isFinite(saved) && saved >= 0 ? saved : 1000;
  });
  const [hiddenFundIds, setHiddenFundIds] = useState([]);
  const [pendingQuickTemplate, setPendingQuickTemplate] = useState(null);
  const [quickTemplateFundId, setQuickTemplateFundId] = useState("");
  const [showFundTypePrompt, setShowFundTypePrompt] = useState(false);
  const [fundTypeForCreation, setFundTypeForCreation] = useState("cash");
  const [expenseFundId, setExpenseFundId] = useState("");
  const [expenseFundConfirmed, setExpenseFundConfirmed] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState("");

  const [topUpAmount, setTopUpAmount] = useState("");
  const [addingFunds, setAddingFunds] = useState(false);
  const [topUpFeedback, setTopUpFeedback] = useState("");
  const [previousTopUp, setPreviousTopUp] = useState(null);
  const [showTopUpFundPrompt, setShowTopUpFundPrompt] = useState(false);
  const [topUpFundId, setTopUpFundId] = useState("");
  const [pendingTopUpAmount, setPendingTopUpAmount] = useState(0);
  const [undoingFunds, setUndoingFunds] = useState(false);

  const [filterAdjustmentType, setFilterAdjustmentType] = useState("ALL");
  const [filterAdjustmentRange, setFilterAdjustmentRange] = useState("ALL");
  const [adjustmentSearch, setAdjustmentSearch] = useState("");

  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [expenseDate, setExpenseDate] = useState(getTodayLocalISO);
  const [paymentMethod, setPaymentMethod] = useState("UPI");
  const [tagsInput, setTagsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formFeedback, setFormFeedback] = useState("");

  const [searchKeyword, setSearchKeyword] = useState("");
  const [filterTag, setFilterTag] = useState("ALL");
  const [filterPayment, setFilterPayment] = useState("ALL");

  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session ?? null);
      setAuthReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!userId) { setHiddenFundIds([]); return; }
    try {
      const saved = JSON.parse(localStorage.getItem(`pfa-hidden-funds-${userId}`) || "[]");
      setHiddenFundIds(Array.isArray(saved) ? saved : []);
    } catch { setHiddenFundIds([]); }
  }, [userId]);

  useEffect(() => {
    localStorage.setItem("pfa-fund-balance-color-limit", String(fundBalanceColorLimit));
  }, [fundBalanceColorLimit]);

  async function handleToggleFundsVisibility(fundId, nextHidden, currentPassword) {
    if (!session?.user?.email || !currentPassword) throw new Error("Enter your account password to continue.");
    if (!funds.some((fund) => fund.id === fundId)) throw new Error("Selected fund could not be found.");
    const { error } = await supabase.auth.signInWithPassword({ email: session.user.email, password: currentPassword });
    if (error) throw new Error("Password verification failed. Please check your password.");
    setHiddenFundIds((current) => {
      const updated = nextHidden
        ? Array.from(new Set([...current, fundId]))
        : current.filter((id) => id !== fundId);
      localStorage.setItem(`pfa-hidden-funds-${userId}`, JSON.stringify(updated));
      return updated;
    });
    // A hidden fund must not remain selected as the source of a new expense.
    if (nextHidden && expenseFundId === fundId) {
      setExpenseFundId("");
      setExpenseFundConfirmed(false);
    }
    if (nextHidden && quickTemplateFundId === fundId) {
      setQuickTemplateFundId("");
    }
  }

  const refreshFinanceData = useCallback(async () => {
    if (!supabase || !userId) {
      setStartingBalance(0);
      setLowBalanceThreshold(DEFAULT_LOW_BALANCE_THRESHOLD);
      setBudgetStatus(null);
      setCategories([]);
      setTemplates([]);
      setExpenses([]);
      setBalanceAdjustments([]);
      setFunds([]);
      setExpenseFundId("");
      setExpenseFundConfirmed(false);
      return;
    }

    setDataLoading(true);
    setDataError("");

    try {
      const [cfgRes, statusRes, catRes, tplRes, expRes, adjRes, fundsRes] = await Promise.all([
        supabase
          .from("budget_configs")
          .select("starting_balance, low_balance_threshold")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase.rpc("get_budget_limit_status"),
        supabase
          .from("categories")
          .select("id, name, color_hex, icon, monthly_sublimit, sort_order")
          .eq("user_id", userId)
          .order("sort_order", { ascending: true }),
        supabase
          .from("recurring_templates")
          .select("id, label, amount, category_id, payment_method, tags, fund_id")
          .eq("user_id", userId)
          .order("created_at", { ascending: true }),
        supabase
          .from("expenses")
          .select(
            "id, amount, expense_date, description, payment_method, tags, is_recurring, category_id, fund_id, categories(name, color_hex)"
          )
          .eq("user_id", userId)
          .order("expense_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("balance_adjustments")
          .select("id, adjustment_type, amount_delta, previous_balance, new_balance, note, created_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase.from("fund_balances").select("fund_id, name, fund_type, opening_balance, current_balance, is_active, description").eq("user_id", userId),
      ]);

      if (cfgRes.error) throw cfgRes.error;
      if (statusRes.error) throw statusRes.error;
      if (catRes.error) throw catRes.error;
      if (tplRes.error) throw tplRes.error;
      if (expRes.error) throw expRes.error;
      if (adjRes.error) throw adjRes.error;
      if (fundsRes.error) throw fundsRes.error;

      const statusRow = Array.isArray(statusRes.data) ? statusRes.data[0] : statusRes.data;
      const loadedCategories = catRes.data ?? [];

      setStartingBalance(Number(cfgRes.data?.starting_balance ?? 0));
      setLowBalanceThreshold(
        cfgRes.data?.low_balance_threshold == null
          ? DEFAULT_LOW_BALANCE_THRESHOLD
          : Number(cfgRes.data.low_balance_threshold)
      );
      setBudgetStatus(statusRow ?? null);
      setCategories(loadedCategories);
      setTemplates(tplRes.data ?? []);
      setExpenses(expRes.data ?? []);
      setBalanceAdjustments(adjRes.data ?? []);
      const loadedFunds = (fundsRes.data ?? []).map((fund) => ({ ...fund, id: fund.fund_id }));
      setFunds(loadedFunds);
      const savedFundId = localStorage.getItem(`pfa-last-fund-${userId}`) || "";
      setExpenseFundId((current) => current || (loadedFunds.some((f) => f.id === savedFundId && f.is_active) ? savedFundId : loadedFunds.find((f) => f.is_active)?.id || ""));

      if (loadedCategories.length > 0) {
        setCategoryId((prev) => prev || loadedCategories[0].id);
      }
    } catch (err) {
      setDataError(err.message || "Could not fetch finance data.");
    } finally {
      setDataLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    refreshFinanceData();
  }, [refreshFinanceData]);

  async function recordBalanceAdjustment({
    adjustmentType,
    previousVal,
    newVal,
    note = "",
  }) {
    if (!supabase || !userId) return;
    const prevNum = Number(previousVal || 0);
    const nextNum = Number(newVal || 0);
    const delta = nextNum - prevNum;

    const { error } = await supabase.from("balance_adjustments").insert({
      user_id: userId,
      adjustment_type: adjustmentType,
      amount_delta: delta,
      previous_balance: prevNum,
      new_balance: nextNum,
      note,
    });

    if (error) {
      throw error;
    }
  }

  const filteredBalanceAdjustments = useMemo(() => {
    const q = adjustmentSearch.trim().toLowerCase();
    const rangeObj = ADJUSTMENT_DATE_RANGES.find((r) => r.id === filterAdjustmentRange);
    const cutoffMs = rangeObj?.days
      ? Date.now() - rangeObj.days * 24 * 60 * 60 * 1000
      : null;

    return balanceAdjustments.filter((adj) => {
      if (filterAdjustmentType !== "ALL" && adj.adjustment_type !== filterAdjustmentType) {
        return false;
      }

      if (cutoffMs !== null) {
        const createdMs = adj.created_at ? new Date(adj.created_at).getTime() : NaN;
        if (!Number.isFinite(createdMs) || createdMs < cutoffMs) {
          return false;
        }
      }

      if (q) {
        const noteMatch = String(adj.note || "").toLowerCase().includes(q);
        const typeMatch = String(adj.adjustment_type || "").toLowerCase().includes(q);
        const deltaStr = String(adj.amount_delta ?? "").toLowerCase();
        const absDeltaStr = Math.abs(Number(adj.amount_delta || 0)).toFixed(2);
        const prevStr = String(adj.previous_balance ?? "").toLowerCase();
        const newStr = String(adj.new_balance ?? "").toLowerCase();
        const amountMatch =
          deltaStr.includes(q) ||
          absDeltaStr.includes(q) ||
          prevStr.includes(q) ||
          newStr.includes(q);

        if (!noteMatch && !typeMatch && !amountMatch) return false;
      }

      return true;
    });
  }, [balanceAdjustments, filterAdjustmentType, filterAdjustmentRange, adjustmentSearch]);

  const filteredNetDelta = useMemo(
    () =>
      filteredBalanceAdjustments.reduce(
        (sum, adj) => sum + (Number(adj.amount_delta) || 0),
        0
      ),
    [filteredBalanceAdjustments]
  );

  const hasAdjustmentFilterOrSearch =
    filterAdjustmentType !== "ALL" ||
    filterAdjustmentRange !== "ALL" ||
    adjustmentSearch.trim() !== "";

  function handleExportFilteredAdjustmentsCSV() {
    const headers = [
      "Timestamp",
      "Type",
      "Note",
      "Previous Balance (INR)",
      "New Balance (INR)",
      "Delta (INR)",
    ];

    const rows = filteredBalanceAdjustments.map((adj) => {
      const ts = adj.created_at ? new Date(adj.created_at).toLocaleString() : "";
      return [
        csvCell(ts),
        csvCell(adj.adjustment_type || "adjustment"),
        csvCell(adj.note || ""),
        formatCsvAmount(adj.previous_balance),
        formatCsvAmount(adj.new_balance),
        formatCsvSignedDelta(adj.amount_delta),
      ].join(",");
    });

    const summaryLines = [
      "",
      `${csvCell("Type Filter")},${csvCell(filterAdjustmentType)}`,
      `${csvCell("Date Range Filter")},${csvCell(filterAdjustmentRange)}`,
      `${csvCell("Search Query")},${csvCell(adjustmentSearch.trim() || "None")}`,
      `${csvCell("Entries Exported")},${filteredBalanceAdjustments.length}`,
      `${csvCell("Net Balance Delta (INR)")},${formatCsvSignedDelta(filteredNetDelta)}`,
    ];

    const csvContent = [headers.map(csvCell).join(","), ...rows, ...summaryLines].join("\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const typeSlug = String(filterAdjustmentType || "all").toLowerCase();
    const rangeSlug = String(filterAdjustmentRange || "all").toLowerCase();
    link.download = `pfa-balance-adjustments-${typeSlug}-${rangeSlug}-${getTodayLocalISO()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const totalSpent = useMemo(
    () => expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0),
    [expenses]
  );

  const activeFunds = useMemo(() => funds.filter((fund) => fund.is_active), [funds]);
  // Hidden funds remain in account balances/history, but cannot be selected for new expenses.
  const visibleActiveFunds = useMemo(
    () => activeFunds.filter((fund) => !hiddenFundIds.includes(fund.id)),
    [activeFunds, hiddenFundIds]
  );
  const availableBalance = useMemo(
    () => activeFunds.reduce((sum, fund) => sum + (Number(fund.current_balance) || 0), 0),
    [activeFunds]
  );

  const thresholdValue = Math.max(
    0,
    Number(lowBalanceThreshold ?? DEFAULT_LOW_BALANCE_THRESHOLD) || 0
  );

  const balanceWarning = useMemo(() => {
    if (availableBalance < 0) {
      return {
        tone: "negative",
        label: "Overdrawn",
        message: `Spendings exceed starting balance by ₹${Math.abs(availableBalance).toFixed(2)}.`,
      };
    }
    if (availableBalance < thresholdValue) {
      return {
        tone: "low",
        label: "Low Balance",
        message: `Available balance is below ₹${thresholdValue.toFixed(2)}.`,
      };
    }
    return null;
  }, [availableBalance, thresholdValue]);

  const availableTags = useMemo(() => {
    const set = new Set();
    for (const exp of expenses) {
      for (const clean of normalizeTags(exp.tags)) {
        set.add(clean);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [expenses]);

  const filteredLedgerExpenses = useMemo(() => {
    const query = searchKeyword.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (filterPayment !== "ALL" && exp.payment_method !== filterPayment) {
        return false;
      }

      if (filterTag !== "ALL") {
        const expTags = normalizeTags(exp.tags);
        if (!expTags.includes(filterTag)) return false;
      }

      if (query) {
        const descMatch = String(exp.description || "").toLowerCase().includes(query);
        const catMatch = String(exp.categories?.name || "").toLowerCase().includes(query);
        const tagMatch = normalizeTags(exp.tags).some((t) => t.includes(query));
        const amtMatch = String(exp.amount ?? "").toLowerCase().includes(query);
        if (!descMatch && !catMatch && !tagMatch && !amtMatch) return false;
      }

      return true;
    });
  }, [expenses, searchKeyword, filterTag, filterPayment]);

  const hasActiveLedgerFilters =
    searchKeyword.trim() !== "" || filterTag !== "ALL" || filterPayment !== "ALL";

  const activeMetrics = useMemo(() => {
    if (!budgetStatus) return null;
    const period = budgetStatus.active_period || "monthly";
    const map = {
      daily: {
        label: "Daily Limit",
        limit: Number(budgetStatus.daily_limit),
        spent: Number(budgetStatus.daily_spent),
        remaining: Number(budgetStatus.daily_remaining),
        pct: Number(budgetStatus.daily_usage_pct),
      },
      weekly: {
        label: "Weekly Limit",
        limit: Number(budgetStatus.weekly_limit),
        spent: Number(budgetStatus.weekly_spent),
        remaining: Number(budgetStatus.weekly_remaining),
        pct: Number(budgetStatus.weekly_usage_pct),
      },
      monthly: {
        label: "Monthly Limit",
        limit: Number(budgetStatus.monthly_limit),
        spent: Number(budgetStatus.monthly_spent),
        remaining: Number(budgetStatus.monthly_remaining),
        pct: Number(budgetStatus.monthly_usage_pct),
      },
    };
    return { period, ...map[period] };
  }, [budgetStatus]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    if (!supabase) return;
    setAuthLoading(true);
    setAuthErr("");
    setAuthMsg("");

    try {
      if (authMode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (!data.session) {
          setAuthMsg("Account created! If email confirmation is on, confirm your email then log in.");
        }
      }
    } catch (err) {
      setAuthErr(err.message || "Authentication failed.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function applyTopUpAmount(rawValue) {
    if (!supabase || !userId) return;

    const addAmt = Number(rawValue);
    if (!Number.isFinite(addAmt) || addAmt <= 0) {
      setDataError("Enter an amount greater than 0 to add funds.");
      return;
    }

    const eligibleFunds = funds.filter((fund) => fund.is_active);
    setDataError("");
    setTopUpFeedback("");
    setPendingTopUpAmount(addAmt);

    if (eligibleFunds.length === 0) {
      setShowTopUpFundPrompt(true);
      setTopUpFundId("");
      return;
    }

    const lastFundId = localStorage.getItem(`pfa-last-fund-${userId}`) || "";
    const defaultFundId = eligibleFunds.some((fund) => fund.id === lastFundId)
      ? lastFundId
      : eligibleFunds[0].id;
    setTopUpFundId(defaultFundId);
    setShowTopUpFundPrompt(true);
  }

  async function confirmFundTopUp() {
    if (!supabase || !userId) return;
    const addAmt = Number(pendingTopUpAmount);
    const targetFund = funds.find((fund) => fund.id === topUpFundId && fund.is_active);
    if (!targetFund) {
      setDataError("Choose an active fund to receive this top-up.");
      return;
    }
    if (!Number.isFinite(addAmt) || addAmt <= 0) {
      setDataError("Enter an amount greater than 0 to add funds.");
      return;
    }

    setAddingFunds(true);
    setDataError("");
    setTopUpFeedback("");
    try {
      const previousTotal = activeFunds.reduce((sum, fund) => sum + (Number(fund.current_balance) || 0), 0);
      const { error: fundError } = await supabase.from("fund_adjustments").insert({
        user_id: userId,
        fund_id: targetFund.id,
        adjustment_type: "deposit",
        amount_delta: addAmt,
        adjustment_date: getTodayLocalISO(),
        note: `Top-up to ${targetFund.name}`,
      });
      if (fundError) throw fundError;

      await recordBalanceAdjustment({
        adjustmentType: "top_up",
        previousVal: previousTotal,
        newVal: previousTotal + addAmt,
        note: `Top-up +₹${addAmt.toFixed(2)} to ${targetFund.name}`,
      });

      localStorage.setItem(`pfa-last-fund-${userId}`, targetFund.id);
      setExpenseFundId(targetFund.id);
      setPreviousTopUp({ fundId: targetFund.id, amount: addAmt, fundName: targetFund.name });
      setTopUpAmount("");
      setPendingTopUpAmount(0);
      setShowTopUpFundPrompt(false);
      setTopUpFeedback(`Added ₹${addAmt.toFixed(2)} to ${targetFund.name}.`);
      await refreshFinanceData();
    } catch (err) {
      setDataError(err.message || "Failed to add funds to the selected fund.");
    } finally {
      setAddingFunds(false);
    }
  }

  async function handleUndoTopUp() {
    if (!supabase || !userId || !previousTopUp) return;
    const targetFund = funds.find((fund) => fund.id === previousTopUp.fundId);
    if (!targetFund) {
      setDataError("The fund for this top-up could not be found. The top-up was not undone.");
      return;
    }
    const currentFundBalance = Number(targetFund.current_balance) || 0;
    if (currentFundBalance < previousTopUp.amount && !window.confirm("This fund no longer contains the full top-up amount. Undoing it will make the fund balance negative. Continue?")) return;

    setUndoingFunds(true);
    setDataError("");
    try {
      const previousTotal = activeFunds.reduce((sum, fund) => sum + (Number(fund.current_balance) || 0), 0);
      const { error: fundError } = await supabase.from("fund_adjustments").insert({
        user_id: userId,
        fund_id: previousTopUp.fundId,
        adjustment_type: "withdrawal",
        amount_delta: -previousTopUp.amount,
        adjustment_date: getTodayLocalISO(),
        note: `Undo top-up to ${previousTopUp.fundName}`,
      });
      if (fundError) throw fundError;

      await recordBalanceAdjustment({
        adjustmentType: "undo",
        previousVal: previousTotal,
        newVal: previousTotal - previousTopUp.amount,
        note: `Undid ₹${previousTopUp.amount.toFixed(2)} top-up from ${previousTopUp.fundName}`,
      });
      setPreviousTopUp(null);
      setTopUpFeedback(`Undid the top-up from ${previousTopUp.fundName}.`);
      await refreshFinanceData();
    } catch (err) {
      setDataError(err.message || "Failed to undo top-up.");
    } finally {
      setUndoingFunds(false);
    }
  }

  async function handleQuickAddFunds(e) {
    e.preventDefault();
    await applyTopUpAmount(topUpAmount);
  }

  async function handleSwitchPeriod(nextPeriod) {
    if (!supabase || !userId) return;
    setDataError("");
    const { error } = await supabase
      .from("budget_configs")
      .update({ active_period: nextPeriod })
      .eq("user_id", userId);

    if (error) {
      setDataError(error.message);
      return;
    }
    await refreshFinanceData();
  }

  async function handleSaveLimits(limitsPayload) {
    if (!supabase || !userId) return;
    const prevBalance = Math.max(0, Number(startingBalance || 0));
    const hasNewBalance = limitsPayload.starting_balance != null;
    const nextBalance = hasNewBalance
      ? Math.max(0, Number(limitsPayload.starting_balance) || 0)
      : prevBalance;

    const { error } = await supabase
      .from("budget_configs")
      .update(limitsPayload)
      .eq("user_id", userId);
    if (error) throw error;

    if (hasNewBalance && nextBalance !== prevBalance) {
      await recordBalanceAdjustment({
        adjustmentType: "manual_set",
        previousVal: prevBalance,
        newVal: nextBalance,
        note: `Updated starting balance in settings (₹${prevBalance.toFixed(2)} → ₹${nextBalance.toFixed(2)})`,
      });
    }

    setPreviousTopUp(null);
    await refreshFinanceData();
  }

  async function handleAddCategory(catPayload) {
    if (!supabase || !userId) return;
    const { error } = await supabase.from("categories").insert({
      user_id: userId,
      ...catPayload,
    });
    if (error) throw error;
    await refreshFinanceData();
  }

  async function handleUpdateCategory(catId, updates) {
    if (!supabase || !userId) return;
    const { error } = await supabase
      .from("categories")
      .update(updates)
      .eq("id", catId)
      .eq("user_id", userId);
    if (error) throw error;
    await refreshFinanceData();
  }

  async function handleDeleteCategory(catId) {
    if (!supabase || !userId) return;
    const { error } = await supabase
      .from("categories")
      .delete()
      .eq("id", catId)
      .eq("user_id", userId);
    if (error) throw error;
    await refreshFinanceData();
  }

  async function handleAddTemplate(tplPayload) {
    if (!supabase || !userId) return;
    const { error } = await supabase.from("recurring_templates").insert({
      user_id: userId,
      ...tplPayload,
    });
    if (error) throw error;
    await refreshFinanceData();
  }

  async function handleDeleteTemplate(tplId) {
    if (!supabase || !userId) return;
    const { error } = await supabase
      .from("recurring_templates")
      .delete()
      .eq("id", tplId)
      .eq("user_id", userId);
    if (error) throw error;
    await refreshFinanceData();
  }

  function handleExportBackup() {
    const payload = {
      exported_at: new Date().toISOString(),
      starting_balance: startingBalance,
      low_balance_threshold: lowBalanceThreshold,
      budget_status: budgetStatus,
      categories,
      templates,
      expenses,
      balance_adjustments: balanceAdjustments,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pfa-backup-${getTodayLocalISO()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function resolveMappedCategoryId(
    rawCategoryId,
    fallbackCategoryName,
    oldIdToNewId,
    catIdToName,
    existingByLowerName
  ) {
    if (rawCategoryId && oldIdToNewId.has(rawCategoryId)) {
      return oldIdToNewId.get(rawCategoryId);
    }
    const fallbackName =
      fallbackCategoryName || (rawCategoryId ? catIdToName.get(rawCategoryId) : "") || "";
    if (fallbackName) {
      return existingByLowerName.get(String(fallbackName).trim().toLowerCase()) || null;
    }
    return null;
  }

  async function handleRestoreBackup(backupData) {
    if (!supabase || !userId) return "";
    if (!backupData || typeof backupData !== "object") {
      throw new Error("Backup file must contain a JSON object.");
    }

    const backupCategories = Array.isArray(backupData.categories) ? backupData.categories : [];
    const backupTemplates = Array.isArray(backupData.templates) ? backupData.templates : [];
    const backupExpenses = Array.isArray(backupData.expenses) ? backupData.expenses : [];
    const backupStatus = backupData.budget_status;
    const hasBackupStartingBalance = backupData.starting_balance != null;
    const hasBackupThreshold = backupData.low_balance_threshold != null;

    if (
      backupExpenses.length === 0 &&
      backupTemplates.length === 0 &&
      backupCategories.length === 0 &&
      !backupStatus &&
      !hasBackupStartingBalance &&
      !hasBackupThreshold
    ) {
      throw new Error("No categories, presets, expenses, or budget limits found in backup.");
    }

    const prevBalance = Math.max(0, Number(startingBalance || 0));
    const restoredStartingBalance = hasBackupStartingBalance
      ? Math.max(0, Number(backupData.starting_balance) || 0)
      : prevBalance;

    const catIdToName = new Map();
    for (const c of backupCategories) {
      if (c?.id && c?.name) {
        catIdToName.set(c.id, String(c.name).trim());
      }
    }

    const existingByLowerName = new Map(
      categories.map((c) => [String(c.name || "").trim().toLowerCase(), c.id])
    );

    const oldIdToNewId = new Map();
    let createdCats = 0;

    for (const c of backupCategories) {
      const nameTrimmed = String(c?.name || "").trim();
      if (!nameTrimmed) continue;
      const lower = nameTrimmed.toLowerCase();

      if (existingByLowerName.has(lower)) {
        if (c.id) oldIdToNewId.set(c.id, existingByLowerName.get(lower));
      } else {
        const { data: insertedCat, error: catErr } = await supabase
          .from("categories")
          .insert({
            user_id: userId,
            name: nameTrimmed,
            color_hex: c.color_hex || "#10b981",
            icon: c.icon || null,
            monthly_sublimit:
              c.monthly_sublimit == null || c.monthly_sublimit === ""
                ? null
                : Number(c.monthly_sublimit),
            sort_order: Number(c.sort_order) || categories.length + createdCats + 1,
          })
          .select("id")
          .single();

        if (catErr) throw catErr;
        if (insertedCat?.id) {
          existingByLowerName.set(lower, insertedCat.id);
          if (c.id) oldIdToNewId.set(c.id, insertedCat.id);
          createdCats += 1;
        }
      }
    }

    const seenTemplateFingerprints = new Set(
      templates.map((tpl) => buildTemplateFingerprint(tpl))
    );
    const templatesToInsert = [];
    let skippedDuplicateTemplates = 0;

    for (const tpl of backupTemplates) {
      const cleanLabel = String(tpl?.label || "").trim();
      const amt = Number(tpl?.amount);
      if (!cleanLabel || !amt || amt <= 0) continue;

      const mappedCategoryId = resolveMappedCategoryId(
        tpl.category_id,
        tpl.category_name,
        oldIdToNewId,
        catIdToName,
        existingByLowerName
      );

      const candidateTpl = {
        user_id: userId,
        label: cleanLabel,
        amount: amt,
        category_id: mappedCategoryId,
        payment_method: tpl.payment_method || "UPI",
        tags: normalizeTags(tpl.tags),
      };

      const fp = buildTemplateFingerprint(candidateTpl);
      if (seenTemplateFingerprints.has(fp)) {
        skippedDuplicateTemplates += 1;
        continue;
      }

      seenTemplateFingerprints.add(fp);
      templatesToInsert.push(candidateTpl);
    }

    if (templatesToInsert.length > 0) {
      const { error: tplErr } = await supabase
        .from("recurring_templates")
        .insert(templatesToInsert);
      if (tplErr) throw tplErr;
    }

    const seenExpenseFingerprints = new Set(
      expenses.map((exp) => buildExpenseFingerprint(exp))
    );

    const rowsToInsert = [];
    let skippedDuplicateExpenses = 0;

    for (const exp of backupExpenses) {
      const amt = Number(exp?.amount);
      if (!amt || amt <= 0) continue;

      const mappedCategoryId = resolveMappedCategoryId(
        exp.category_id,
        exp.categories?.name,
        oldIdToNewId,
        catIdToName,
        existingByLowerName
      );

      const candidate = {
        user_id: userId,
        category_id: mappedCategoryId,
        amount: amt,
        expense_date: exp.expense_date || getTodayLocalISO(),
        description: String(exp.description || "").trim(),
        payment_method: exp.payment_method || "UPI",
        tags: normalizeTags(exp.tags),
        is_recurring: Boolean(exp.is_recurring),
      };

      const fp = buildExpenseFingerprint(candidate);
      if (seenExpenseFingerprints.has(fp)) {
        skippedDuplicateExpenses += 1;
        continue;
      }

      seenExpenseFingerprints.add(fp);
      rowsToInsert.push(candidate);
    }

    if (rowsToInsert.length > 0) {
      const { error: expErr } = await supabase.from("expenses").insert(rowsToInsert);
      if (expErr) throw expErr;
    }

    const limitsUpdate = {};
    if (hasBackupStartingBalance) {
      limitsUpdate.starting_balance = restoredStartingBalance;
    }
    if (hasBackupThreshold) {
      limitsUpdate.low_balance_threshold = Math.max(
        0,
        Number(backupData.low_balance_threshold) || 0
      );
    }
    if (backupStatus && typeof backupStatus === "object") {
      if (backupStatus.daily_limit != null) limitsUpdate.daily_limit = Number(backupStatus.daily_limit);
      if (backupStatus.weekly_limit != null) limitsUpdate.weekly_limit = Number(backupStatus.weekly_limit);
      if (backupStatus.monthly_limit != null)
        limitsUpdate.monthly_limit = Number(backupStatus.monthly_limit);
      if (typeof backupStatus.rollover_unused === "boolean") {
        limitsUpdate.rollover_unused = backupStatus.rollover_unused;
      }
    }
    if (Object.keys(limitsUpdate).length > 0) {
      const { error: limErr } = await supabase
        .from("budget_configs")
        .update(limitsUpdate)
        .eq("user_id", userId);
      if (limErr) throw limErr;
    }

    if (hasBackupStartingBalance && restoredStartingBalance !== prevBalance) {
      await recordBalanceAdjustment({
        adjustmentType: "restore",
        previousVal: prevBalance,
        newVal: restoredStartingBalance,
        note: `Restored starting balance from JSON backup (₹${restoredStartingBalance.toFixed(2)})`,
      });
    }

    setPreviousTopUp(null);
    await refreshFinanceData();
    return (
      `Restored ${rowsToInsert.length} expenses (${skippedDuplicateExpenses} duplicates skipped), ` +
      `${templatesToInsert.length} presets (${skippedDuplicateTemplates} duplicates skipped), ` +
      `and ${createdCats} new categories.`
    );
  }

  async function handleAddExpense(e) {
    e.preventDefault();
    if (!supabase || !userId) return;

    const numericAmount = Number(amount);
    if (!expenseFundId || !expenseFundConfirmed || !visibleActiveFunds.some((fund) => fund.id === expenseFundId)) {
      setDataError("Select a visible, active fund and confirm it before saving the expense.");
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      setDataError("Enter an expense amount greater than 0.");
      return;
    }

    setSubmitting(true);
    setDataError("");
    setFormFeedback("");

    const parsedTags = normalizeTags(tagsInput.split(","));

    try {
      const { error } = await supabase.from("expenses").insert({
        user_id: userId,
        category_id: categoryId || null,
        amount: numericAmount,
        expense_date: expenseDate || getTodayLocalISO(),
        description: description.trim(),
        payment_method: paymentMethod,
        tags: parsedTags,
        fund_id: expenseFundId,
      });

      if (error) throw error;

      setAmount("");
      setDescription("");
      setTagsInput("");
      localStorage.setItem(`pfa-last-fund-${userId}`, expenseFundId);
      setExpenseFundConfirmed(false);
      setFormFeedback("Expense saved.");
      await refreshFinanceData();
    } catch (err) {
      setDataError(err.message || "Failed to add expense.");
    } finally {
      setSubmitting(false);
    }
  }

  function startInlineEdit(exp) {
    setEditingId(exp.id);
    setEditDraft({
      amount: String(exp.amount),
      category_id: exp.category_id || "",
      description: exp.description || "",
      expense_date: exp.expense_date || getTodayLocalISO(),
      payment_method: exp.payment_method || "UPI",
      fund_id: exp.fund_id || "",
      tagsText: Array.isArray(exp.tags) ? exp.tags.join(", ") : "",
    });
  }

  function cancelInlineEdit() {
    setEditingId(null);
    setEditDraft(null);
  }

  async function handleSaveInlineEdit(expenseId) {
    if (!supabase || !userId || !editDraft) return;
    const numericAmount = Number(editDraft.amount);
    if (!editDraft.fund_id || !funds.some((fund) => fund.id === editDraft.fund_id && fund.is_active)) {
      setDataError("Choose an active fund before saving this expense. Historical unassigned expenses must be assigned manually if edited.");
      return;
    }
    if (!numericAmount || numericAmount <= 0) {
      setDataError("Edited amount must be greater than 0.");
      return;
    }

    setSavingEdit(true);
    setDataError("");
    setFormFeedback("");

    const parsedTags = normalizeTags(String(editDraft.tagsText || "").split(","));

    try {
      const { error } = await supabase
        .from("expenses")
        .update({
          amount: numericAmount,
          category_id: editDraft.category_id || null,
          description: String(editDraft.description || "").trim(),
          expense_date: editDraft.expense_date || getTodayLocalISO(),
          payment_method: editDraft.payment_method || "UPI",
          tags: parsedTags,
          fund_id: editDraft.fund_id,
        })
        .eq("id", expenseId)
        .eq("user_id", userId);

      if (error) throw error;

      setEditingId(null);
      setEditDraft(null);
      setFormFeedback("Expense updated.");
      await refreshFinanceData();
    } catch (err) {
      setDataError(err.message || "Failed to update expense.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleQuickTemplate(tpl, selectedFundId = "") {
    if (!supabase || !userId) return;
    // Every 1-Tap Expense requires a fresh, explicit fund choice. Never reuse a preset
    // fund or the previously selected expense fund.
    const chosenFundId = selectedFundId;
    if (!chosenFundId) {
      setPendingQuickTemplate(tpl);
      setQuickTemplateFundId("");
      setDataError("");
      return;
    }
    if (!visibleActiveFunds.some((fund) => fund.id === chosenFundId)) {
      setDataError("That fund is hidden or inactive. Choose a visible, active fund.");
      setQuickTemplateFundId("");
      return;
    }
    setSubmitting(true);
    setDataError("");
    try {
      const { error } = await supabase.from("expenses").insert({
        user_id: userId,
        category_id: tpl.category_id || null,
        amount: Number(tpl.amount),
        expense_date: getTodayLocalISO(),
        description: tpl.label,
        payment_method: tpl.payment_method || "UPI",
        tags: tpl.tags || [],
        fund_id: chosenFundId,
        is_recurring: true,
      });
      if (error) throw error;
      localStorage.setItem(`pfa-last-fund-${userId}`, chosenFundId);
      setExpenseFundId(chosenFundId);
      setExpenseFundConfirmed(true);
      setPendingQuickTemplate(null);
      setFormFeedback(`Logged "${tpl.label}" (₹${tpl.amount}).`);
      await refreshFinanceData();
    } catch (err) {
      setDataError(err.message || "Quick log failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteExpense(expenseId) {
    if (!supabase || !userId) return;
    const { error } = await supabase
      .from("expenses")
      .delete()
      .eq("id", expenseId)
      .eq("user_id", userId);

    if (error) {
      setDataError(error.message);
      return;
    }
    if (editingId === expenseId) {
      cancelInlineEdit();
    }
    await refreshFinanceData();
  }

  const shellClass = darkMode
    ? "min-h-screen bg-[#0b0c0c] text-[#f4f6f5] transition-colors duration-200"
    : "min-h-screen bg-[#f6f7f5] text-[#0e1112] transition-colors duration-200";
  const cardClass = darkMode
    ? "rounded-3xl border border-white/10 bg-[#141616]/95 p-5 sm:p-6 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65)]"
    : "rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-[0_8px_24px_-8px_rgba(14,17,18,0.06)]";
  const subCardClass = darkMode
    ? "rounded-2xl border border-white/8 bg-[#1c1f1f] p-3.5"
    : "rounded-2xl border border-slate-200/80 bg-[#f6f7f5] p-3.5";
  const inputClass = darkMode
    ? "w-full rounded-xl border border-white/12 bg-[#1d2020] px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 transition focus:border-emerald-500 focus:outline-none"
    : "w-full rounded-xl border border-slate-200 bg-[#f9faf8] px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-emerald-600 focus:bg-white focus:outline-none";
  const ghostBtnClass = darkMode
    ? "rounded-xl border border-white/12 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-400"
    : "rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-600/40 hover:bg-emerald-50 hover:text-emerald-700";

  if (!hasEnvKeys) {
    return (
      <div className={shellClass}>
        <main className="mx-auto max-w-lg p-6">
          <div className={cardClass}>
            <h1 className="text-lg font-bold text-amber-500">Supabase Keys Missing</h1>
            <p className="mt-2 text-sm opacity-85">
              Ensure <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> are in{" "}
              <code>.env</code> without a UTF-8 BOM, then restart <code>npm run dev</code>.
            </p>
          </div>
        </main>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className={shellClass}>
        <p className="p-6 text-sm">Loading session...</p>
      </div>
    );
  }

  if (!userId) {
    return (
      <div className={shellClass}>
        <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
          <div className="mb-5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img
                src="/logo.svg"
                alt="PFA logo"
                className="h-12 w-12 shrink-0 object-contain"
                onError={(event) => { event.currentTarget.style.display = "none"; }}
              />
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  PFA Workspace
                </span>
                <h1 className="mt-1.5 text-xl font-bold tracking-tight">Personal Finance Analyzer</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className={ghostBtnClass}
            >
              {darkMode ? "☀ Light" : "🌙 Dark"}
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className={`${cardClass} space-y-4`}>
            <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-500/10 p-1">
              <button
                type="button"
                onClick={() => {
                  setAuthMode("login");
                  setAuthErr("");
                  setAuthMsg("");
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  authMode === "login"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "opacity-75 hover:opacity-100"
                }`}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode("signup");
                  setAuthErr("");
                  setAuthMsg("");
                }}
                className={`rounded-xl py-2 text-xs font-semibold transition ${
                  authMode === "signup"
                    ? "bg-emerald-600 text-white shadow-sm"
                    : "opacity-75 hover:opacity-100"
                }`}
              >
                Sign Up
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium opacity-75">Email</label>
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium opacity-75">Password</label>
              <input
                type="password"
                required
                minLength={6}
                placeholder="Minimum 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </div>

            {authErr && <p className="text-xs font-medium text-rose-500">{authErr}</p>}
            {authMsg && <p className="text-xs font-medium text-emerald-500">{authMsg}</p>}

            <button
              type="submit"
              disabled={authLoading}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-50"
            >
              {authLoading
                ? "Authenticating..."
                : authMode === "login"
                ? "Log In with Password"
                : "Create Account"}
            </button>
          </form>
        </main>
      </div>
    );
  }

  const pct = activeMetrics?.pct ?? 0;
  const barColor =
    pct >= 90 ? "bg-rose-500" : pct >= 75 ? "bg-amber-500" : "bg-emerald-500";

  const netDeltaBadgeClass =
    filteredNetDelta > 0
      ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
      : filteredNetDelta < 0
      ? "border-rose-500/35 bg-rose-500/12 text-rose-600 dark:text-rose-400"
      : "border-slate-500/25 bg-slate-500/10 text-slate-500 dark:text-slate-400";

  const netDeltaFormatted =
    filteredNetDelta > 0
      ? `+₹${filteredNetDelta.toFixed(2)}`
      : filteredNetDelta < 0
      ? `−₹${Math.abs(filteredNetDelta).toFixed(2)}`
      : "₹0.00";

  return (
    <div className={shellClass}>
      <div className="flex min-h-screen">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-20 flex-col items-center border-r border-slate-500/15 bg-white/80 py-5 backdrop-blur-xl dark:bg-[#101313]/90 md:flex xl:w-60 xl:items-stretch xl:px-4">
          <div className="mb-8 flex items-center gap-3 px-2">
            <img
              src="/logo.svg"
              alt="PFA logo"
              className="h-10 w-10 shrink-0 rounded-xl object-contain"
              onError={(event) => { event.currentTarget.style.display = "none"; }}
            />
            <span className="hidden text-sm font-bold xl:block">PFA<span className="block text-[10px] font-medium opacity-50">Finance Analyzer</span></span>
          </div>
          <nav className="flex w-full flex-1 flex-col gap-2">
            {[{id:"overview",icon:"⌂",label:"Overview"},{id:"analytics",icon:"⌁",label:"Analytics"},{id:"transactions",icon:"⇄",label:"Transactions"},{id:"balance",icon:"◷",label:"Balance History"},{id:"budgets",icon:"◎",label:"Budgets"},{id:"reports",icon:"⇩",label:"Reports"},{id:"funds",icon:"₹",label:"Funds"},{id:"settings",icon:"⚙",label:"Settings"}].map(item => (
              <button key={item.id} type="button" title={item.label} onClick={() => setActivePage(item.id)} className={`flex items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold transition xl:justify-start ${activePage===item.id ? "bg-emerald-600 text-white shadow-lg shadow-emerald-600/20" : "opacity-65 hover:bg-slate-500/10 hover:opacity-100"}`}>
                <span className="w-6 text-center text-lg">{item.icon}</span><span className="hidden xl:inline">{item.label}</span>
              </button>
            ))}
          </nav>
          <div className="hidden border-t border-slate-500/15 pt-4 text-center text-[10px] opacity-45 xl:block">Personal Finance Analyzer</div>
        </aside>
        <main className="min-w-0 flex-1 pb-24 md:ml-20 md:pb-8 xl:ml-60">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:px-6 sm:py-7">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-500/15 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <img
                src="/logo.svg"
                alt="PFA logo"
                className="h-8 w-8 shrink-0 object-contain"
                onError={(event) => { event.currentTarget.style.display = "none"; }}
              />
              <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
                Personal Finance Analyzer
              </h1>
            </div>
            <p className="mt-0.5 text-xs opacity-65">{session.user.email}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className={ghostBtnClass}
            >
              {darkMode ? "☀ Light" : "🌙 Dark"}
            </button>
            <button
              type="button"
              onClick={() => supabase.auth.signOut()}
              className="rounded-xl border border-slate-500/20 px-3 py-1.5 text-xs font-semibold opacity-80 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-500 hover:opacity-100"
            >
              Sign Out
            </button>
          </div>
        </header>

        {dataError && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-500">
            {dataError}
          </div>
        )}

        <div className="flex items-end justify-between gap-3">
          <div><p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-600">Personal Finance</p><h2 className="mt-1 text-2xl font-bold tracking-tight">{{overview:"Overview",analytics:"Analytics",transactions:"Transactions",balance:"Balance History",budgets:"Budgets",reports:"Reports",funds:"Funds",settings:"Settings"}[activePage]}</h2><p className="mt-1 text-xs opacity-60">Manage and understand your money in one place</p></div>
          <span className="hidden rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-600 sm:inline-flex">Live account data</span>
        </div>

        {pendingQuickTemplate && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="quick-template-fund-title">
            <div className={`${cardClass} w-full max-w-md space-y-4`}>
              <div>
                <h3 id="quick-template-fund-title" className="text-lg font-bold">Choose a fund for {pendingQuickTemplate.label}</h3>
                <p className="mt-1 text-xs opacity-65">₹{Number(pendingQuickTemplate.amount).toFixed(2)} will be recorded as an expense from the selected fund.</p>
              </div>
              {visibleActiveFunds.length ? <>
                <label className="block text-xs font-medium">Pay from
                  <select className={`${inputClass} mt-1`} value={quickTemplateFundId} onChange={(event) => setQuickTemplateFundId(event.target.value)}>
                    <option value="">Select an active fund</option>
                    {visibleActiveFunds.map((fund) => <option key={fund.id} value={fund.id}>{fund.name} · ₹{Number(fund.current_balance || 0).toFixed(2)}</option>)}
                  </select>
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setPendingQuickTemplate(null)} className={ghostBtnClass}>Cancel</button>
                  <button type="button" disabled={submitting || !quickTemplateFundId} onClick={() => handleQuickTemplate(pendingQuickTemplate, quickTemplateFundId)} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{submitting ? "Logging..." : "Log Expense"}</button>
                </div>
              </> : <>
                <p className="text-xs opacity-70">There are no visible, active funds available for this expense. Show an existing fund in Settings → My Funds Visibility, or create a new fund.</p>
                <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={() => setPendingQuickTemplate(null)} className={ghostBtnClass}>Cancel</button><button type="button" onClick={() => { setPendingQuickTemplate(null); setActivePage("settings"); }} className={ghostBtnClass}>Open Settings</button><button type="button" onClick={() => { setPendingQuickTemplate(null); setActivePage("funds"); }} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Create Fund</button></div>
              </>}
            </div>
          </div>
        )}

        {showTopUpFundPrompt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="topup-fund-dialog-title">
            <div className={`${cardClass} w-full max-w-md space-y-4`}>
              <div>
                <h3 id="topup-fund-dialog-title" className="text-lg font-bold">Choose a fund for this top-up</h3>
                <p className="mt-1 text-xs opacity-65">₹{Number(pendingTopUpAmount || 0).toFixed(2)} will be added to the selected fund and included in Balance History.</p>
              </div>
              {activeFunds.length > 0 ? (
                <>
                  <label className="block text-xs font-medium">Top up which fund?
                    <select className={`${inputClass} mt-1`} value={topUpFundId} onChange={(event) => setTopUpFundId(event.target.value)} required>
                      <option value="">Select an active fund</option>
                      {activeFunds.map((fund) => <option key={fund.id} value={fund.id}>{fund.name} · ₹{Number(fund.current_balance || 0).toFixed(2)}</option>)}
                    </select>
                  </label>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setShowTopUpFundPrompt(false)} className={ghostBtnClass}>Cancel</button>
                    <button type="button" disabled={addingFunds || !topUpFundId} onClick={confirmFundTopUp} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">{addingFunds ? "Adding..." : "Confirm Top-Up"}</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-600">You don't have an active fund yet. Create a fund before adding this top-up.</p>
                  <div className="flex flex-wrap justify-end gap-2">
                    <button type="button" onClick={() => setShowTopUpFundPrompt(false)} className={ghostBtnClass}>Cancel</button>
                    <button type="button" onClick={() => { setShowTopUpFundPrompt(false); setFundTypeForCreation("cash"); setActivePage("funds"); }} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Create Fund</button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {showFundTypePrompt && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="fund-type-dialog-title">
            <div className={`${cardClass} w-full max-w-md space-y-4`}>
              <div>
                <h3 id="fund-type-dialog-title" className="text-lg font-bold">Choose a fund type</h3>
                <p className="mt-1 text-xs opacity-65">Select where you keep this money. You can enter the fund name and balance on the Funds page.</p>
              </div>
              <select
                className={inputClass}
                value={fundTypeForCreation}
                onChange={(event) => setFundTypeForCreation(event.target.value)}
              >
                <option value="cash">Cash</option>
                <option value="bank_account">Bank Account</option>
                <option value="digital_wallet">Digital Wallet</option>
                <option value="other">Other</option>
              </select>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => setShowFundTypePrompt(false)} className={ghostBtnClass}>Cancel</button>
                <button type="button" onClick={() => { setShowFundTypePrompt(false); setActivePage("funds"); }} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Create Fund</button>
              </div>
            </div>
          </div>
        )}

        {activePage === "funds" && (
          <FundManagement supabase={supabase} userId={userId} funds={funds} darkMode={darkMode} initialFundType={fundTypeForCreation} onRefresh={refreshFinanceData} />
        )}

        {activePage === "settings" && (
          <SettingsPanel
            budgetStatus={budgetStatus}
            startingBalance={startingBalance}
            lowBalanceThreshold={lowBalanceThreshold}
            totalSpent={totalSpent}
            categories={categories}
            expenses={expenses}
            templates={templates}
            funds={funds}
            darkMode={darkMode}
            fundBalanceColorLimit={fundBalanceColorLimit}
            hiddenFundIds={hiddenFundIds}
            onFundBalanceColorLimitChange={setFundBalanceColorLimit}
            onToggleFundsVisibility={handleToggleFundsVisibility}
            onSaveLimits={handleSaveLimits}
            onAddCategory={handleAddCategory}
            onUpdateCategory={handleUpdateCategory}
            onDeleteCategory={handleDeleteCategory}
            onAddTemplate={handleAddTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onExportBackup={handleExportBackup}
            onRestoreBackup={handleRestoreBackup}
          />
        )}

        {activePage === "overview" && (
          <>
          <section className={cardClass}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div><h3 className="font-bold">Fund Balances</h3><p className="text-xs opacity-60">Green: at or above your limit · Red: below your limit</p></div>
              <button type="button" onClick={() => setShowFundTypePrompt(true)} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white">+ Add Fund</button>
            </div>
            <div className="mb-3 rounded-xl bg-slate-500/5 p-3">
              <p className="text-xs opacity-60">Total Visible Fund Balance</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">₹{activeFunds.filter((fund) => !hiddenFundIds.includes(fund.id)).reduce((sum, fund) => sum + (Number(fund.current_balance) || 0), 0).toFixed(2)}</p>
            </div>
            {activeFunds.length === 0 ? <p className="text-sm opacity-60">No active funds yet. Add your first fund to get started.</p> : activeFunds.every((fund) => hiddenFundIds.includes(fund.id)) ? <p className="text-sm opacity-60">All active fund cards are hidden. You can show individual funds from Settings → My Funds Visibility.</p> :
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {activeFunds.filter((fund) => !hiddenFundIds.includes(fund.id)).map((fund) => {
                  const balance = Number(fund.current_balance) || 0;
                  const healthy = balance >= fundBalanceColorLimit;
                  return <div key={fund.id} className="rounded-xl border border-slate-500/15 p-3">
                    <p className="text-xs font-medium opacity-65">{fund.name}</p>
                    <p className={`mt-1 text-lg font-bold tabular-nums ${healthy ? "text-emerald-500" : "text-rose-500"}`}>₹{balance.toFixed(2)}</p>
                    <p className="mt-1 text-[10px] capitalize opacity-50">{String(fund.fund_type || "other").replaceAll("_", " ")}</p>
                  </div>;
                })}
              </div>}
            {funds.some((fund) => !fund.is_active) && <div className="mt-3 rounded-xl border border-amber-500/20 p-3"><p className="text-xs font-semibold text-amber-600">Inactive funds</p><div className="mt-2 space-y-1">{funds.filter((fund) => !fund.is_active).map((fund) => <p key={fund.id} className="flex justify-between gap-3 text-xs"><span>{fund.name}</span><span className="tabular-nums">₹{Number(fund.current_balance || 0).toFixed(2)}</span></p>)}</div></div>}
          </section>
        {activeMetrics && budgetStatus && (
          <section className={cardClass}>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className={`${subCardClass} flex flex-col justify-between lg:col-span-7`}>
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider opacity-65">
                      Total Available Balance
                    </span>
                    {balanceWarning && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          balanceWarning.tone === "negative"
                            ? "border-rose-500/35 bg-rose-500/15 text-rose-500"
                            : "border-amber-500/35 bg-amber-500/15 text-amber-500"
                        }`}
                      >
                        {balanceWarning.label}
                      </span>
                    )}
                  </div>

                  <p
                    className={`tabular-nums mt-1.5 text-3xl font-bold tracking-tight sm:text-4xl ${
                      availableBalance < 0
                        ? "text-rose-500"
                        : availableBalance < thresholdValue
                        ? "text-amber-500"
                        : "text-emerald-500"
                    }`}
                  >
                    ₹{availableBalance.toFixed(2)}
                  </p>

                  {balanceWarning && (
                    <p
                      className={`mt-1 text-xs font-medium ${
                        balanceWarning.tone === "negative" ? "text-rose-500" : "text-amber-500"
                      }`}
                    >
                      {balanceWarning.message}
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.03]">
                      <p className="text-[11px] opacity-65">Starting Balance</p>
                      <p className="tabular-nums mt-0.5 text-sm font-bold">
                        ₹{Number(startingBalance).toFixed(2)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.03]">
                      <p className="text-[11px] opacity-65">Total Spendings</p>
                      <p className="tabular-nums mt-0.5 text-sm font-bold text-rose-500">
                        −₹{totalSpent.toFixed(2)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-500/15 pt-3.5">
                  <form onSubmit={handleQuickAddFunds} className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder="Top-up amount ₹"
                      value={topUpAmount}
                      onChange={(e) => setTopUpAmount(e.target.value)}
                      className={`${inputClass} tabular-nums w-28 py-1.5 text-xs`}
                    />
                    <button
                      type="submit"
                      disabled={addingFunds || undoingFunds}
                      className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {addingFunds ? "Adding..." : "+ Add Funds"}
                    </button>
                  </form>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {TOP_UP_PRESETS.map((presetAmt) => (
                      <button
                        key={presetAmt}
                        type="button"
                        disabled={addingFunds || undoingFunds}
                        onClick={() => applyTopUpAmount(presetAmt)}
                        className="tabular-nums rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-600 transition hover:bg-emerald-500/20 dark:text-emerald-400 disabled:opacity-50"
                      >
                        +₹{presetAmt}
                      </button>
                    ))}
                  </div>

                  {topUpFeedback && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-emerald-500">
                        {topUpFeedback}
                      </span>
                      {previousTopUp != null && (
                        <button
                          type="button"
                          disabled={undoingFunds || addingFunds}
                          onClick={handleUndoTopUp}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-500 hover:bg-amber-500/20 disabled:opacity-50"
                        >
                          {undoingFunds ? "Undoing..." : "Undo"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className={`${subCardClass} flex flex-col justify-between lg:col-span-5`}>
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider opacity-65">
                      {activeMetrics.label}
                    </span>

                    <div className="flex rounded-xl bg-black/[0.04] p-0.5 dark:bg-white/[0.05]">
                      {["daily", "weekly", "monthly"].map((period) => (
                        <button
                          key={period}
                          type="button"
                          onClick={() => handleSwitchPeriod(period)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                            activeMetrics.period === period
                              ? "bg-emerald-600 text-white shadow-xs"
                              : "opacity-70 hover:opacity-100"
                          }`}
                        >
                          {period}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="tabular-nums text-2xl font-bold tracking-tight sm:text-3xl">
                      ₹{activeMetrics.spent.toFixed(2)}
                    </span>
                    <span className="tabular-nums text-xs opacity-65">
                      of ₹{activeMetrics.limit.toFixed(2)} ({activeMetrics.pct}%)
                    </span>
                  </div>

                  <div className="mt-3.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-500/15">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${Math.min(activeMetrics.pct, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.03]">
                    <p className="text-[11px] opacity-65">Remaining ({activeMetrics.period})</p>
                    <p
                      className={`tabular-nums mt-0.5 font-bold ${
                        activeMetrics.remaining < 0 ? "text-rose-500" : "text-emerald-500"
                      }`}
                    >
                      ₹{activeMetrics.remaining.toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.03]">
                    <p className="text-[11px] opacity-65">Safe Daily Pace</p>
                    <p className="tabular-nums mt-0.5 font-bold">
                      ₹{Number(budgetStatus.safe_daily_pace).toFixed(2)}/d
                    </p>
                  </div>
                  <div className="rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.03]">
                    <p className="text-[11px] opacity-65">This Week</p>
                    <p className="tabular-nums mt-0.5 font-bold">
                      ₹{Number(budgetStatus.weekly_spent).toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-xl bg-black/[0.03] px-3 py-2 dark:bg-white/[0.03]">
                    <p className="text-[11px] opacity-65">This Month</p>
                    <p className="tabular-nums mt-0.5 font-bold">
                      ₹{Number(budgetStatus.monthly_spent).toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className={cardClass}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold tracking-tight">Log Expense</h2>
              <p className="text-xs opacity-65">Record a new transaction or tap a saved preset</p>
            </div>
            {templates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {templates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleQuickTemplate(tpl)}
                    className="tabular-nums rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 transition hover:bg-emerald-500/20 dark:text-emerald-400 disabled:opacity-50"
                  >
                    + {tpl.label} · ₹{tpl.amount}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form onSubmit={handleAddExpense} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                placeholder="150.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={inputClass}
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">Fund (required)</label>
              <select value={expenseFundId} onChange={(e) => { setExpenseFundId(e.target.value); setExpenseFundConfirmed(false); }} className={inputClass} required>
                <option value="">Select fund</option>
                {visibleActiveFunds.map((fund) => <option key={fund.id} value={fund.id}>{fund.name}</option>)}
              </select>
              <label className="mt-2 flex items-center gap-2 text-[11px] opacity-75">
                <input type="checkbox" checked={expenseFundConfirmed} onChange={(e) => setExpenseFundConfirmed(e.target.checked)} disabled={!expenseFundId} />
                Confirm this fund for this expense
              </label>
            </div>

            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-medium opacity-75">Description</label>
              <input
                type="text"
                placeholder="Lunch, metro ticket, notes..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">Date</label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">Payment</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className={inputClass}
              >
                {["UPI", "Cash", "Card", "Bank Transfer", "Other"].map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <input
                type="text"
                placeholder="Optional tags (comma-separated, e.g. meal, college, essential)"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-50"
              >
                {submitting ? "Saving..." : "+ Add Expense"}
              </button>
            </div>
          </form>

          {formFeedback && (
            <p className="mt-2.5 text-xs font-medium text-emerald-500">{formFeedback}</p>
          )}
        </section>

          </>
        )}

        {(activePage === "analytics" || activePage === "reports") && (
        <AnalyticsAndReports
          expenses={expenses}
          categories={categories}
          funds={funds}
          balanceAdjustments={balanceAdjustments}
          startingBalance={startingBalance}
          lowBalanceThreshold={thresholdValue}
          darkMode={darkMode}
          userEmail={session.user.email}
        />
        )}

        {activePage === "balance" && (
          <>
        <section className={cardClass}>
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div>
                <h2 className="text-base font-bold tracking-tight">Balance Adjustment History</h2>
                <p className="text-xs opacity-65">
                  Top-ups, undo reverts, manual sets, and JSON restores
                </p>
              </div>
              <span
                className={`tabular-nums rounded-full border px-2.5 py-0.5 text-xs font-bold ${netDeltaBadgeClass}`}
              >
                Net Delta: {netDeltaFormatted}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: "ALL", label: "All" },
                { id: "top_up", label: "Top-Up" },
                { id: "undo", label: "Undo" },
                { id: "manual_set", label: "Set" },
                { id: "restore", label: "Restore" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterAdjustmentType(tab.id)}
                  className={`rounded-xl px-2.5 py-1 text-xs font-semibold transition ${
                    filterAdjustmentType === tab.id
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-500/10 opacity-75 hover:opacity-100"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
              {hasAdjustmentFilterOrSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterAdjustmentType("ALL");
                    setFilterAdjustmentRange("ALL");
                    setAdjustmentSearch("");
                  }}
                  className={ghostBtnClass}
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                disabled={filteredBalanceAdjustments.length === 0}
                onClick={handleExportFilteredAdjustmentsCSV}
                className={`${ghostBtnClass} disabled:opacity-40`}
              >
                Export CSV
              </button>
              <span className="tabular-nums ml-1 text-xs opacity-65">
                ({filteredBalanceAdjustments.length}
                {hasAdjustmentFilterOrSearch ? ` of ${balanceAdjustments.length}` : ""})
              </span>
            </div>
          </div>

          <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-500/10 p-1">
              {ADJUSTMENT_DATE_RANGES.map((range) => (
                <button
                  key={range.id}
                  type="button"
                  onClick={() => setFilterAdjustmentRange(range.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    filterAdjustmentRange === range.id
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                      : "opacity-75 hover:opacity-100"
                  }`}
                >
                  {range.label}
                </button>
              ))}
            </div>

            <input
              type="text"
              placeholder="Search adjustments by note, type, or amount..."
              value={adjustmentSearch}
              onChange={(e) => setAdjustmentSearch(e.target.value)}
              className={`${inputClass} flex-1 py-1.5 text-xs`}
            />
          </div>

          {filteredBalanceAdjustments.length === 0 ? (
            <p className="py-5 text-center text-xs opacity-70">
              {balanceAdjustments.length === 0
                ? "No starting balance adjustments logged yet. Use Quick Top-Up above to record one."
                : "No balance adjustments match the selected filter, date range, or search."}
            </p>
          ) : (
            <div className="divide-y divide-slate-500/15">
              {filteredBalanceAdjustments.map((adj) => {
                const badge = formatAdjustmentBadge(adj.adjustment_type);
                const deltaNum = Number(adj.amount_delta || 0);
                const isPositive = deltaNum >= 0;
                const ts = adj.created_at ? new Date(adj.created_at).toLocaleString() : "";

                return (
                  <div
                    key={adj.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs transition hover:bg-slate-500/[0.03]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="font-semibold">
                          {adj.note || "Starting balance updated"}
                        </span>
                      </div>
                      <p className="tabular-nums mt-1 opacity-65">
                        {ts} · ₹{Number(adj.previous_balance).toFixed(2)} → ₹
                        {Number(adj.new_balance).toFixed(2)}
                      </p>
                    </div>

                    <span
                      className={`tabular-nums text-sm font-bold ${
                        isPositive ? "text-emerald-500" : "text-rose-500"
                      }`}
                    >
                      {isPositive ? `+₹${deltaNum.toFixed(2)}` : `−₹${Math.abs(deltaNum).toFixed(2)}`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>

          </>
        )}

        {activePage === "transactions" && (
          <>
        <section className={cardClass}>
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="tabular-nums text-base font-bold tracking-tight">
                Recent Expenses ({filteredLedgerExpenses.length}
                {hasActiveLedgerFilters ? ` of ${expenses.length}` : ""})
              </h2>
              <p className="text-xs opacity-65">Search, filter by tag or payment mode, or edit inline</p>
            </div>
            <div className="flex items-center gap-2">
              {hasActiveLedgerFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchKeyword("");
                    setFilterTag("ALL");
                    setFilterPayment("ALL");
                  }}
                  className={ghostBtnClass}
                >
                  Clear Filters
                </button>
              )}
              {dataLoading && <span className="text-xs opacity-65">Refreshing...</span>}
            </div>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Search description, category, tag, or amount..."
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              className={`${inputClass} py-1.5 text-xs`}
            />

            <select
              value={filterTag}
              onChange={(e) => setFilterTag(e.target.value)}
              className={`${inputClass} py-1.5 text-xs`}
            >
              <option value="ALL">All Tags</option>
              {availableTags.map((tag) => (
                <option key={tag} value={tag}>
                  #{tag}
                </option>
              ))}
            </select>

            <select
              value={filterPayment}
              onChange={(e) => setFilterPayment(e.target.value)}
              className={`${inputClass} py-1.5 text-xs`}
            >
              <option value="ALL">All Payment Modes</option>
              {["UPI", "Cash", "Card", "Bank Transfer", "Other"].map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </div>

          {filteredLedgerExpenses.length === 0 ? (
            <p className="py-6 text-center text-sm opacity-70">
              {expenses.length === 0
                ? "No expenses logged yet. Add your first expense above."
                : "No matching expenses found for your current search or filter."}
            </p>
          ) : (
            <div className="divide-y divide-slate-500/15">
              {filteredLedgerExpenses.map((exp) => {
                const isEditing = editingId === exp.id && editDraft;

                if (isEditing) {
                  return (
                    <div key={exp.id} className="space-y-2.5 py-3.5 text-sm">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={editDraft.amount}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, amount: e.target.value }))
                          }
                          className={`${inputClass} tabular-nums py-1.5 text-xs`}
                        />

                        <select
                          value={editDraft.category_id}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, category_id: e.target.value }))
                          }
                          className={`${inputClass} py-1.5 text-xs`}
                        >
                          <option value="">Uncategorized</option>
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>

                        <input
                          type="text"
                          placeholder="Description"
                          value={editDraft.description}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, description: e.target.value }))
                          }
                          className={`${inputClass} py-1.5 text-xs lg:col-span-2`}
                        />

                        <input
                          type="date"
                          value={editDraft.expense_date}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, expense_date: e.target.value }))
                          }
                          className={`${inputClass} tabular-nums py-1.5 text-xs`}
                        />

                        <select
                          value={editDraft.payment_method}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, payment_method: e.target.value }))
                          }
                          className={`${inputClass} py-1.5 text-xs`}
                        >
                          {["UPI", "Cash", "Card", "Bank Transfer", "Other"].map((mode) => (
                            <option key={mode} value={mode}>
                              {mode}
                            </option>
                          ))}
                        </select>
                        <select value={editDraft.fund_id} onChange={(e) => setEditDraft((d) => ({ ...d, fund_id: e.target.value }))} className={`${inputClass} py-1.5 text-xs`}>
                          <option value="">Select fund (required)</option>
                          {funds.filter((fund) => fund.is_active).map((fund) => <option key={fund.id} value={fund.id}>{fund.name}</option>)}
                        </select>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          placeholder="Tags (comma-separated)"
                          value={editDraft.tagsText}
                          onChange={(e) =>
                            setEditDraft((d) => ({ ...d, tagsText: e.target.value }))
                          }
                          className={`${inputClass} flex-1 py-1.5 text-xs`}
                        />

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveInlineEdit(exp.id)}
                            className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                          >
                            {savingEdit ? "Saving..." : "Save"}
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={cancelInlineEdit}
                            className={ghostBtnClass}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-3 py-3 text-sm transition hover:bg-slate-500/[0.03]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="inline-block h-3 w-3 shrink-0 rounded-full ring-2 ring-black/5 dark:ring-white/10"
                          style={{ backgroundColor: exp.categories?.color_hex || "#64748b" }}
                        />
                        <p className="truncate font-semibold">
                          {exp.description || exp.categories?.name || "Expense"}
                        </p>
                      </div>
                      <p className="tabular-nums mt-0.5 pl-5 text-xs opacity-65">
                        {exp.expense_date} · {exp.categories?.name || "Uncategorized"} ·{" "}
                        {exp.payment_method} · {funds.find((fund) => fund.id === exp.fund_id)?.name || "Historical / unassigned"}
                        {exp.tags?.length > 0 && ` · #${exp.tags.join(" #")}`}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 sm:gap-3">
                      <span className="tabular-nums font-bold">
                        ₹{Number(exp.amount).toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={() => startInlineEdit(exp)}
                        title="Edit expense"
                        className="rounded-lg px-2 py-1 text-xs font-medium opacity-75 transition hover:bg-emerald-500/15 hover:text-emerald-500 hover:opacity-100"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(exp.id)}
                        title="Delete expense"
                        className="rounded-lg px-2 py-1 text-xs font-medium opacity-60 transition hover:bg-rose-500/15 hover:text-rose-500 hover:opacity-100"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
          </>
        )}

        {activePage === "budgets" && budgetStatus && (
          <section className={cardClass}>
            <h3 className="text-base font-bold">Budget overview</h3>
            <p className="mt-1 text-xs opacity-65">Your budget figures from the existing finance data.</p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[{label:"Daily",spent:budgetStatus.daily_spent,limit:budgetStatus.daily_limit},{label:"Weekly",spent:budgetStatus.weekly_spent,limit:budgetStatus.weekly_limit},{label:"Monthly",spent:budgetStatus.monthly_spent,limit:budgetStatus.monthly_limit}].map(item => { const spent=Number(item.spent)||0; const limit=Number(item.limit)||0; const pct=limit>0?Math.min(100,spent/limit*100):0; return <div key={item.label} className="rounded-2xl bg-slate-500/5 p-4"><p className="text-xs font-semibold opacity-65">{item.label} budget</p><p className="mt-2 text-xl font-bold tabular-nums">₹{spent.toFixed(2)} <span className="text-xs font-medium opacity-50">/ ₹{limit.toFixed(2)}</span></p><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-500/15"><div className={`h-full rounded-full ${pct>=90?"bg-rose-500":pct>=75?"bg-amber-500":"bg-emerald-500"}`} style={{width:`${pct}%`}} /></div><p className="mt-2 text-[11px] opacity-60">{limit>0?`${pct.toFixed(0)}% used`:"No limit configured"}</p></div>; })}
            </div>
            <p className="mt-4 text-xs opacity-60">To change limits, open Settings.</p><button type="button" onClick={()=>setActivePage("settings")} className="mt-3 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white">Open Settings</button>
          </section>
        )}

      </div>
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-8 border-t border-slate-500/15 bg-white/95 px-2 py-2 backdrop-blur-xl dark:bg-[#101313]/95 md:hidden">
          {[{id:"overview",icon:"⌂",label:"Home"},{id:"analytics",icon:"⌁",label:"Charts"},{id:"transactions",icon:"⇄",label:"Activity"},{id:"balance",icon:"◷",label:"Balance"},{id:"budgets",icon:"◎",label:"Budget"},{id:"reports",icon:"⇩",label:"Reports"},{id:"funds",icon:"₹",label:"Funds"},{id:"settings",icon:"⚙",label:"Settings"}].map(item=><button key={item.id} type="button" onClick={()=>setActivePage(item.id)} className={`flex flex-col items-center gap-1 rounded-xl py-1 text-[10px] font-semibold ${activePage===item.id?"text-emerald-600":"opacity-55"}`}><span className="text-lg leading-5">{item.icon}</span>{item.label}</button>)}
        </nav>
      </div>
    </div>
  );
}