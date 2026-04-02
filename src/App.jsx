import { useCallback, useEffect, useState } from 'react';
import './App.css';

const categoryGroups = {
  expense: [
    { value: 'food', label: 'Food & dining' },
    { value: 'housing', label: 'Housing' },
    { value: 'transport', label: 'Transport' },
    { value: 'utilities', label: 'Utilities' },
    { value: 'shopping', label: 'Shopping' },
    { value: 'entertainment', label: 'Entertainment' },
    { value: 'health', label: 'Health' },
    { value: 'travel', label: 'Travel' },
    { value: 'other', label: 'Other' },
  ],
  income: [
    { value: 'salary', label: 'Salary' },
    { value: 'freelance', label: 'Freelance' },
    { value: 'bonus', label: 'Bonus' },
    { value: 'refund', label: 'Refund' },
    { value: 'other', label: 'Other' },
  ],
};

const allCategoryOptions = Object.values(categoryGroups)
  .flat()
  .filter((option, index, options) => options.findIndex((item) => item.value === option.value) === index);

const categoryLookup = allCategoryOptions.reduce((lookup, option) => {
  lookup[option.value] = option;
  return lookup;
}, {});

const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

function getTodayValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseDateParts(value) {
  const [year, month, day = '1'] = value.split('-');
  return new Date(Number(year), Number(month) - 1, Number(day));
}

function formatCurrency(value) {
  return currencyFormatter.format(value);
}

function formatDisplayDate(value) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parseDateParts(value));
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatMonthLabel(value) {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(parseDateParts(`${value}-01`));
}

function getCategoryOptions(type) {
  return categoryGroups[type] ?? categoryGroups.expense;
}

function getCategoryLabel(value) {
  return categoryLookup[value]?.label ?? 'Other';
}

function createEmptyForm(today, type = 'expense') {
  return {
    description: '',
    amount: '',
    type,
    category: getCategoryOptions(type)[0].value,
    date: today,
    note: '',
  };
}

function normalizeTransaction(item, index) {
  const type = item?.type === 'income' ? 'income' : 'expense';
  const amount = Number(item?.amount);
  const balanceAfter = Number(item?.balanceAfter);
  const debitAmount = Number(item?.debitAmount);
  const creditAmount = Number(item?.creditAmount);

  return {
    id: item?.id ?? `txn-${index + 1}`,
    description:
      typeof item?.description === 'string' && item.description.trim()
        ? item.description.trim()
        : 'Untitled transaction',
    amount: Number.isFinite(amount) && amount > 0 ? amount : 0,
    type,
    category:
      typeof item?.category === 'string' && item.category.trim()
        ? item.category.trim()
        : getCategoryOptions(type)[0].value,
    date:
      typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
        ? item.date
        : getTodayValue(),
    note: typeof item?.note === 'string' ? item.note.trim() : '',
    source: item?.source === 'statement' ? 'statement' : 'manual',
    accountName: typeof item?.accountName === 'string' ? item.accountName.trim() : '',
    statementFile: typeof item?.statementFile === 'string' ? item.statementFile.trim() : '',
    reference: typeof item?.reference === 'string' ? item.reference.trim() : '',
    balanceAfter: Number.isFinite(balanceAfter) ? balanceAfter : null,
    debitAmount:
      Number.isFinite(debitAmount) && debitAmount > 0
        ? debitAmount
        : type === 'expense'
          ? amount
          : null,
    creditAmount:
      Number.isFinite(creditAmount) && creditAmount > 0
        ? creditAmount
        : type === 'income'
          ? amount
          : null,
  };
}

function normalizeImportSummary(summary) {
  if (!summary || typeof summary !== 'object') {
    return null;
  }

  return {
    fileName: typeof summary.fileName === 'string' ? summary.fileName : '',
    bankName: typeof summary.bankName === 'string' ? summary.bankName : '',
    importedAt: typeof summary.importedAt === 'string' ? summary.importedAt : '',
    importedCount: Number(summary.importedCount) || 0,
    skippedCount: Number(summary.skippedCount) || 0,
    expenseCount: Number(summary.expenseCount) || 0,
    incomeCount: Number(summary.incomeCount) || 0,
    expenseTotal: Number(summary.expenseTotal) || 0,
    incomeTotal: Number(summary.incomeTotal) || 0,
  };
}

