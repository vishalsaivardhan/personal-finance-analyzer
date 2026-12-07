import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

function csvCell(value) {
  const str = String(value ?? "");
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

function formatAmount(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : "0.00";
}

function formatSignedDelta(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return "0.00";
  return num > 0 ? `+${num.toFixed(2)}` : `-${Math.abs(num).toFixed(2)}`;
}

function getTodayISO() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function exportExpensesToCSV({
  expenses = [],
  balanceAdjustments = [],
  rangeLabel = "All Time",
  startingBalance = 0,
  lowBalanceThreshold = 500,
  filePrefix = "pfa-report",
}) {
  const headers = ["Date", "Description", "Category", "Payment Method", "Tags", "Amount (INR)"];
  const rows = expenses.map((exp) => {
    const dateStr = String(exp.expense_date || "").slice(0, 10);
    const desc = exp.description || exp.categories?.name || "Expense";
    const catName = exp.categories?.name || "Uncategorized";
    const payMode = exp.payment_method || "UPI";
    const tagsStr = Array.isArray(exp.tags) && exp.tags.length > 0 ? exp.tags.join(" | ") : "";
    const amt = formatAmount(exp.amount);
    return [
      csvCell(dateStr),
      csvCell(desc),
      csvCell(catName),
      csvCell(payMode),
      csvCell(tagsStr),
      amt,
    ].join(",");
  });

  const totalSpent = expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
  const numericStarting = Number(startingBalance || 0);
  const availableBalance = numericStarting - totalSpent;
  const numericThreshold = Number(lowBalanceThreshold ?? 500);

  const summaryLines = [
    "",
    `${csvCell("Range")},${csvCell(rangeLabel)}`,
    `${csvCell("Starting Balance (INR)")},${formatAmount(numericStarting)}`,
    `${csvCell("Total Spendings (INR)")},${formatAmount(totalSpent)}`,
    `${csvCell("Total Available Balance (INR)")},${formatAmount(availableBalance)}`,
    `${csvCell("Low-Balance Threshold (INR)")},${formatAmount(numericThreshold)}`,
  ];

  const adjustmentLines = [];
  if (Array.isArray(balanceAdjustments) && balanceAdjustments.length > 0) {
    adjustmentLines.push(
      "",
      csvCell("Balance Adjustment History"),
      ["Timestamp", "Type", "Note", "Previous (INR)", "New (INR)", "Delta (INR)"]
        .map(csvCell)
        .join(",")
    );

    for (const adj of balanceAdjustments) {
      const ts = adj.created_at ? new Date(adj.created_at).toLocaleString() : "";
      adjustmentLines.push(
        [
          csvCell(ts),
          csvCell(adj.adjustment_type || "adjustment"),
          csvCell(adj.note || ""),
          formatAmount(adj.previous_balance),
          formatAmount(adj.new_balance),
          formatSignedDelta(adj.amount_delta),
        ].join(",")
      );
    }
  }

  const csvContent = [
    headers.map(csvCell).join(","),
    ...rows,
    ...summaryLines,
    ...adjustmentLines,
  ].join("\n");

  const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filePrefix}-${getTodayISO()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportExpensesToPDF({
  expenses = [],
  categoryTotals = [],
  balanceAdjustments = [],
  rangeLabel = "All Time",
  userEmail = "",
  startingBalance = 0,
  lowBalanceThreshold = 500,
  filePrefix = "pfa-report",
}) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const totalSpent = expenses.reduce((sum, exp) => sum + (Number(exp.amount) || 0), 0);
  const numericStarting = Number(startingBalance || 0);
  const availableBalance = numericStarting - totalSpent;
  const numericThreshold = Number(lowBalanceThreshold ?? 500);

  // Header Banner
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 0, pageWidth, 68, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("Personal Finance Analyzer - Expense Report", 36, 30);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  const metaLine = [
    `Period: ${rangeLabel}`,
    `Generated: ${new Date().toLocaleDateString()}`,
    userEmail ? `Account: ${userEmail}` : null,
  ]
    .filter(Boolean)
    .join("   |   ");
  doc.text(metaLine, 36, 50);

  // Balance & Spending Summary Table
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Balance & Spending Summary", 36, 94);

  autoTable(doc, {
    startY: 102,
    head: [["Metric", "Value"]],
    body: [
      ["Total Available Balance", `INR ${formatAmount(availableBalance)}`],
      ["Starting Balance", `INR ${formatAmount(numericStarting)}`],
      ["Total Spendings Subtracted", `INR ${formatAmount(totalSpent)}`],
      ["Low-Balance Warning Threshold", `INR ${formatAmount(numericThreshold)}`],
      ["Transactions Count", String(expenses.length)],
      ["Balance Adjustments Logged", String(balanceAdjustments.length)],
    ],
    theme: "grid",
    styles: { fontSize: 9.5, cellPadding: 6 },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    columnStyles: { 1: { halign: "right", fontStyle: "bold" } },
  });

  let nextY = (doc.lastAutoTable?.finalY ?? 240) + 22;

  // Category Breakdown Table
  if (Array.isArray(categoryTotals) && categoryTotals.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("Category Breakdown", 36, nextY);

    autoTable(doc, {
      startY: nextY + 8,
      head: [["Category", "Share", "Amount (INR)"]],
      body: categoryTotals.map((item) => [
        item.name || "Uncategorized",
        `${item.pct ?? 0}%`,
        formatAmount(item.total),
      ]),
      theme: "striped",
      styles: { fontSize: 9, cellPadding: 5 },
      headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255] },
      columnStyles: {
        1: { halign: "right" },
        2: { halign: "right" },
      },
    });

    nextY = (doc.lastAutoTable?.finalY ?? nextY) + 22;
  }

  // Expenses Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Expenses Ledger", 36, nextY);

  autoTable(doc, {
    startY: nextY + 8,
    head: [["Date", "Description", "Category", "Payment", "Amount (INR)"]],
    body:
      expenses.length > 0
        ? expenses.map((exp) => [
            String(exp.expense_date || "").slice(0, 10),
            exp.description || exp.categories?.name || "Expense",
            exp.categories?.name || "Uncategorized",
            exp.payment_method || "UPI",
            formatAmount(exp.amount),
          ])
        : [["-", "No expenses in selected range", "-", "-", "0.00"]],
    theme: "striped",
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255] },
    columnStyles: { 4: { halign: "right" } },
  });

  nextY = (doc.lastAutoTable?.finalY ?? nextY) + 22;

  // Balance Adjustment History Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Balance Adjustment History", 36, nextY);

  autoTable(doc, {
    startY: nextY + 8,
    head: [["Date / Time", "Type", "Note", "New Balance (INR)", "Delta (INR)"]],
    body:
      Array.isArray(balanceAdjustments) && balanceAdjustments.length > 0
        ? balanceAdjustments.map((adj) => [
            adj.created_at ? new Date(adj.created_at).toLocaleString() : "-",
            adj.adjustment_type || "adjustment",
            adj.note || "-",
            formatAmount(adj.new_balance),
            formatSignedDelta(adj.amount_delta),
          ])
        : [["-", "-", "No balance adjustments recorded", "-", "0.00"]],
    theme: "striped",
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255] },
    columnStyles: {
      3: { halign: "right" },
      4: { halign: "right" },
    },
  });

  doc.save(`${filePrefix}-${getTodayISO()}.pdf`);
}