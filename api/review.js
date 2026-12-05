// Vercel serverless: POST /api/review
import { reviewProposal, getOpenAIClient, OPENAI_MODEL_1, OPENAI_MODEL_2 } from '../lib/review.js';
import { sha256Hex } from '../lib/decisions.js';
import { recordReviewOutcome } from '../lib/concordium.js';

let nextProposalId = 1;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const title = String(body.title || '').trim();
  const text = String(body.text || '').trim();
  if (!title) return res.status(400).json({ error: 'title is required' });
  if (!text) return res.status(400).json({ error: 'text is required' });
  if (title.length > 200) return res.status(400).json({ error: 'title must be 200 characters or fewer' });
  if (text.length > 5000) return res.status(400).json({ error: 'text must be 5000 characters or fewer' });
  if (!getOpenAIClient()) return res.status(503).json({ error: 'OPENAI_API_KEY is not configured.' });
  const proposalId = nextProposalId;
  nextProposalId += 1;
  try {
    const verdict = await reviewProposal(title, text);
    const titleHash = sha256Hex(title);
    const recorded = await recordReviewOutcome({
      proposalId,
      title,
      titleHash,
      status: verdict.overall,
      agent1: { model: OPENAI_MODEL_1, decision: verdict.openai, reasoning: verdict.openaiReasoning },
      agent2: { model: OPENAI_MODEL_2, decision: verdict.openai2, reasoning: verdict.openai2Reasoning },
    });
    return res.json({ proposalId, title, titleHash, ...verdict, decisionId: recorded.id ?? null, decisionHash: recorded.hash ?? null });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
