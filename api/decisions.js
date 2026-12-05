// Vercel serverless: GET /api/decisions
import { readDecisions } from '../lib/decisions.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  return res.json(await readDecisions());
}
