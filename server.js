// Accountable Reviewer Lite — local server.
// Serves the single-page frontend from public/ and the review / Concordium APIs.
// No Render, no Circle, no Arc, no database. The app starts even without
// OPENAI_API_KEY; /api/review then returns a clear 503 instead of crashing.
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { reviewProposal, getOpenAIClient, OPENAI_MODEL_1, OPENAI_MODEL_2 } from './lib/review.js';
import { sha256Hex, readDecisions } from './lib/decisions.js';
import {
  getConcordiumConfig,
  getAgentCard,
  getBadgeStatus,
  verifyIdentity,
  recordReviewOutcome,
} from './lib/concordium.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error('Not allowed by CORS'));
    },
    methods: ['GET', 'POST'],
  }),
);
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, 'public')));

let nextProposalId = 1;

function validateReviewBody(body) {
  const title = String(body?.title || '').trim();
  const text = String(body?.text || '').trim();
  if (!title) return { error: 'title is required' };
  if (!text) return { error: 'text is required' };
  if (title.length > 200) return { error: 'title must be 200 characters or fewer' };
  if (text.length > 5000) return { error: 'text must be 5000 characters or fewer' };
  return { title, text };
}

app.get('/api/health', (req, res) => res.json({ status: 'ok', openaiConfigured: Boolean(getOpenAIClient()) }));

app.post('/api/review', async (req, res) => {
  const validated = validateReviewBody(req.body);
  if (validated.error) return res.status(400).json({ error: validated.error });
  const { title, text } = validated;
  if (!getOpenAIClient()) {
    return res.status(503).json({ error: 'OPENAI_API_KEY is not configured. Set it in .env to enable reviews.' });
  }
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
});

app.get('/api/decisions', async (req, res) => {
  const decisions = await readDecisions();
  return res.json(decisions);
});

app.get('/.well-known/agent-card.json', (req, res) => res.json(getAgentCard()));
app.get('/api/agent-card', (req, res) => res.json(getAgentCard()));

app.get('/api/concordium/status', async (req, res) => {
  const config = getConcordiumConfig();
  const badgeStatus = await getBadgeStatus();
  return res.json({
    network: config.network,
    agentCardUrl: config.agentCardUrl || null,
    badge: config.badge || null,
    ownerAccount: config.ownerAccount || null,
    cis8004Contract: config.cis8004Contract || null,
    cis8Contract: config.cis8Contract || null,
    mcpBaseUrl: config.mcpBaseUrl,
    ccdexplorerUrl: config.ccdexplorerUrl,
    badgeStatus,
    verifyAccess: { enabled: config.verifyAccessEnabled, status: config.verifyAccessEnabled ? 'configured' : 'not_configured' },
    x402: { enabled: config.x402Enabled, status: 'stub', note: 'No hosted Concordium x402 facilitator URL is confirmed in official docs yet.' },
  });
});

app.get('/api/concordium/badge', async (req, res) => {
  const config = getConcordiumConfig();
  if (!config.badge) return res.status(501).json({ error: 'No badge configured (CONCORDIUM_AGENT_BADGE is empty).' });
  const badgeStatus = await getBadgeStatus();
  if (badgeStatus.status === 'badge_check_error') return res.status(502).json(badgeStatus);
  return res.json(badgeStatus);
});

app.post('/api/concordium/verify-identity', async (req, res) => {
  const result = await verifyIdentity(req.body || {});
  return res.json(result);
});

// SPA fallback (Express 5 no longer accepts app.get('*')).
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
  return res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Accountable Reviewer Lite running on http://localhost:${PORT}`);
  if (!getOpenAIClient()) console.log('Note: OPENAI_API_KEY is not set — /api/review will return 503 until it is set.');
});
