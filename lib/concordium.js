// Concordium layer for Accountable Reviewer Lite.
// Adapted from GovMind's concordium.js (cryptolover10k/GovMind, branch
// concordium-trusted-agents). No new npm dependencies — global fetch + node:crypto only.
//
// LIVE: Agent Card served at /.well-known/agent-card.json; badge checks via the
// hosted Agent Registry MCP server (https://agent-registry-mcp.concordium.com).
// STUB (clearly marked, never faked): x402 payouts and Concordium ID gating.
// Testnet CIS-8004 / CIS-8 contract indexes are NOT hardcoded — confirm them via
// the MCP contract_info tool (network=testnet) before setting them. Mainnet values
// (CIS-8004 <10082,0> / CIS-8 <10081,0>) are the only officially published ones.
import { recordDecision } from './decisions.js';

export function getConcordiumConfig() {
  return {
    network: process.env.CONCORDIUM_NETWORK || 'testnet',
    agentCardUrl: process.env.CONCORDIUM_AGENT_CARD_URL || '',
    ownerAccount: process.env.CONCORDIUM_AGENT_OWNER_ACCOUNT || '',
    badge: process.env.CONCORDIUM_AGENT_BADGE || '',
    cis8004Contract: process.env.CONCORDIUM_CIS8004_CONTRACT || '',
    cis8Contract: process.env.CONCORDIUM_CIS8_CONTRACT || '',
    mcpBaseUrl: process.env.CONCORDIUM_MCP_BASE_URL || 'https://agent-registry-mcp.concordium.com',
    grpcEndpoint: process.env.CONCORDIUM_GRPC_ENDPOINT || 'grpc.testnet.concordium.com:20000',
    ccdexplorerUrl: process.env.CONCORDIUM_CCDEXPLORER_URL || 'https://ccdexplorer.io/testnet',
    verifyAccessEnabled: process.env.CONCORDIUM_VERIFY_ACCESS_ENABLED === 'true',
    verifierUrl: process.env.CONCORDIUM_VERIFIER_URL || 'https://web3id-verifier.testnet.concordium.com/v0/verify',
    payoutMode: process.env.CONCORDIUM_PAYOUT_MODE || 'none',
    x402Enabled: process.env.X402_ENABLED === 'true',
    x402FacilitatorUrl: process.env.X402_FACILITATOR_URL || '',
  };
}

export function getAgentCard() {
  const config = getConcordiumConfig();
  const registered = Boolean(config.badge);
  const card = {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: 'Accountable Reviewer Lite',
    description:
      'Two OpenAI judges review a proposal; every verdict is hash-chained for EU AI Act Art. 12 accountability. Built for the Concordium Trusted Agents Hackathon.',
    version: '1.0.0',
    supportedInterfaces: [{ url: `${config.agentCardUrl || ''}/a2a`, protocolBinding: 'HTTP+JSON', protocolVersion: '1.0' }],
    capabilities: {
      streaming: false,
      pushNotifications: false,
      extensions: [],
    },
    defaultInputModes: ['text/plain'],
    defaultOutputModes: ['text/plain'],
    skills: [
      {
        id: 'review-proposal',
        name: 'Review proposal',
        description: 'Dual-model AI review of a proposal, returning APPROVE or REJECT with reasoning.',
        tags: ['review', 'accountability'],
      },
      {
        id: 'decision-trail',
        name: 'Decision trail',
        description: 'Hash-chained log of every verdict, for EU AI Act Art. 12 record keeping.',
        tags: ['accountability', 'audit'],
      },
      {
        id: 'concordium-badge-check',
        name: 'Concordium badge check',
        description: 'Verify this agent’s Verified by Concordium badge via the Agent Registry MCP server.',
        tags: ['identity', 'verification'],
      },
    ],
    services: [{ name: 'reviewer-lite-api', endpoint: config.agentCardUrl || '', version: '1.0' }],
    x402Support: false,
    active: true,
    registrationStatus: registered ? 'registered' : 'unanchored-draft',
  };
  if (registered) {
    card.capabilities.extensions.push({
      uri: 'https://docs.concordium.com/a2a-extensions/concordium-badge/v1',
      required: false,
      params: {
        tokenAddress: config.badge,
        owner: { account: config.ownerAccount || undefined },
        contracts: {
          cis8004: config.cis8004Contract || undefined,
          cis8: config.cis8Contract || undefined,
        },
        verification: {
          service: 'Concordium Agent Registry',
          verifyUrl: `${config.mcpBaseUrl}/v1/check-badge/${encodeURIComponent(config.badge)}`,
          mcp: `${config.mcpBaseUrl}/mcp`,
          docs: 'https://docs.concordium.com/en/mainnet/technical-reference/agent-registry/concordium-badge.html',
        },
      },
    });
    card.concordium = {
      network: config.network,
      badge: config.badge,
      ownerAccount: config.ownerAccount || undefined,
      cis8004Contract: config.cis8004Contract || undefined,
      cis8Contract: config.cis8Contract || undefined,
    };
  }
  return card;
}

