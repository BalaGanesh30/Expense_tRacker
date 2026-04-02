function normalizeHeader(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function detectDelimiter(content) {
  const sample = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5)
    .join('\n');

  const delimiters = [',', ';', '\t', '|'];
  const scored = delimiters.map((delimiter) => ({
    delimiter,
    score: sample.split(delimiter).length - 1,
  }));

  scored.sort((left, right) => right.score - left.score);
  return scored[0]?.score > 0 ? scored[0].delimiter : ',';
}

function parseDelimitedRows(content, delimiter) {
  const rows = [];
  let row = [];
  let value = '';
  let inQuotes = false;

  for (let index = 0; index < content.length; index += 1) {
    const current = content[index];
    const next = content[index + 1];

    if (current === '"') {
      if (inQuotes && next === '"') {
        value += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (!inQuotes && current === delimiter) {
      row.push(value.trim());
      value = '';
      continue;
    }

    if (!inQuotes && (current === '\n' || current === '\r')) {
      if (current === '\r' && next === '\n') {
        index += 1;
      }

      row.push(value.trim());
      if (row.some((cell) => cell !== '')) {
        rows.push(row);
      }
      row = [];
      value = '';
      continue;
    }

    value += current;
  }

  row.push(value.trim());
  if (row.some((cell) => cell !== '')) {
    rows.push(row);
  }

  return rows;
}

function getMatchingKey(keys, candidates) {
  return keys.find((key) => candidates.includes(key)) ?? null;
}

function parseNumber(value) {
  if (value == null) {
    return null;
  }

  const raw = String(value).trim();
  if (!raw) {
    return null;
  }

  const isNegative = raw.includes('(') || raw.endsWith('-');
  const normalized = raw
    .replace(/[\u20B9$,]/g, '')
    .replace(/[()]/g, '')
    .replace(/\s+/g, '')
    .replace(/-$/, '');

  const numericMatch = normalized.match(/-?\d+(\.\d+)?/);

  if (!numericMatch) {
    return null;
  }

  const parsed = Number(numericMatch[0]);

  if (!Number.isFinite(parsed)) {
    return null;
  }

  return isNegative ? -Math.abs(parsed) : parsed;
}

function toIsoDate(year, month, day) {
  const safeYear = String(year).padStart(4, '0');
  const safeMonth = String(month).padStart(2, '0');
  const safeDay = String(day).padStart(2, '0');
  return `${safeYear}-${safeMonth}-${safeDay}`;
}

function parseStatementDate(value) {
  const raw = String(value ?? '').trim();

  if (!raw) {
    return null;
  }

  const isoMatch = raw.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (isoMatch) {
    return toIsoDate(isoMatch[1], isoMatch[2], isoMatch[3]);
  }

  const commonMatch = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (commonMatch) {
    let first = Number(commonMatch[1]);
    let second = Number(commonMatch[2]);
    const year = commonMatch[3].length === 2 ? Number(`20${commonMatch[3]}`) : Number(commonMatch[3]);

    let day = first;
    let month = second;

    if (first <= 12 && second > 12) {
      day = second;
      month = first;
    }

    return toIsoDate(year, month, day);
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  return toIsoDate(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
}

function inferCategory(type, description) {
  const text = String(description ?? '').toLowerCase();

  if (type === 'income') {
    if (/(salary|payroll|stipend)/.test(text)) return 'salary';
    if (/(refund|reversal|cashback)/.test(text)) return 'refund';
    if (/(bonus|incentive|reward)/.test(text)) return 'bonus';
    if (/(freelance|client|invoice|consulting|project)/.test(text)) return 'freelance';
    return 'other';
  }

  if (/(rent|lease|apartment|housing|maintenance)/.test(text)) return 'housing';
  if (/(swiggy|zomato|restaurant|cafe|food|grocery|grocer|supermarket|dining)/.test(text)) return 'food';
  if (/(uber|ola|metro|fuel|petrol|diesel|transport|taxi|bus|train)/.test(text)) return 'transport';
  if (/(electric|water|internet|wifi|broadband|utility|gas bill|billpay)/.test(text)) return 'utilities';
  if (/(amazon|flipkart|shopping|store|mart|mall)/.test(text)) return 'shopping';
  if (/(netflix|spotify|movie|entertainment|prime|bookmyshow)/.test(text)) return 'entertainment';
  if (/(hospital|pharmacy|medical|clinic|doctor|health)/.test(text)) return 'health';
  if (/(hotel|flight|travel|trip|airlines|holiday)/.test(text)) return 'travel';
  return 'other';
}

function inferTypeFromText(description, fallback = 'expense') {
  const text = String(description ?? '').toLowerCase();

  if (/(salary|refund|interest|credited|deposit|cashback|bonus|payout|received)/.test(text)) {
    return 'income';
  }

  if (/(debit|purchase|spent|withdrawal|paid|upi|pos|atm|bill)/.test(text)) {
    return 'expense';
  }

  return fallback;
}

function createSignature(item) {
  return [item.date, item.type, item.amount, item.description.toLowerCase()].join('|');
}

function extractColumnValue(row, key) {
  return key ? row[key] ?? '' : '';
}

function createImportSummary({ fileName, bankName, importedTransactions, skippedCount }) {
  const expenseTransactions = importedTransactions.filter((transaction) => transaction.type === 'expense');
  const incomeTransactions = importedTransactions.filter((transaction) => transaction.type === 'income');

  return {
    fileName,
    bankName,
    importedAt: new Date().toISOString(),
    importedCount: importedTransactions.length,
    skippedCount,
    expenseCount: expenseTransactions.length,
    incomeCount: incomeTransactions.length,
    expenseTotal: expenseTransactions.reduce((sum, transaction) => sum + transaction.amount, 0),
    incomeTotal: incomeTransactions.reduce((sum, transaction) => sum + transaction.amount, 0),
  };
}

export function parseStatementImport({ fileName, bankName, content, existingTransactions }) {
  const trimmedContent = String(content ?? '').trim();

  if (!trimmedContent) {
    throw new Error('Statement file is empty.');
  }

  const delimiter = detectDelimiter(trimmedContent);
  const rows = parseDelimitedRows(trimmedContent, delimiter);

  if (rows.length < 2) {
    throw new Error('Statement file needs a header row and at least one transaction row.');
  }

  const normalizedHeaders = rows[0].map(normalizeHeader);
  const rowObjects = rows.slice(1).map((values) => {
    const row = {};
    normalizedHeaders.forEach((header, index) => {
      if (header) {
        row[header] = values[index] ?? '';
      }
    });
    return row;
  });

  const keys = normalizedHeaders.filter(Boolean);
  const dateKey = getMatchingKey(keys, ['date', 'txndate', 'transactiondate', 'valuedate', 'posteddate']);
  const descriptionKey = getMatchingKey(keys, [
    'description',
    'narration',
    'details',
    'particulars',
    'merchant',
    'remarks',
    'transactionremarks',
    'transactiondetails',
  ]);
  const debitKey = getMatchingKey(keys, ['debit', 'debitamount', 'withdrawal', 'amountout', 'dr']);
  const creditKey = getMatchingKey(keys, ['credit', 'creditamount', 'deposit', 'amountin', 'cr']);
  const amountKey = getMatchingKey(keys, ['amount', 'transactionamount']);
  const typeKey = getMatchingKey(keys, ['type', 'transactiontype', 'drcr']);
  const balanceKey = getMatchingKey(keys, ['balance', 'runningbalance', 'availablebalance']);
  const referenceKey = getMatchingKey(keys, [
    'reference',
    'refno',
    'transactionid',
    'utr',
    'rrn',
    'chequeno',
    'referenceno',
  ]);

  if (!dateKey || !descriptionKey || (!debitKey && !creditKey && !amountKey)) {
    throw new Error(
      'Could not understand this statement. Please upload a CSV with date, description, and debit/credit or amount columns.',
    );
  }

  const existingSignatures = new Set(existingTransactions.map(createSignature));
  const importedTransactions = [];
  let skippedCount = 0;

  rowObjects.forEach((row) => {
    const date = parseStatementDate(extractColumnValue(row, dateKey));
    const description = extractColumnValue(row, descriptionKey).trim();
    const debit = parseNumber(extractColumnValue(row, debitKey));
    const credit = parseNumber(extractColumnValue(row, creditKey));
    const rawAmount = parseNumber(extractColumnValue(row, amountKey));
    const typeHint = extractColumnValue(row, typeKey).toLowerCase();
    const reference = extractColumnValue(row, referenceKey).trim();
    const balanceAfter = parseNumber(extractColumnValue(row, balanceKey));

    if (!date || !description) {
      skippedCount += 1;
      return;
    }

    let type = null;
    let amount = null;
    let debitAmount = null;
    let creditAmount = null;

    if (Number.isFinite(debit) && Math.abs(debit) > 0) {
      type = 'expense';
      amount = Math.abs(debit);
      debitAmount = Math.abs(debit);
    } else if (Number.isFinite(credit) && Math.abs(credit) > 0) {
      type = 'income';
      amount = Math.abs(credit);
      creditAmount = Math.abs(credit);
    } else if (Number.isFinite(rawAmount) && rawAmount !== 0) {
      if (/(credit|cr|deposit|inward)/.test(typeHint)) {
        type = 'income';
        amount = Math.abs(rawAmount);
        creditAmount = Math.abs(rawAmount);
      } else if (/(debit|dr|withdraw|outward)/.test(typeHint)) {
        type = 'expense';
        amount = Math.abs(rawAmount);
        debitAmount = Math.abs(rawAmount);
      } else if (rawAmount < 0) {
        type = 'expense';
        amount = Math.abs(rawAmount);
        debitAmount = Math.abs(rawAmount);
      } else {
        type = inferTypeFromText(description, 'expense');
        amount = Math.abs(rawAmount);
        if (type === 'income') {
          creditAmount = Math.abs(rawAmount);
        } else {
          debitAmount = Math.abs(rawAmount);
        }
      }
    }

    if (!type || !Number.isFinite(amount) || amount <= 0) {
      skippedCount += 1;
      return;
    }

    const transaction = {
      id: '',
      description,
      amount,
      debitAmount,
      creditAmount,
      type,
      category: inferCategory(type, description),
      date,
      note: 'Imported from bank statement.',
      source: 'statement',
      accountName: bankName || '',
      statementFile: fileName,
      reference,
      balanceAfter: Number.isFinite(balanceAfter) ? balanceAfter : null,
    };

    const signature = createSignature(transaction);
    if (existingSignatures.has(signature)) {
      skippedCount += 1;
      return;
    }

    existingSignatures.add(signature);
    importedTransactions.push(transaction);
  });

  if (!importedTransactions.length) {
    throw new Error('No valid statement rows were found to import.');
  }

  return {
    transactions: importedTransactions,
    summary: createImportSummary({
      fileName,
      bankName,
      importedTransactions,
      skippedCount,
    }),
  };
}
