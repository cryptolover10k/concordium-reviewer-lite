// Hash-chained decision log for EU AI Act Art. 12 accountability.
// Reused from GovMind's concordium.js recordDecision logic.
// OFF-CHAIN ONLY: this proves the sequence of this app's own decisions. It does
// not anchor anything on Concordium — do not present it as on-chain proof.
import crypto from 'node:crypto';
import fs from 'node:fs';

const DECISIONS_FILE = './decisions.json';
// On Vercel the filesystem is read-only outside /tmp, so keep the log in
// memory only there. Locally it persists to decisions.json (gitignored).
const USE_FILE = !process.env.VERCEL;

let memoryDecisions = [];

function hashEntry(prevHash, entry) {
  return crypto.createHash('sha256').update(`${prevHash}:${JSON.stringify(entry)}`).digest('hex');
}

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(String(text)).digest('hex');
}

async function readDecisionsFile() {
  if (!USE_FILE) return memoryDecisions;
  try {
    const data = await fs.promises.readFile(DECISIONS_FILE, 'utf8');
    const parsed = JSON.parse(data);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return memoryDecisions;
  }
}

export async function readDecisions() {
  return readDecisionsFile();
}

export async function recordDecision({ proposalId, title, titleHash, status, agent1, agent2, badge, network, ccdexplorerUrl }) {
  const decisions = await readDecisionsFile();
  const prevHash = decisions.length ? decisions[decisions.length - 1].hash : '0'.repeat(64);
  const entry = {
    id: decisions.length + 1,
    timestamp: new Date().toISOString(),
    proposalId: Number(proposalId),
    title: title || null,
    titleHash: titleHash || null,
    status,
    agent1: agent1 || null,
    agent2: agent2 || null,
    badge: badge || null,
    network: network || 'testnet',
    ccdexplorerUrl: ccdexplorerUrl || 'https://ccdexplorer.io/testnet',
    prevHash,
  };
  entry.hash = hashEntry(prevHash, entry);
  decisions.push(entry);
  memoryDecisions = decisions;
  if (USE_FILE) {
    try {
      await fs.promises.writeFile(DECISIONS_FILE, JSON.stringify(decisions, null, 2));
    } catch {
      // Best-effort persistence only; the in-memory trail is the live one.
    }
  }
  return entry;
}
