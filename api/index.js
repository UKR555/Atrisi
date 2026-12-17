import { createRequestHandler } from '../src/appHandler.js';

const appHandler = createRequestHandler();

export default async function handler(req, res) {
  try {
    await appHandler(req, res);
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: err?.message || 'Internal Server Error' }));
  }
}
