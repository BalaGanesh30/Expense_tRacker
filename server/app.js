import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTransaction,
  deleteTransaction,
  getDashboardData,
  importStatement,
  updateBudget,
} from './store.js';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(serverDir, '..');
const distDir = path.join(rootDir, 'dist');

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function getContentType(filePath) {
  return contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

function createHttpError(statusCode, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(payload));
}

async function parseRequestBody(request) {
  const chunks = [];

  for await (const chunk of request) {
    chunks.push(chunk);
  }

  if (!chunks.length) {
    return {};
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw createHttpError(400, 'Request body must be valid JSON.');
  }
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function serveStaticAsset(response, pathname) {
  const requestedPath = pathname === '/' ? '/index.html' : pathname;
  const assetPath = path.resolve(distDir, `.${requestedPath}`);

  if (!assetPath.startsWith(distDir)) {
    throw createHttpError(403, 'Access denied.');
  }

  let filePath = assetPath;
  const exists = await pathExists(filePath);

  if (!exists) {
    filePath = path.join(distDir, 'index.html');
  }

  const fileContents = await fs.readFile(filePath);
  response.writeHead(200, {
    'Content-Type': getContentType(filePath),
  });
  response.end(fileContents);
}

async function handleApiRequest(request, response, pathname) {
  if (request.method === 'GET' && pathname === '/api/health') {
    sendJson(response, 200, {
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (request.method === 'GET' && pathname === '/api/bootstrap') {
    const dashboard = await getDashboardData();
    sendJson(response, 200, dashboard);
    return;
  }

  if (request.method === 'POST' && pathname === '/api/transactions') {
    const body = await parseRequestBody(request);
    const transaction = await createTransaction(body);
    sendJson(response, 201, { transaction });
    return;
  }

  if (request.method === 'POST' && pathname === '/api/statements/import') {
    const body = await parseRequestBody(request);
    const result = await importStatement(body);
    sendJson(response, 201, result);
    return;
  }

  if (request.method === 'DELETE' && pathname.startsWith('/api/transactions/')) {
    const id = decodeURIComponent(pathname.replace('/api/transactions/', ''));

    if (!id) {
      throw createHttpError(400, 'Transaction id is required.');
    }

    await deleteTransaction(id);
    response.writeHead(204);
    response.end();
    return;
  }

  if (request.method === 'PUT' && pathname === '/api/budget') {
    const body = await parseRequestBody(request);
    const monthlyBudget = await updateBudget(body.monthlyBudget);
    sendJson(response, 200, { monthlyBudget });
    return;
  }

  throw createHttpError(404, 'API route not found.');
}

export function createRequestHandler() {
  return async function requestHandler(request, response) {
    response.setHeader('Access-Control-Allow-Origin', '*');
    response.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    response.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (request.method === 'OPTIONS') {
      response.writeHead(204);
      response.end();
      return;
    }

    const url = new URL(request.url ?? '/', 'http://localhost');
    const { pathname } = url;

    try {
      if (pathname.startsWith('/api/')) {
        await handleApiRequest(request, response, pathname);
        return;
      }

      if (await pathExists(distDir)) {
        await serveStaticAsset(response, pathname);
        return;
      }

      sendJson(response, 200, {
        message: 'Backend is running. Start Vite with npm run dev or use npm run dev:full.',
      });
    } catch (error) {
      const statusCode = error?.statusCode ?? 500;
      const message =
        error instanceof Error ? error.message : 'Something went wrong on the server.';

      sendJson(response, statusCode, { message });
    }
  };
}

export function createServer() {
  return http.createServer(createRequestHandler());
}
