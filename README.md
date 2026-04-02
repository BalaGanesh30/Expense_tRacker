# Expense tRacker

A responsive full-stack expense tracker with:

- a green custom logo and refreshed app branding
- a Node backend with JSON file persistence
- CSV bank statement upload and import summaries
- monthly budget insights and summary cards
- a quick-add transaction form with API validation
- search, type, category, and month filters
- a desktop table view plus mobile-friendly transaction cards

## Run The App

Frontend only:

```bash
npm run dev
```

Backend only:

```bash
npm run server
```

Frontend + backend together:

```bash
npm run dev:full
```

## Production

```bash
npm run build
npm run start
```

The backend API runs on `http://localhost:4000` and persists data in `server/data/store.json`.

## Bank Statement Import

Upload a CSV bank statement from the app to import transactions with:

- date
- description or narration
- debit or credit amounts
- optional balance and reference details

## Validation

```bash
npm run lint
npm run build
```
