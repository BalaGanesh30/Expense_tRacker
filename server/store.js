import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseStatementImport } from './statement-import.js';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const dataFile = path.join(serverDir, 'data', 'store.json');

const defaultTransactions = [
  {
    id: 'txn-1',
    description: 'Salary deposit',
    amount: 92000,
    type: 'income',
    category: 'salary',
    date: '2026-04-01',
    note: 'Main salary credited on the 1st.',
  },
  {
    id: 'txn-2',
    description: 'Apartment rent',
    amount: 22000,
    type: 'expense',
    category: 'housing',
    date: '2026-04-02',
    note: 'Monthly rent transfer.',
  },
  {
    id: 'txn-3',
    description: 'Groceries',
    amount: 4850,
    type: 'expense',
    category: 'food',
    date: '2026-04-03',
    note: 'Weekly grocery restock.',
  },
  {
    id: 'txn-4',
    description: 'Freelance payout',
    amount: 18000,
    type: 'income',
    category: 'freelance',
    date: '2026-04-04',
    note: 'Landing page design milestone.',
  },
  {
    id: 'txn-5',
    description: 'Electricity bill',
    amount: 2750,
    type: 'expense',
    category: 'utilities',
    date: '2026-04-05',
    note: 'Online payment via bank app.',
  },
  {
    id: 'txn-6',
    description: 'Metro recharge',
    amount: 1200,
    type: 'expense',
    category: 'transport',
    date: '2026-04-06',
    note: 'Two-week commute pass.',
  },
  {
    id: 'txn-7',
    description: 'Weekend dinner',
    amount: 1650,
    type: 'expense',
    category: 'food',
    date: '2026-04-08',
    note: 'Dinner with friends.',
  },
  {
    id: 'txn-8',
    description: 'Medical check-up',
    amount: 2400,
    type: 'expense',
    category: 'health',
    date: '2026-03-26',
    note: 'Annual preventive visit.',
  },
  {
    id: 'txn-9',
    description: 'Tax refund',
    amount: 6800,
    type: 'income',
    category: 'refund',
    date: '2026-03-20',
    note: 'Advance tax adjustment.',
  },
];

const defaultState = {
  monthlyBudget: 65000,
  transactions: defaultTransactions,
  lastImportSummary: null,
};

let writeQueue = Promise.resolve();

function createStoreError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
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
        : type === 'income'
          ? 'salary'
          : 'other',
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

function normalizeState(input) {
  const transactions = Array.isArray(input?.transactions)
    ? input.transactions.map(normalizeTransaction).filter((item) => item.amount > 0)
    : defaultTransactions;

  return {
    monthlyBudget:
      Number.isFinite(Number(input?.monthlyBudget)) && Number(input.monthlyBudget) >= 0
        ? Number(input.monthlyBudget)
        : defaultState.monthlyBudget,
    transactions: transactions.length ? transactions : defaultTransactions,
    lastImportSummary:
      input?.lastImportSummary && typeof input.lastImportSummary === 'object'
        ? {
            fileName:
              typeof input.lastImportSummary.fileName === 'string'
                ? input.lastImportSummary.fileName
                : '',
            bankName:
              typeof input.lastImportSummary.bankName === 'string'
                ? input.lastImportSummary.bankName
                : '',
            importedAt:
              typeof input.lastImportSummary.importedAt === 'string'
                ? input.lastImportSummary.importedAt
                : '',
            importedCount: Number(input.lastImportSummary.importedCount) || 0,
            skippedCount: Number(input.lastImportSummary.skippedCount) || 0,
            expenseCount: Number(input.lastImportSummary.expenseCount) || 0,
            incomeCount: Number(input.lastImportSummary.incomeCount) || 0,
            expenseTotal: Number(input.lastImportSummary.expenseTotal) || 0,
            incomeTotal: Number(input.lastImportSummary.incomeTotal) || 0,
          }
        : null,
  };
}

function getTodayValue() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createTransactionId(transactions) {
  const maxIndex = transactions.reduce((max, item) => {
    const match = /^txn-(\d+)$/.exec(String(item.id));
    return match ? Math.max(max, Number(match[1])) : max;
  }, defaultTransactions.length);

  return `txn-${maxIndex + 1}`;
}

async function ensureStoreFile() {
  try {
    await fs.access(dataFile);
  } catch {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    await fs.writeFile(dataFile, JSON.stringify(defaultState, null, 2));
  }
}

async function readStore() {
  await ensureStoreFile();

  try {
    const raw = await fs.readFile(dataFile, 'utf8');
    return normalizeState(JSON.parse(raw));
  } catch {
    await fs.writeFile(dataFile, JSON.stringify(defaultState, null, 2));
    return defaultState;
  }
}

async function writeStore(nextState) {
  const normalizedState = normalizeState(nextState);

  writeQueue = writeQueue.then(async () => {
    await fs.mkdir(path.dirname(dataFile), { recursive: true });
    await fs.writeFile(dataFile, JSON.stringify(normalizedState, null, 2));
    return normalizedState;
  });

  return writeQueue;
}

export async function getDashboardData() {
  return readStore();
}

export async function createTransaction(input) {
  const store = await readStore();
  const transaction = normalizeTransaction(input, store.transactions.length);

  if (!transaction.description) {
    throw createStoreError(400, 'Description is required.');
  }

  if (!Number.isFinite(transaction.amount) || transaction.amount <= 0) {
    throw createStoreError(400, 'Amount should be greater than zero.');
  }

  const nextTransaction = {
    ...transaction,
    id: createTransactionId(store.transactions),
  };

  await writeStore({
    ...store,
    transactions: [nextTransaction, ...store.transactions],
  });

  return nextTransaction;
}

export async function deleteTransaction(id) {
  const store = await readStore();
  const nextTransactions = store.transactions.filter((item) => item.id !== id);

  if (nextTransactions.length === store.transactions.length) {
    throw createStoreError(404, 'Transaction not found.');
  }

  await writeStore({
    ...store,
    transactions: nextTransactions,
  });
}

export async function updateBudget(monthlyBudget) {
  const nextBudget = Number(monthlyBudget);

  if (!Number.isFinite(nextBudget) || nextBudget < 0) {
    throw createStoreError(400, 'Monthly budget must be zero or greater.');
  }

  const store = await readStore();
  const nextState = await writeStore({
    ...store,
    monthlyBudget: nextBudget,
  });

  return nextState.monthlyBudget;
}

export async function importStatement({ fileName, bankName, content }) {
  const store = await readStore();
  const parsed = parseStatementImport({
    fileName,
    bankName,
    content,
    existingTransactions: store.transactions,
  });

  const workingTransactions = [...store.transactions];
  const nextTransactions = parsed.transactions.map((transaction) => {
    const nextTransaction = {
      ...transaction,
      id: createTransactionId(workingTransactions),
    };

    workingTransactions.push(nextTransaction);
    return nextTransaction;
  });

  const nextState = await writeStore({
    ...store,
    transactions: [...nextTransactions, ...store.transactions],
    lastImportSummary: parsed.summary,
  });

  return {
    transactions: nextTransactions,
    summary: nextState.lastImportSummary,
  };
}
