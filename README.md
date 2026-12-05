# Accountable Reviewer Lite

Two OpenAI judges review a proposal; every verdict is hash-chained for EU AI Act
Art. 12 accountability. Built for the **Concordium Trusted Agents Hackathon**
(Encode Club; submissions close **Wed 9 Dec 2026, 23:59 UTC**, judging 10–11 Dec).

This is the small, shippable successor to GovMind for the hackathon: no Render
always-on backend, no Circle, no Arc, no database. A single page + a small Node
backend that also runs as Vercel serverless functions.

## What it does

1. Paste a proposal title + text, click **Review proposal**.
2. Agent 1 (GPT-4o, strict evaluator) and Agent 2 (GPT-4o-mini, skeptical risk /
   prompt-injection auditor) judge it in parallel, each returning only JSON
   `{decision: APPROVE|REJECT, reasoning: one sentence}`.
3. Overall verdict is **APPROVE only if both judges approve** — otherwise REJECT.
   Parsing is fail-closed: unparseable or ambiguous output is a REJECT.
4. Every verdict is recorded in a hash-chained decision log (proposal ID, title
   hash, both verdicts + reasoning, timestamp, previous hash). View it on the
   page and at `GET /api/decisions`.
5. The agent publishes an A2A-compatible Agent Card at
   `/.well-known/agent-card.json` and shows its Verified by Concordium badge
   status, checked live against the hosted Agent Registry MCP server.

## Concordium components used

| Component | Status |
|---|---|
| Agent Registry / ERC-8004 + Agent Card | **Live** — card served at `/.well-known/agent-card.json`; badge checked live via `https://agent-registry-mcp.concordium.com/v1/check-badge/{badge}`. Until the agent is registered, the card is an **unanchored draft** (labelled as such in the UI). |
| Decision trail (EU AI Act Art. 12) | **Live, off-chain** — hash-chained JSON log. It proves the sequence of this app's own decisions; it is **not** an on-chain anchor. |
| Concordium ID / Verify and Access | **Stub** — `POST /api/concordium/verify-identity` returns `not_configured` and never blocks a review. Full gating needs a deployed verifier service, WalletConnect/Reown setup and a testnet identity. |
| x402 payments | **Stub** — `executeX402Payout()` throws in every case. No hosted Concordium x402 facilitator URL is confirmed in official docs yet, and no testnet PLT settlement asset is verified. Do not claim a live payment. |

Testnet contract indexes (CIS-8004 / CIS-8) are **not hardcoded**. Mainnet values
(CIS-8004 `<10082,0>`, CIS-8 `<10081,0>`) are the only officially published
ones; corroborated-but-unpublished testnet values must be confirmed via the MCP
`contract_info` tool (network=testnet) before setting
`CONCORDIUM_CIS8004_CONTRACT` / `CONCORDIUM_CIS8_CONTRACT`.

## Run locally

```bash
cp .env.example .env   # fill in OPENAI_API_KEY
npm install
npm start              # http://localhost:3000
```

Checks:

```bash
npm run check          # node --check on server, lib and api files
```

With dummy/missing env vars the app still starts; `/api/review` returns a clear
`503` (OpenAI key not configured) and `/api/concordium/verify-identity`
returns `not_configured` — endpoints do not crash.

## Deploy (Vercel)

Static frontend is `public/`; serverless functions are `api/` (`review`,
`decisions`, `status`, `agent-card`, `verify-identity`) and share `lib/`.
`vercel.json` routes `/.well-known/agent-card.json` to the agent-card function.
Set `OPENAI_API_KEY` (and the `CONCORDIUM_*` vars once registered) in the
Vercel project env. Note: on Vercel the decision log is in-memory only
(filesystem is read-only); locally it persists to `decisions.json` (gitignored).

## API

- `GET /api/health` — `{status: "ok", openaiConfigured: bool}`
- `POST /api/review` — `{title, text}` → `{proposalId, title, titleHash, overall, openai, openai2, openaiReasoning, openai2Reasoning, model1, model2, decisionId, decisionHash}`. `400` on bad input, `503` if no OpenAI key.
- `GET /api/decisions` — hash-chained decision trail (newest last).
- `GET /.well-known/agent-card.json` and `GET /api/agent-card` — Agent Card.
- `GET /api/concordium/status` — network, badge status (live MCP check when configured), verify-access and x402 stub status.
- `GET /api/concordium/badge` — `501` if no badge configured.
- `POST /api/concordium/verify-identity` — stub, never blocks.

## Demo script (≤ 3 min video)

- **0:00–0:20** — What it is: two judges + a hash-chained trail, on Concordium testnet.
- **0:20–1:00** — Paste a proposal, click Review; show both verdicts side by side.
- **1:00–1:50** — Show the decision trail entry (hash, previous hash) and explain the Art. 12 record.
- **1:50–2:40** — Agent Card page + live badge check via the hosted MCP server.
- **2:40–3:00** — Path to production (below) and CCDExplorer testnet link.

## Path to production

1. Register the agent in the Agent Registry on testnet (needs a Concordium
   wallet + testnet identity; fund it once from the faucet:
   `curl -X PUT https://wallet-proxy.testnet.concordium.com/v0/testnetGTUDrop/<address>`),
   then set `CONCORDIUM_AGENT_BADGE`, `CONCORDIUM_AGENT_OWNER_ACCOUNT` and
   `CONCORDIUM_AGENT_CARD_URL`.
2. Confirm testnet CIS-8004 / CIS-8 addresses via MCP `contract_info` and set
   them in env; re-anchor the Agent Card (`metadata_hash`) after any card change.
3. Replace the in-memory/file decision log with a durable store (e.g. Postgres)
   and, if on-chain anchoring is wanted, anchor each decision hash on Concordium.
4. Add Concordium ID gating (deploy the verifier service) and, once a facilitator
   URL is confirmed, the real `@x402/concordium` payment path.
5. Deploy frontend + backend together; set `OPENAI_API_KEY`,
   `OPENAI_MODEL_1=gpt-4o`, `OPENAI_MODEL_2=gpt-4o-mini`.

## Hackathon submission checklist

- [ ] Description + Concordium components used (this README)
- [ ] Public repo (this repo)
- [ ] Demo video ≤ 3 min (script above)
- [ ] CCDExplorer link — https://ccdexplorer.io/testnet (add the registered agent's
  account/transaction link once registered)
- [ ] Path to production (above)

## Trade-off, stated honestly

Both judges are OpenAI models behind one API key, so a jailbreak fooling GPT-4o
is more likely to fool GPT-4o-mini than a different provider's model would be.
Mitigations: different prompts (evaluator vs skeptical auditor), low
temperatures (0 and 0.2), fail-closed JSON parsing, and no payout path in this
demo — a wrong APPROVE here only records a verdict, it moves no funds.

## Credits

Judging prompts, fail-closed parsing and the hash-chained log design are reused
from GovMind (cryptolover10k/GovMind, branch `concordium-trusted-agents`),
with its Circle / Arc / Render parts removed.
