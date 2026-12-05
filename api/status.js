// Vercel serverless: GET /api/concordium/status (also serves /api/status)
import { getConcordiumConfig, getBadgeStatus } from '../lib/concordium.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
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
}