async function mcpGet(path, timeoutMs = 8000) {
  const config = getConcordiumConfig();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${config.mcpBaseUrl}${path}`, { signal: controller.signal });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

// Live read-only badge check against the hosted MCP server. The `?network=`
// parameter is used per the hackathon research notes; if the hosted service
// ever rejects it, the call falls back to the plain path.
export async function checkBadge(badge) {
  const config = getConcordiumConfig();
  if (!badge) throw new Error('No badge configured (CONCORDIUM_AGENT_BADGE is empty).');
  const withNetwork = await mcpGet(
    `/v1/check-badge/${encodeURIComponent(badge)}?network=${encodeURIComponent(config.network)}`,
  );
  if (withNetwork.status === 400 || withNetwork.status === 404) {
    return mcpGet(`/v1/check-badge/${encodeURIComponent(badge)}`);
  }
  return withNetwork;
}

export async function verifyAgentCard(badge) {
  if (!badge) throw new Error('No badge configured (CONCORDIUM_AGENT_BADGE is empty).');
  return mcpGet(`/v1/verify-agent-card/${encodeURIComponent(badge)}`);
}

export async function getBadgeStatus() {
  const config = getConcordiumConfig();
  if (!config.badge) return { status: 'not_configured', message: 'Agent is not yet registered — Agent Card is an unanchored draft.' };
  try {
    const result = await checkBadge(config.badge);
    if (!result.ok) return { status: 'badge_check_failed', httpStatus: result.status, detail: result.data };
    return { status: 'badge_verified', httpStatus: result.status, detail: result.data };
  } catch (err) {
    return { status: 'badge_check_error', error: err.message };
  }
}

// Concordium ID / Verify and Access — STUB by design. Full gating needs a
// deployed verifier service, WalletConnect/Reown setup and a testnet identity,
// which is out of scope for this demo. Never blocks a review.
export async function verifyIdentity({ walletAddress, presentation } = {}) {
  const config = getConcordiumConfig();
  if (!config.verifyAccessEnabled) {
    return {
      enabled: false,
      status: 'not_configured',
      message:
        'Concordium ID verification is not configured (CONCORDIUM_VERIFY_ACCESS_ENABLED is not "true"). ' +
        'Reviews are NOT blocked. To enable it, follow the Verify and Access tutorial ' +
        '(https://docs.concordium.com/en/mainnet/tutorials/verify-access/ui-integration.html) and set the verifier URL.',
      walletAddress: walletAddress || null,
    };
  }
  if (!presentation) {
    return {
      enabled: true,
      status: 'presentation_required',
      message: 'No verifiable presentation was provided. Connect a Concordium wallet and present the requested attribute proof.',
      walletAddress: walletAddress || null,
    };
  }
  try {
    const res = await fetch(config.verifierUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presentation, walletAddress }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    return { enabled: true, status: res.ok ? 'verified' : 'rejected', verifierStatus: res.status, detail: data, walletAddress: walletAddress || null };
  } catch (err) {
    return { enabled: true, status: 'error', error: err.message, walletAddress: walletAddress || null };
  }
}

// x402 payouts — STUB. Throws in every case; there is no live payment path.
// No hosted Concordium x402 facilitator URL is confirmed in official docs yet.
export async function executeX402Payout() {
  const config = getConcordiumConfig();
  if (!config.x402Enabled) {
    throw new Error('x402 payouts are not enabled (X402_ENABLED is not "true"). No hosted Concordium x402 facilitator URL is confirmed in official docs yet.');
  }
  if (!config.x402FacilitatorUrl) {
    throw new Error('x402 payouts are enabled but X402_FACILITATOR_URL is empty. Confirm the facilitator URL from the official @x402/concordium README or Concordium Discord first.');
  }
  throw new Error(
    'x402 payout path is a stub: facilitator is configured but no live testnet settlement has been observed. ' +
      'Settle a test payment manually, verify it on CCDExplorer, then replace this stub with the real @x402/concordium client call.',
  );
}

// Record a review outcome in the hash-chained trail. Best-effort: never throws.
export async function recordReviewOutcome({ proposalId, title, titleHash, status, agent1, agent2 }) {
  const config = getConcordiumConfig();
  try {
    const entry = await recordDecision({
      proposalId,
      title,
      titleHash,
      status,
      agent1,
      agent2,
      badge: config.badge || null,
      network: config.network,
      ccdexplorerUrl: config.ccdexplorerUrl,
    });
    return { ...entry, badgeStatus: config.badge ? 'badge_configured' : 'badge_not_configured' };
  } catch (err) {
    return { error: err.message };
  }
}
