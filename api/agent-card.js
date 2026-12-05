// Vercel serverless: GET /api/agent-card
import { getAgentCard } from '../lib/concordium.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  return res.json(getAgentCard());
}
