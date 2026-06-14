const STORAGE_KEY = "monthly-budget-ledger-v1";
const METHODS = ["現金", "信用卡A", "信用卡B"];

const els = {
  todayLabel: document.querySelector("#todayLabel"),
  monthSelect: document.querySelector("#monthSelect"),
  currentMonthButton: document.querySelector("#currentMonthButton"),
  selectedMonthLabel: document.querySelector("#selectedMonthLabel"),
  balanceAmount: document.querySelector("#balanceAmount"),
  spentAmount: document.querySelector("#spentAmount"),
  spentProgress: document.querySelector("#spentProgress"),
  budgetInput: document.querySelector("#budgetInput"),
  saveBudgetButton: document.querySelector("#saveBudgetButton"),
  transactionForm: document.querySelector("#transactionForm"),
  nameInput: document.querySelector("#nameInput"),
  amountInput: document.querySelector("#amountInput"),
  methodInput: document.querySelector("#methodInput"),
  dateInput: document.querySelector("#dateInput"),
  methodStats: document.querySelector("#methodStats"),
  methodTotalLabel: document.querySelector("#methodTotalLabel"),
  transactionList: document.querySelector("#transactionList"),
  transactionCount: document.querySelector("#transactionCount"),
  monthlyClosings: document.querySelector("#monthlyClosings"),
  methodTemplate: document.querySelector("#methodTemplate"),
  transactionTemplate: document.querySelector("#transactionTemplate"),
};

const numberFormatter = new Intl.NumberFormat("zh-TW", {
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("zh-TW", {
  month: "long",
  day: "numeric",
  weekday: "short",
});

let state = loadState();
let selectedMonth = getMonthKey(new Date());

init();

function init() {
  ensureMonthBudget(selectedMonth);
  els.todayLabel.textContent = dateFormatter.format(new Date());
  els.dateInput.value = toDateInputValue(new Date());
  bindEvents();
  render();

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  }
}

function bindEvents() {
  els.saveBudgetButton.addEventListener("click", saveBudget);
  els.budgetInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveBudget();
    }
  });

  els.currentMonthButton.addEventListener("click", () => {
    selectedMonth = getMonthKey(new Date());
    ensureMonthBudget(selectedMonth);
    render();
  });

  els.monthSelect.addEventListener("change", (event) => {
    selectedMonth = event.target.value;
    ensureMonthBudget(selectedMonth);
    render();
  });

  els.transactionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    addTransaction();
  });
}

function loadState() {
  const fallback = {
    defaultBudget: 10000,
    budgets: {},
    transactions: [],
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return {
      ...fallback,
      ...saved,
      budgets: saved?.budgets ?? {},
      transactions: Array.isArray(saved?.transactions) ? saved.transactions : [],
    };
  } catch {
    return fallback;
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function ensureMonthBudget(monthKey) {
  if (!(monthKey in state.budgets)) {
    state.budgets[monthKey] = state.defaultBudget;
    saveState();
  }
}

function saveBudget() {
  const budget = Math.max(0, Math.round(Number(els.budgetInput.value) || 0));
  state.budgets[selectedMonth] = budget;

  if (selectedMonth === getMonthKey(new Date())) {
    state.defaultBudget = budget;
  }

  saveState();
  render();
}

function addTransaction() {
  const amount = Math.round(Number(els.amountInput.value) || 0);
  const date = els.dateInput.value || toDateInputValue(new Date());
  const month = getMonthKey(new Date(`${date}T00:00:00`));
  const name = els.nameInput.value.trim();

  if (!name || amount <= 0) return;

  ensureMonthBudget(month);
  state.transactions.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    name,
    amount,
    method: els.methodInput.value,
    date,
    month,
    createdAt: new Date().toISOString(),
  });

  selectedMonth = month;
  saveState();
  els.transactionForm.reset();
  els.dateInput.value = toDateInputValue(new Date());
  els.methodInput.value = "現金";
  els.nameInput.focus();
  render();
}

function deleteTransaction(id) {
  state.transactions = state.transactions.filter((transaction) => transaction.id !== id);
  saveState();
  render();
}

function render() {
  ensureMonthBudget(selectedMonth);
  renderMonthSelect();
  renderSummary();
  renderMethods();
  renderTransactions();
  renderClosings();
}

function renderMonthSelect() {
  const months = getVisibleMonths();
  els.monthSelect.innerHTML = "";

  months.forEach((month) => {
    const option = document.createElement("option");
    option.value = month;
    option.textContent = formatMonth(month);
    option.selected = month === selectedMonth;
    els.monthSelect.append(option);
  });
}

