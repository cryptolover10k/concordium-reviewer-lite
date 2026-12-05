// Vercel serverless: POST /api/concordium/verify-identity
import { verifyIdentity } from '../lib/concordium.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  return res.json(await verifyIdentity(body));
}
