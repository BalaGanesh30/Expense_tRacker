import { createServer } from './app.js';

const port = Number(process.env.PORT) || 4000;
const server = createServer();

server.listen(port, () => {
  console.log(`Expense tRacker backend running on http://localhost:${port}`);
});