function renderSummary() {
  const budget = state.budgets[selectedMonth] ?? state.defaultBudget;
  const transactions = getMonthTransactions(selectedMonth);
  const spent = sum(transactions.map((transaction) => transaction.amount));
  const balance = budget - spent;
  const progress = budget > 0 ? Math.min((spent / budget) * 100, 100) : 0;

  els.selectedMonthLabel.textContent = formatMonth(selectedMonth);
  els.budgetInput.value = budget;
  els.spentAmount.textContent = formatMoney(spent);
  els.balanceAmount.textContent = formatMoney(balance);
  els.balanceAmount.classList.toggle("negative", balance < 0);
  els.spentProgress.style.width = `${progress}%`;
  els.spentProgress.classList.toggle("over", spent > budget && budget > 0);
}

function renderMethods() {
  const transactions = getMonthTransactions(selectedMonth);
  const total = sum(transactions.map((transaction) => transaction.amount));
  const totals = METHODS.map((method) => ({
    method,
    total: sum(transactions.filter((transaction) => transaction.method === method).map((transaction) => transaction.amount)),
  }));

  els.methodTotalLabel.textContent = formatMoney(total);
  els.methodStats.innerHTML = "";

  totals.forEach(({ method, total: methodTotal }) => {
    const row = els.methodTemplate.content.firstElementChild.cloneNode(true);
    const percent = total > 0 ? Math.round((methodTotal / total) * 100) : 0;
    row.querySelector("strong").textContent = method;
    row.querySelector("span").textContent = `${percent}%`;
    row.querySelector("b").textContent = formatMoney(methodTotal);
    els.methodStats.append(row);
  });
}

function renderTransactions() {
  const transactions = getMonthTransactions(selectedMonth);
  els.transactionList.innerHTML = "";
  els.transactionCount.textContent = `${transactions.length} 筆`;

  if (transactions.length === 0) {
    els.transactionList.append(emptyState("這個月還沒有消費"));
    return;
  }

  transactions.forEach((transaction) => {
    const row = els.transactionTemplate.content.firstElementChild.cloneNode(true);
    row.querySelector("strong").textContent = transaction.name;
    row.querySelector("span").textContent = `${formatDate(transaction.date)} · ${transaction.method}`;
    row.querySelector("b").textContent = formatMoney(transaction.amount);
    row.querySelector("button").addEventListener("click", () => deleteTransaction(transaction.id));
    els.transactionList.append(row);
  });
}

function renderClosings() {
  const months = getVisibleMonths();
  const currentMonth = getMonthKey(new Date());
  els.monthlyClosings.innerHTML = "";

  months.forEach((month) => {
    const budget = state.budgets[month] ?? state.defaultBudget;
    const spent = sum(getMonthTransactions(month).map((transaction) => transaction.amount));
    const balance = budget - spent;
    const row = document.createElement("button");
    row.type = "button";
    row.className = `closing-row${month === currentMonth ? " current" : ""}`;
    row.innerHTML = `
      <div>
        <strong>${formatMonth(month)}</strong>
        <span>花費 ${formatMoney(spent)}</span>
      </div>
      <b>${formatMoney(balance)}</b>
    `;
    row.addEventListener("click", () => {
      selectedMonth = month;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    els.monthlyClosings.append(row);
  });
}

function getMonthTransactions(month) {
  return state.transactions
    .filter((transaction) => transaction.month === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

function getVisibleMonths() {
  const months = new Set([getMonthKey(new Date()), selectedMonth, ...Object.keys(state.budgets)]);
  state.transactions.forEach((transaction) => months.add(transaction.month));
  return [...months].sort((a, b) => b.localeCompare(a));
}

function emptyState(text) {
  const node = document.createElement("div");
  node.className = "empty-state";
  node.textContent = text;
  return node;
}

function sum(numbers) {
  return numbers.reduce((total, number) => total + number, 0);
}

function formatMoney(amount) {
  const sign = amount < 0 ? "-" : "";
  return `${sign}NT$${numberFormatter.format(Math.abs(amount))}`;
}

function formatDate(value) {
  return dateFormatter.format(new Date(`${value}T00:00:00`));
}

function formatMonth(monthKey) {
  const [year, month] = monthKey.split("-");
  return `${year} 年 ${Number(month)} 月`;
}

function getMonthKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
