import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export function useFinanceData(userId) {
  const [budgetStatus, setBudgetStatus] = useState(null);
  const [categories, setCategories] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const refreshAll = useCallback(async () => {
    if (!userId) {
      setBudgetStatus(null);
      setCategories([]);
      setExpenses([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [statusRes, catRes, expRes] = await Promise.all([
        supabase.rpc("get_budget_limit_status"),
        supabase
          .from("categories")
          .select("id, name, color_hex, icon, monthly_sublimit, sort_order")
          .eq("user_id", userId)
          .order("sort_order", { ascending: true }),
        supabase
          .from("expenses")
          .select("id, amount, expense_date, description, payment_method, tags, is_recurring, category_id, categories(name, color_hex, icon)")
          .eq("user_id", userId)
          .order("expense_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      if (statusRes.error) throw statusRes.error;
      if (catRes.error) throw catRes.error;
      if (expRes.error) throw expRes.error;

      // get_budget_limit_status returns a table (array of rows)
      const statusRow = Array.isArray(statusRes.data) ? statusRes.data[0] : statusRes.data;

      setBudgetStatus(statusRow ?? null);
      setCategories(catRes.data ?? []);
      setExpenses(expRes.data ?? []);
    } catch (err) {
      setError(err.message || "Failed to load finance data.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  async function addExpense({ amount, categoryId, description, expenseDate, paymentMethod = "UPI", tags = [] }) {
    if (!userId) return;
    const { error: insertError } = await supabase.from("expenses").insert({
      user_id: userId,
      category_id: categoryId || null,
      amount: Number(amount),
      expense_date: expenseDate,
      description: description.trim(),
      payment_method: paymentMethod,
      tags,
    });
    if (insertError) throw insertError;
    await refreshAll();
  }

  async function setActivePeriod(activePeriod) {
    if (!userId) return;
    const { error: updateError } = await supabase
      .from("budget_configs")
      .update({ active_period: activePeriod })
      .eq("user_id", userId);
    if (updateError) throw updateError;
    await refreshAll();
  }

  return {
    budgetStatus,
    categories,
    expenses,
    loading,
    error,
    refreshAll,
    addExpense,
    setActivePeriod,
  };
}