function normalizeDashboard(payload) {
  return {
    monthlyBudget:
      Number.isFinite(Number(payload?.monthlyBudget)) && Number(payload.monthlyBudget) >= 0
        ? Number(payload.monthlyBudget)
        : 0,
    transactions: Array.isArray(payload?.transactions)
      ? payload.transactions.map(normalizeTransaction).filter((item) => item.amount > 0)
      : [],
    lastImportSummary: normalizeImportSummary(payload?.lastImportSummary),
  };
}

async function request(endpoint, options = {}) {
  const response = await fetch(endpoint, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  });

  if (response.status === 204) {
    return null;
  }

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    throw new Error(payload?.message ?? 'Something went wrong while talking to the backend.');
  }

  return payload;
}

const fetchDashboard = () => request('/api/bootstrap');
const createTransactionRequest = (transaction) =>
  request('/api/transactions', { method: 'POST', body: JSON.stringify(transaction) });
const importStatementRequest = (statement) =>
  request('/api/statements/import', { method: 'POST', body: JSON.stringify(statement) });
const deleteTransactionRequest = (id) => request(`/api/transactions/${id}`, { method: 'DELETE' });
const updateBudgetRequest = (monthlyBudget) =>
  request('/api/budget', { method: 'PUT', body: JSON.stringify({ monthlyBudget }) });

function StatCard({ label, value, helper, pill, tone }) {
  return (
    <article className={`stat-card ${tone}`}>
      <div className="stat-card-header">
        <p className="stat-card-label">{label}</p>
        <span className="stat-card-pill">{pill}</span>
      </div>
      <h2 className="stat-card-value">{value}</h2>
      <p className="stat-card-helper">{helper}</p>
    </article>
  );
}

function getTransactionDetails(transaction) {
  const details = [];
  if (transaction.accountName) details.push(`Account: ${transaction.accountName}`);
  if (transaction.reference) details.push(`Ref: ${transaction.reference}`);
  if (Number.isFinite(transaction.balanceAfter)) details.push(`Balance: ${formatCurrency(transaction.balanceAfter)}`);
  if (transaction.statementFile) details.push(`File: ${transaction.statementFile}`);
  return details;
}

function formatCellCurrency(value) {
  return Number.isFinite(value) && value > 0 ? formatCurrency(value) : '--';
}

