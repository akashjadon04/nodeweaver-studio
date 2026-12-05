<div align="center">

# NodeWeaver Studio

**Visible Tri-Engine AI Automation & Self-Healing Recovery Workbench (`n8n` · `Make.com` · `Zapier`)**

[![NodeWeaver Studio CI](https://github.com/akashjadon04/nodeweaver-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/akashjadon04/nodeweaver-studio/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/License-MIT-0F766E.svg)](LICENSE)
[![Built by Akash Jadon](https://img.shields.io/badge/Author-Akash%20Jadon-161513.svg)](https://akashworks.online)

<br/>

<img src="assets/hero.svg" alt="NodeWeaver Studio — Multi-Engine Live Pipeline & Self-Healing Architecture" width="100%" />

</div>

---

## Why NodeWeaver Studio?

Real agency & e-commerce client operations span fragmented workflows across **`n8n`**, **`Make.com`**, and **`Zapier`**. When a flash-sale triggers a `429 Rate Limit`, a webhook omits an optional nested field (`$json.customer.phone` throwing `TypeError`), or a hostile ticket attempts prompt injection to trigger an unauthorized `$4,950` refund, static no-code workflows crash silently.

**NodeWeaver Studio** turns black-box webhooks into a **visible, interactive tri-engine control plane** driven by autonomous agents:

1. **Visible Native Node Graphs (`n8n` · `Make.com` · `Zapier`)**: Switch between **All 3 Engines Live** or inspect each native graph individually (`n8n-nodes-base.*` + `errorTrigger`, `Make builtin:BasicRouter` + `BreakDirective`, `Zapier Filter/Code/Paths` + `Autoreplay`).
2. **4 Visible Working AI Agents**:
   - **Prompt Shield Agent** —Quarantines HTML comments, system spoofing, and API secret exfiltration before downstream actions fire.
   - **Ops Architect Agent** — Grounded triage & native tri-engine blueprint synthesis (with optional OpenRouter BYOK LLM or zero-key deterministic engine).
   - **Self-Healing Repair Agent** — Catches real `TypeError` null-reference expression failures and `429/503` drops, synthesizes null-safe expression patches with diff previews, and replays nodes live.
   - **HITL Governance Agent** — Enforces hard monetary/policy caps (`>= $100`), pauses execution on the visual canvas with inline **Approve / Adjust / Reject** controls, and signs chained SHA-256 HMAC receipts.
3. **Real Outbound HTTP Webhook Dispatch + Downloadable Native JSON**: Every workflow fires a genuine `POST /api/webhook-echo` (or your HTTPS endpoint with SSRF protection) and exports valid importable `n8n` JSON, `Make.com` Blueprints, and `Zapier` Zaps.

---

## Self-Healing Error Recovery & HITL Flow

<img src="assets/recovery.svg" alt="NodeWeaver Studio Self-Healing & HITL Approval Flow" width="100%" />

---

## Architecture & Capabilities Matrix

| Layer | Implementation | Location |
|---|---|---|
| **Visible Node Graphs** | Interactive SVG + native platform node canvases (`n8n`, `Make`, `Zapier`) | `src/components/EngineCanvas.tsx` |
| **Expression Evaluator** | Real sandbox evaluator catching unguarded `.replace()` crashes vs safe optional chaining | `src/lib/engines/expression-eval.ts` |
| **Tri-Engine Compiler** | Compiles visual graphs & exportable blueprints from scenarios or natural language prompts | `src/lib/engines/tri-engine-compiler.ts` |
| **Self-Healing Agent** | Generates platform-native fixes (`$json?.phone`, Make `ifempty()`, Zapier `Autoreplay` + backoff) | `src/lib/agents/repair.ts` |
| **Prompt Shield** | Risk-scored regex + PII masking quarantine prior to node side effects | `src/lib/agents/shield.ts` |
| **Scoped MCP Server** | JSON-RPC 2.0 (`/api/mcp`) enforcing granular scopes (`read:runs`, `dispatch:automation`, `approve:hitl`) | `src/lib/mcp/server.ts` |
| **Eval Harness** | 8 automated regression evals runnable via `npm run evals` or UI `/api/evals` | `src/lib/evals/suite.ts` |

---

## Checked-In Native Workflow Artifacts

Generated directly by `npm run export-workflows` into `/workflows/`:
- **`workflows/n8n/*.json`** — Importable `n8n` workflows with `retryOnFail` and `ErrorTrigger`.
- **`workflows/make/*.blueprint.json`** — Importable `Make.com` scenarios with `builtin:BasicRouter` & `BreakDirective`.
- **`workflows/zapier/*.zap.json`** — Structured Zapier triggers, filters, JavaScript code steps & `Autoreplay`.

---

## Quickstart

```bash
git clone https://github.com/akashjadon04/nodeweaver-studio.git
cd nodeweaver-studio
npm install
npm run lint
npm test
npm run evals
npm run dev
```

Open `http://localhost:3005` — no API keys required to test all scenarios, custom prompts, fault injections, self-healing node repairs, HITL approvals, evals, and scoped MCP requests. Optionally add an OpenRouter key under **Optional API Key** in the top studio bar to route triage reasoning live.

---

<p align="center">
  Built from scratch under MIT License by <a href="https://akashworks.online"><strong>Akash Jadon</strong></a>
</p>
