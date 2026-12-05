# RelayFlow AI — Multi-Engine ClientOps & Revenue Recovery Orchestrator

> **Architected & Built by [Akash Jadon](https://akashworks.online)** · [GitHub (@akashjadon04)](https://github.com/akashjadon04) · MIT License

RelayFlow AI is a production-oriented **multi-agent + multi-engine automation platform** built for e-commerce brands and digital agencies. It takes messy inbound webhooks (Shopify order claims, Stripe payment failures, Typeform B2B leads, and Zendesk support tickets), runs a **5-agent safety & policy pipeline**, enforces **Human-in-the-Loop (HITL)** approval before moving money or emailing customers, and compiles & dispatches real schema-validated workflows across **n8n**, **Make.com**, and **Zapier** simultaneously.

---

## Plain-English Purpose (For Technical & Non-Technical Stakeholders)

Most agencies glue AI prompts straight to webhooks—meaning a clever customer message can hijack a refund bot, an AI can hallucinate policy promises, or a 503 outage drops orders silently. **RelayFlow AI prevents all three:**

1. **Stops Prompt Attacks & Masks PII:** The Shield Agent strips customer emails/card digits and blocks jailbreaks (`"ignore previous policy rules"`) before any LLM or automation runs.
2. **Never Hallucinates Promises:** Every triage conclusion must attach verbatim evidence quotes checked against the incoming event text (`verifyQuotesAgainstSource`).
3. **Routes by Cost & Spend Cap:** Sends routine classifications to fast economy models (`Llama 3.1 8B`) and high-dollar claims to reasoning-verified tiers while tracking spend limits.
4. **Holds High-Value Decisions for Humans:** Refunds &ge; **$100.00** pause automatically in the **HITL Approval Queue** until an operator clicks Approve or Reject.
5. **Executes Across All 3 Platforms:** Compiles valid **`n8n` workflows (`workflows/n8n/*.json`)**, **`Make.com` blueprints (`workflows/make/*.blueprint.json`)**, and **`Zapier` Zap specs (`workflows/zapier/*.zap.json`)**, dispatches webhooks live, captures 503 errors into a **Dead-Letter Queue (DLQ)** for 1-click replay, and exposes a **Scoped MCP Server (`/api/mcp`)** with a tamper-evident **SHA-256 HMAC Audit Log**.

---

## System Architecture

```mermaid
flowchart LR
    A[Incoming Webhook\nShopify / Stripe / Typeform / Zendesk] --> B[1. Shield & PII Redactor]
    B -->|Threat >= 50| X[Blocked + HMAC Audit]
    B -->|Clean| C[2. Cost/Model Router]
    C --> D[3. Grounded Policy & Evidence Agent]
    D -->|Amount >= $100| H[4. HITL Approval Queue]
    H -->|Approved| E[5. Multi-Engine Compiler & Dispatcher]
    D -->|Auto Safe| E
    E --> N1[n8n Workflow Runner]
    E --> M1[Make.com Blueprint + Break DLQ]
    E --> Z1[Zapier Webhook & Filter Runner]
    E -->|HTTP 503| DLQ[Dead-Letter Queue + 1-Click Replay]
```

---

## Running Locally & Testing

```bash
npm install
npm run lint     # TypeScript strict check
npm test         # Vitest unit & multi-engine compiler tests
npm run evals    # 8/8 security, grounding, HITL, DLQ & MCP evals
npm run build    # Production Next.js build
npm run dev      # http://127.0.0.1:3005
```

### Optional Local Docker Stack (with n8n Engine)

```bash
docker compose up --build
# App: http://localhost:3005 · n8n UI: http://localhost:5679
```

### Optional Environment Variables (Zero-Key Ready Out of the Box)

RelayFlow AI runs live out of the box using keyless failover + grounded deterministic verification. Add keys optionally for custom providers or live external webhooks:

- `GROQ_API_KEY` / `OPENROUTER_API_KEY` — external LLM inference
- `N8N_WEBHOOK_URL` / `MAKE_WEBHOOK_URL` / `ZAPIER_WEBHOOK_URL` — live external automation endpoints
- `RELAYFLOW_AUDIT_SECRET` — custom HMAC signing key for audit entries