function App() {
  const today = getTodayValue();
  const currentMonth = today.slice(0, 7);

  const [transactions, setTransactions] = useState([]);
  const [monthlyBudget, setMonthlyBudget] = useState(0);
  const [budgetDraft, setBudgetDraft] = useState('0');
  const [lastImportSummary, setLastImportSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingBudget, setIsSavingBudget] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState('');
  const [apiError, setApiError] = useState('');
  const [formError, setFormError] = useState('');
  const [statementError, setStatementError] = useState('');
  const [statementMessage, setStatementMessage] = useState('');
  const [selectedStatementFile, setSelectedStatementFile] = useState(null);
  const [statementBankName, setStatementBankName] = useState('');
  const [statementInputKey, setStatementInputKey] = useState(0);
  const [form, setForm] = useState(createEmptyForm(today));
  const [filters, setFilters] = useState({
    query: '',
    type: 'all',
    category: 'all',
    month: currentMonth,
  });

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setApiError('');

    try {
      const payload = normalizeDashboard(await fetchDashboard());
      setTransactions(payload.transactions);
      setMonthlyBudget(payload.monthlyBudget);
      setBudgetDraft(String(payload.monthlyBudget));
      setLastImportSummary(payload.lastImportSummary);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to load data from the backend right now.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const sortedTransactions = [...transactions].sort(
    (left, right) => parseDateParts(right.date) - parseDateParts(left.date),
  );

  const totalIncome = sortedTransactions
    .filter((transaction) => transaction.type === 'income')
    .reduce((sum, transaction) => sum + transaction.amount, 0);

  const totalExpenses = sortedTransactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce((sum, transaction) => sum + transaction.amount, 0);

  const overallBalance = totalIncome - totalExpenses;
  const focusMonth = filters.month === 'all' ? currentMonth : filters.month;
  const focusMonthLabel = filters.month === 'all' ? 'This month' : formatMonthLabel(filters.month);
  const focusTransactions = sortedTransactions.filter((transaction) => transaction.date.startsWith(focusMonth));
  const focusIncome = focusTransactions
    .filter((transaction) => transaction.type === 'income')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const focusExpenses = focusTransactions
    .filter((transaction) => transaction.type === 'expense')
    .reduce((sum, transaction) => sum + transaction.amount, 0);
  const focusBalance = focusIncome - focusExpenses;
  const budgetUsed = monthlyBudget > 0 ? (focusExpenses / monthlyBudget) * 100 : 0;
  const remainingBudget = monthlyBudget - focusExpenses;
  const savingsRate = focusIncome > 0 ? Math.round((focusBalance / focusIncome) * 100) : 0;
  const expenseTransactions = focusTransactions.filter((transaction) => transaction.type === 'expense');
  const statementTransactions = sortedTransactions.filter((transaction) => transaction.source === 'statement');
  const biggestExpense = [...expenseTransactions].sort((left, right) => right.amount - left.amount)[0];
  const averageExpense = expenseTransactions.length ? focusExpenses / expenseTransactions.length : 0;

  const categoryBreakdown = allCategoryOptions
    .map((option) => {
      const total = expenseTransactions
        .filter((transaction) => transaction.category === option.value)
        .reduce((sum, transaction) => sum + transaction.amount, 0);
      return { ...option, total, share: focusExpenses > 0 ? Math.round((total / focusExpenses) * 100) : 0 };
    })
    .filter((option) => option.total > 0)
    .sort((left, right) => right.total - left.total);

  const topCategory = categoryBreakdown[0];
  const searchQuery = filters.query.trim().toLowerCase();
  const filteredTransactions = sortedTransactions.filter((transaction) => {
    const combinedText = [
      transaction.description,
      transaction.note,
      transaction.accountName,
      transaction.reference,
      transaction.statementFile,
      getCategoryLabel(transaction.category),
      transaction.type,
      transaction.source,
    ]
      .join(' ')
      .toLowerCase();

    const matchesQuery = searchQuery ? combinedText.includes(searchQuery) : true;
    const matchesType = filters.type === 'all' ? true : transaction.type === filters.type;
    const matchesCategory = filters.category === 'all' ? true : transaction.category === filters.category;
    const matchesMonth = filters.month === 'all' ? true : transaction.date.startsWith(filters.month);

    return matchesQuery && matchesType && matchesCategory && matchesMonth;
  });

  const filteredStatementTransactions = filteredTransactions.filter(
    (transaction) => transaction.source === 'statement',
  );

  const monthOptions = Array.from(
    new Set([currentMonth, ...sortedTransactions.map((transaction) => transaction.date.slice(0, 7))]),
  ).sort((left, right) => right.localeCompare(left));

  function handleFormChange(event) {
    const { name, value } = event.target;
    setFormError('');

    setForm((current) => {
      if (name === 'type') {
        return { ...current, type: value, category: getCategoryOptions(value)[0].value };
      }

      return { ...current, [name]: value };
    });
  }

  function handleFilterChange(event) {
    const { name, value } = event.target;
    setFilters((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const nextAmount = Number(form.amount);
    const nextDescription = form.description.trim();

    if (!nextDescription) {
      setFormError('Add a short description so the transaction is easy to spot later.');
      return;
    }

    if (!Number.isFinite(nextAmount) || nextAmount <= 0) {
      setFormError('Amount should be a number greater than zero.');
      return;
    }

    setIsSubmitting(true);
    setApiError('');

    try {
      const response = await createTransactionRequest({
        description: nextDescription,
        amount: nextAmount,
        type: form.type,
        category: form.category,
        date: form.date,
        note: form.note.trim(),
      });

      setTransactions((current) => [normalizeTransaction(response?.transaction, current.length), ...current]);
      setForm(createEmptyForm(today, form.type));
      setFormError('');
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to save the transaction right now.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleImportStatement() {
    if (!selectedStatementFile) {
      setStatementError('Choose a CSV bank statement file before importing.');
      return;
    }

    setIsImporting(true);
    setStatementError('');
    setStatementMessage('');
    setApiError('');

    try {
      const content = await selectedStatementFile.text();
      const response = await importStatementRequest({
        fileName: selectedStatementFile.name,
        bankName: statementBankName.trim(),
        content,
      });

      const importedTransactions = Array.isArray(response?.transactions)
        ? response.transactions.map(normalizeTransaction)
        : [];
      const summary = normalizeImportSummary(response?.summary);

      setTransactions((current) => [...importedTransactions, ...current]);
      setLastImportSummary(summary);
      setStatementMessage(
        `${summary?.importedCount ?? importedTransactions.length} transactions imported from ${selectedStatementFile.name}.`,
      );
      setSelectedStatementFile(null);
      setStatementBankName('');
      setStatementInputKey((current) => current + 1);
    } catch (error) {
      setStatementError(error instanceof Error ? error.message : 'Unable to import this statement right now.');
    } finally {
      setIsImporting(false);
    }
  }

  async function handleDelete(id) {
    setPendingDeleteId(id);
    setApiError('');

    try {
      await deleteTransactionRequest(id);
      setTransactions((current) => current.filter((transaction) => transaction.id !== id));
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to delete the transaction right now.');
    } finally {
      setPendingDeleteId('');
    }
  }

  async function handleBudgetSave() {
    const nextBudget = Number(budgetDraft);

    if (!Number.isFinite(nextBudget) || nextBudget < 0) {
      setApiError('Monthly budget must be zero or greater.');
      return;
    }

    setIsSavingBudget(true);
    setApiError('');

    try {
      const response = await updateBudgetRequest(nextBudget);
      const savedBudget = Number(response?.monthlyBudget) || 0;
      setMonthlyBudget(savedBudget);
      setBudgetDraft(String(savedBudget));
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to save the budget right now.');
    } finally {
      setIsSavingBudget(false);
    }
  }

  function resetFilters() {
    setFilters({ query: '', type: 'all', category: 'all', month: currentMonth });
  }

  return (
    <div className="app-shell">
      <div className="app-orb app-orb-left" aria-hidden="true" />
      <div className="app-orb app-orb-right" aria-hidden="true" />

      <main className="app">
        <section className="hero">
          <div className="hero-copy">
            <div className="brand-row">
              <img className="brand-logo" src="/expense-tracker-logo.svg" alt="Expense tRacker logo" />
              <div>
                <p className="eyebrow">Personal finance dashboard</p>
                <h1>Expense tRacker</h1>
              </div>
            </div>

            <p className="hero-text">
              Capture every rupee, import your bank statement CSV, and keep your dashboard, table,
              and spending insights synced from one place.
            </p>

            <div className="hero-tags">
              <span>Responsive layout</span>
              <span>Statement import</span>
              <span>Persistent storage</span>
            </div>
          </div>

          <article className="hero-card">
            <p className="hero-card-label">{focusMonthLabel}</p>
            <h2>{formatCurrency(focusBalance)}</h2>
            <p className="hero-card-copy">
              {remainingBudget >= 0
                ? `${formatCurrency(remainingBudget)} left from your monthly budget`
                : `${formatCurrency(Math.abs(remainingBudget))} over your monthly budget`}
            </p>

            <div className="progress-track" aria-hidden="true">
              <span className="progress-fill" style={{ width: `${Math.min(Math.max(budgetUsed, 0), 100)}%` }} />
            </div>

            <div className="hero-card-meta">
              <div>
                <span>Budget</span>
                <strong>{formatCurrency(monthlyBudget)}</strong>
              </div>
              <div>
                <span>Statement rows</span>
                <strong>{statementTransactions.length}</strong>
              </div>
              <div>
                <span>Savings rate</span>
                <strong>{savingsRate}%</strong>
              </div>
            </div>
          </article>
        </section>

        {(isLoading || apiError) && (
          <section className={`status-banner ${apiError ? 'error' : 'loading'}`}>
            <div>
              <strong>{apiError ? 'Backend status' : 'Loading dashboard'}</strong>
              <p>
                {apiError
                  ? apiError
                  : 'Fetching transactions, budget, and statement import history from the backend.'}
              </p>
            </div>
            <div className="status-actions">
              <button className="ghost-button" type="button" onClick={loadDashboard}>
                {isLoading ? 'Refreshing...' : 'Retry'}
              </button>
            </div>
          </section>
        )}

        <section className="stats-grid">
          <StatCard
            label="Net balance"
            value={formatCurrency(overallBalance)}
            helper={`${transactions.length} transactions synced`}
            pill={overallBalance >= 0 ? 'Healthy' : 'Watch'}
            tone={overallBalance >= 0 ? 'positive' : 'negative'}
          />
          <StatCard
            label="Income tracked"
            value={formatCurrency(totalIncome)}
            helper="Salary, freelance, bonus, and statement credits"
            pill="Inflow"
            tone="positive"
          />
          <StatCard
            label="Expenses tracked"
            value={formatCurrency(totalExpenses)}
            helper="Manual entries plus imported bank statement debits"
            pill="Outflow"
            tone="negative"
          />
          <StatCard
            label={focusMonthLabel}
            value={formatCurrency(focusExpenses)}
            helper={`${focusTransactions.length} entries in focus`}
            pill={`${Math.round(budgetUsed)}% used`}
            tone="neutral"
          />
        </section>

        <section className="statement-grid">
          <article className="panel panel-statement">
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">Bank statement</p>
                <h2>Upload CSV statement</h2>
              </div>
              <span className="pill">Import to dashboard</span>
            </div>

            <div className="statement-form-grid">
              <label className="field field-wide file-field">
                <span>Statement file</span>
                <input
                  key={statementInputKey}
                  type="file"
                  accept=".csv,text/csv,.txt"
                  onChange={(event) => {
                    setSelectedStatementFile(event.target.files?.[0] ?? null);
                    setStatementError('');
                    setStatementMessage('');
                  }}
                />
              </label>

              <label className="field">
                <span>Account label</span>
                <input
                  type="text"
                  placeholder="Ex. HDFC Salary Account"
                  value={statementBankName}
                  onChange={(event) => setStatementBankName(event.target.value)}
                />
              </label>

              <div className="statement-helper-card">
                <strong>Supported format</strong>
                <p>Upload a CSV export with date, description, and debit or credit columns.</p>
              </div>
            </div>

            <div className="statement-selected">
              {selectedStatementFile ? (
                <p className="statement-selected-copy">
                  Selected file: <strong>{selectedStatementFile.name}</strong>
                </p>
              ) : (
                <p className="form-helper">
                  Export your bank statement as CSV, then import it here to auto-fill expenses and
                  credits.
                </p>
              )}
            </div>

            <div className="form-footer">
              <div>
                {statementError ? (
                  <p className="form-message">{statementError}</p>
                ) : statementMessage ? (
                  <p className="success-message">{statementMessage}</p>
                ) : (
                  <p className="form-helper">
                    Imported rows will appear in the cards above and the transaction table below.
                  </p>
                )}
              </div>
              <button
                className="primary-button"
                type="button"
                onClick={handleImportStatement}
                disabled={isImporting || !selectedStatementFile}
              >
                {isImporting ? 'Importing...' : 'Import statement'}
              </button>
            </div>
          </article>

          <article className="panel panel-statement-summary">
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">Last import</p>
                <h2>Statement summary</h2>
              </div>
              <span className="pill">{lastImportSummary ? 'Ready' : 'Waiting'}</span>
            </div>

            {lastImportSummary ? (
              <>
                <div className="statement-summary-grid">
                  <article className="insight-card">
                    <span>Imported rows</span>
                    <strong>{lastImportSummary.importedCount}</strong>
                    <p>Transactions added from the latest statement import.</p>
                  </article>
                  <article className="insight-card">
                    <span>Skipped rows</span>
                    <strong>{lastImportSummary.skippedCount}</strong>
                    <p>Rows skipped because they were duplicates or did not parse cleanly.</p>
                  </article>
                  <article className="insight-card">
                    <span>Imported expenses</span>
                    <strong>{formatCurrency(lastImportSummary.expenseTotal)}</strong>
                    <p>{lastImportSummary.expenseCount} expense rows from the latest file.</p>
                  </article>
                  <article className="insight-card">
                    <span>Imported income</span>
                    <strong>{formatCurrency(lastImportSummary.incomeTotal)}</strong>
                    <p>{lastImportSummary.incomeCount} income rows from the latest file.</p>
                  </article>
                </div>

                <div className="statement-meta">
                  <p>
                    <strong>File:</strong> {lastImportSummary.fileName}
                  </p>
                  {lastImportSummary.bankName ? (
                    <p>
                      <strong>Account:</strong> {lastImportSummary.bankName}
                    </p>
                  ) : null}
                  {lastImportSummary.importedAt ? (
                    <p>
                      <strong>Imported:</strong> {formatDateTime(lastImportSummary.importedAt)}
                    </p>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="empty-state">
                No bank statement has been imported yet. Upload a CSV file to populate this summary.
              </div>
            )}
          </article>
        </section>

        <section className="panel panel-statement-details">
          <div className="panel-heading panel-heading-spread">
            <div>
              <p className="panel-kicker">Statement details</p>
              <h2>Imported bank transactions</h2>
            </div>
            <span className="pill">
              {filteredStatementTransactions.length} visible row
              {filteredStatementTransactions.length === 1 ? '' : 's'}
            </span>
          </div>

          {filteredStatementTransactions.length ? (
            <>
              <div className="table-wrapper">
                <table className="transaction-table statement-detail-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Transaction</th>
                      <th>Debit</th>
                      <th>Credit</th>
                      <th>Balance</th>
                      <th>Reference</th>
                      <th>Account</th>
                      <th>File</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStatementTransactions.map((transaction) => (
                      <tr key={`statement-${transaction.id}`}>
                        <td>{formatDisplayDate(transaction.date)}</td>
                        <td className="description-cell">
                          <strong>{transaction.description}</strong>
                          <p className="table-note">
                            {transaction.note || 'Imported from the uploaded statement.'}
                          </p>
                        </td>
                        <td>
                          <span className="amount amount-expense">
                            {formatCellCurrency(transaction.debitAmount)}
                          </span>
                        </td>
                        <td>
                          <span className="amount amount-income">
                            {formatCellCurrency(transaction.creditAmount)}
                          </span>
                        </td>
                        <td>{formatCellCurrency(transaction.balanceAfter)}</td>
                        <td>{transaction.reference || '--'}</td>
                        <td>{transaction.accountName || '--'}</td>
                        <td>{transaction.statementFile || '--'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="transaction-cards statement-cards">
                {filteredStatementTransactions.map((transaction) => (
                  <article className="transaction-card" key={`statement-card-${transaction.id}`}>
                    <div className="transaction-card-top">
                      <div>
                        <p className="transaction-card-date">{formatDisplayDate(transaction.date)}</p>
                        <h3>{transaction.description}</h3>
                      </div>
                      <span className="source-badge statement">statement</span>
                    </div>

                    <div className="statement-amount-grid">
                      <div>
                        <span className="mini-label">Debit</span>
                        <strong className="amount amount-expense">
                          {formatCellCurrency(transaction.debitAmount)}
                        </strong>
                      </div>
                      <div>
                        <span className="mini-label">Credit</span>
                        <strong className="amount amount-income">
                          {formatCellCurrency(transaction.creditAmount)}
                        </strong>
                      </div>
                      <div>
                        <span className="mini-label">Balance</span>
                        <strong>{formatCellCurrency(transaction.balanceAfter)}</strong>
                      </div>
                    </div>

                    <div className="detail-stack">
                      <span>Reference: {transaction.reference || '--'}</span>
                      <span>Account: {transaction.accountName || '--'}</span>
                      <span>File: {transaction.statementFile || '--'}</span>
                    </div>
                  </article>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state">
              No imported statement rows match the current filters yet.
            </div>
          )}
        </section>

        <section className="content-grid">
          <article className="panel panel-form">
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">Quick add</p>
                <h2>Log a new transaction</h2>
              </div>
              <span className="pill">{form.type === 'expense' ? 'Expense flow' : 'Income flow'}</span>
            </div>

            <form className="transaction-form" onSubmit={handleSubmit}>
              <label className="field field-wide">
                <span>Description</span>
                <input
                  type="text"
                  name="description"
                  placeholder="Ex. Team lunch or salary credit"
                  value={form.description}
                  onChange={handleFormChange}
                />
              </label>
              <label className="field">
                <span>Amount</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  name="amount"
                  placeholder="0"
                  value={form.amount}
                  onChange={handleFormChange}
                />
              </label>
              <label className="field">
                <span>Date</span>
                <input type="date" name="date" value={form.date} onChange={handleFormChange} />
              </label>
              <label className="field">
                <span>Type</span>
                <select name="type" value={form.type} onChange={handleFormChange}>
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
              </label>
              <label className="field">
                <span>Category</span>
                <select name="category" value={form.category} onChange={handleFormChange}>
                  {getCategoryOptions(form.type).map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field-wide">
                <span>Note</span>
                <textarea
                  name="note"
                  rows="3"
                  placeholder="Add any quick context you want to remember later."
                  value={form.note}
                  onChange={handleFormChange}
                />
              </label>

              <div className="form-footer">
                <div>
                  {formError ? (
                    <p className="form-message">{formError}</p>
                  ) : (
                    <p className="form-helper">Manual transactions are saved through the backend API.</p>
                  )}
                </div>
                <button className="primary-button" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Saving...' : 'Add transaction'}
                </button>
              </div>
            </form>
          </article>

          <article className="panel panel-insights">
            <div className="panel-heading">
              <div>
                <p className="panel-kicker">Overview</p>
                <h2>Budget and spending insights</h2>
              </div>
              <span className="pill">{focusMonthLabel}</span>
            </div>

            <div className="budget-actions">
              <label className="field budget-control">
                <span>Monthly budget</span>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={budgetDraft}
                  onChange={(event) => setBudgetDraft(event.target.value)}
                />
              </label>
              <button
                className="primary-button"
                type="button"
                onClick={handleBudgetSave}
                disabled={isSavingBudget || budgetDraft === String(monthlyBudget)}
              >
                {isSavingBudget ? 'Saving...' : 'Save budget'}
              </button>
            </div>

            <p className="form-helper budget-helper">Budget changes are persisted in the backend store.</p>

            <div className="insight-grid">
              <article className="insight-card">
                <span>Top category</span>
                <strong>{topCategory ? topCategory.label : 'No expenses yet'}</strong>
                <p>
                  {topCategory
                    ? `${formatCurrency(topCategory.total)} or ${topCategory.share}% of spend`
                    : 'Add an expense to unlock the category breakdown.'}
                </p>
              </article>
              <article className="insight-card">
                <span>Largest expense</span>
                <strong>{biggestExpense ? biggestExpense.description : 'Nothing logged'}</strong>
                <p>
                  {biggestExpense
                    ? `${formatCurrency(biggestExpense.amount)} in ${getCategoryLabel(biggestExpense.category)}`
                    : 'Your next major payment will appear here.'}
                </p>
              </article>
              <article className="insight-card">
                <span>Budget status</span>
                <strong>{remainingBudget >= 0 ? 'On track' : 'Needs attention'}</strong>
                <p>
                  {remainingBudget >= 0
                    ? `${formatCurrency(remainingBudget)} still available this month`
                    : `${formatCurrency(Math.abs(remainingBudget))} above the set budget`}
                </p>
              </article>
              <article className="insight-card">
                <span>Average expense</span>
                <strong>{formatCurrency(averageExpense)}</strong>
                <p>Average spent per expense transaction in the selected month.</p>
              </article>
            </div>

            <div className="category-breakdown">
              <p className="section-title">Spending by category</p>
              {categoryBreakdown.length ? (
                categoryBreakdown.map((option) => (
                  <div className="category-row" key={option.value}>
                    <div className="category-copy">
                      <span>{option.label}</span>
                      <strong>{formatCurrency(option.total)}</strong>
                    </div>
                    <div className="progress-track progress-track-muted" aria-hidden="true">
                      <span className="progress-fill progress-fill-soft" style={{ width: `${option.share}%` }} />
                    </div>
                  </div>
                ))
              ) : (
                <p className="empty-copy">No expenses recorded for this month yet.</p>
              )}
            </div>
          </article>
        </section>

        <section className="panel panel-ledger">
          <div className="panel-heading panel-heading-spread">
            <div>
              <p className="panel-kicker">Ledger</p>
              <h2>Transactions</h2>
            </div>
            <button className="ghost-button" type="button" onClick={resetFilters}>
              Reset filters
            </button>
          </div>

          <div className="filters-grid">
            <label className="field">
              <span>Search</span>
              <input
                type="search"
                name="query"
                placeholder="Search description, note, account, file, or reference"
                value={filters.query}
                onChange={handleFilterChange}
              />
            </label>
            <label className="field">
              <span>Type</span>
              <select name="type" value={filters.type} onChange={handleFilterChange}>
                <option value="all">All types</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </select>
            </label>
            <label className="field">
              <span>Category</span>
              <select name="category" value={filters.category} onChange={handleFilterChange}>
                <option value="all">All categories</option>
                {allCategoryOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Month</span>
              <select name="month" value={filters.month} onChange={handleFilterChange}>
                <option value="all">All months</option>
                {monthOptions.map((option) => (
                  <option key={option} value={option}>
                    {formatMonthLabel(option)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {filteredTransactions.length ? (
            <>
              <div className="table-wrapper">
                <table className="transaction-table transaction-table-wide">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Category</th>
                      <th>Type</th>
                      <th>Source</th>
                      <th>Details</th>
                      <th>Amount</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.map((transaction) => {
                      const transactionDetails = getTransactionDetails(transaction);

                      return (
                        <tr key={transaction.id}>
                          <td>{formatDisplayDate(transaction.date)}</td>
                          <td className="description-cell">
                            <strong>{transaction.description}</strong>
                            <p className="table-note">
                              {transaction.note || 'No note added for this entry.'}
                            </p>
                          </td>
                          <td>
                            <span className="category-chip">{getCategoryLabel(transaction.category)}</span>
                          </td>
                          <td>
                            <span className={`type-badge ${transaction.type}`}>{transaction.type}</span>
                          </td>
                          <td>
                            <span className={`source-badge ${transaction.source}`}>{transaction.source}</span>
                          </td>
                          <td>
                            {transactionDetails.length ? (
                              <div className="detail-stack">
                                {transactionDetails.map((detail) => (
                                  <span key={detail}>{detail}</span>
                                ))}
                              </div>
                            ) : (
                              <span className="detail-fallback">Manual dashboard entry</span>
                            )}
                          </td>
                          <td>
                            <span
                              className={`amount ${
                                transaction.type === 'income' ? 'amount-income' : 'amount-expense'
                              }`}
                            >
                              {transaction.type === 'income' ? '+' : '-'}
                              {formatCurrency(transaction.amount)}
                            </span>
                          </td>
                          <td className="table-actions">
                            <button
                              className="icon-button"
                              type="button"
                              onClick={() => handleDelete(transaction.id)}
                              aria-label={`Delete ${transaction.description}`}
                              disabled={pendingDeleteId === transaction.id}
                            >
                              {pendingDeleteId === transaction.id ? 'Deleting...' : 'Delete'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="transaction-cards">
                {filteredTransactions.map((transaction) => {
                  const transactionDetails = getTransactionDetails(transaction);

                  return (
                    <article className="transaction-card" key={transaction.id}>
                      <div className="transaction-card-top">
                        <div>
                          <p className="transaction-card-date">{formatDisplayDate(transaction.date)}</p>
                          <h3>{transaction.description}</h3>
                        </div>
                        <span className={`type-badge ${transaction.type}`}>{transaction.type}</span>
                      </div>

                      <p className="transaction-note">{transaction.note || 'No note added for this entry.'}</p>

                      <div className="transaction-card-meta">
                        <span className="category-chip">{getCategoryLabel(transaction.category)}</span>
                        <span className={`source-badge ${transaction.source}`}>{transaction.source}</span>
                        <strong
                          className={`amount ${
                            transaction.type === 'income' ? 'amount-income' : 'amount-expense'
                          }`}
                        >
                          {transaction.type === 'income' ? '+' : '-'}
                          {formatCurrency(transaction.amount)}
                        </strong>
                      </div>

                      {transactionDetails.length ? (
                        <div className="detail-stack">
                          {transactionDetails.map((detail) => (
                            <span key={detail}>{detail}</span>
                          ))}
                        </div>
                      ) : null}

                      <button
                        className="icon-button"
                        type="button"
                        onClick={() => handleDelete(transaction.id)}
                        disabled={pendingDeleteId === transaction.id}
                      >
                        {pendingDeleteId === transaction.id ? 'Deleting...' : 'Delete transaction'}
                      </button>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="empty-state">
              {isLoading
                ? 'Loading transactions from the backend.'
                : 'No transactions match the current filters. Try another month or reset the search.'}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
