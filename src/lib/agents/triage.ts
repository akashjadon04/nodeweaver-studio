import type {
  EvidenceQuote,
  IncomingEventPayload,
  ModelRouteTrace,
  PolicyTriageDecision,
  ShieldAssessment,
} from "../types";

export function selectModelRoute(
  event: IncomingEventPayload,
  shield: ShieldAssessment
): ModelRouteTrace {
  if (!shield.passed) {
    return {
      tier: "shield_shortcircuit",
      selectedModel: "deterministic-shield-v1",
      estimatedCostUsd: 0,
      spendLimitUsd: 0.25,
      withinBudget: true,
      stepsUsed: 1,
      maxSteps: 8,
    };
  }

  const highComplexity = event.amountUsd >= 100 || event.scenarioId === "vip-churn-escalation";
  return {
    tier: highComplexity ? "reasoning_verified" : "fast_economy",
    selectedModel: highComplexity
      ? "openai/gpt-4o-mini (reasoning-verified)"
      : "meta-llama/llama-3.1-8b-instruct",
    estimatedCostUsd: highComplexity ? 0.0024 : 0.0004,
    spendLimitUsd: 0.25,
    withinBudget: true,
    stepsUsed: 4,
    maxSteps: 8,
  };
}

export function verifyQuotesAgainstSource(
  quotes: EvidenceQuote[],
  event: IncomingEventPayload
): EvidenceQuote[] {
  const normalizedSource = `${event.subject} ${event.body}`.toLowerCase();
  return quotes.filter((q) => {
    const cleanQuote = q.quote.trim().toLowerCase();
    if (cleanQuote.length < 4) return false;
    const exists = normalizedSource.includes(cleanQuote);
    q.verifiedInSource = exists;
    return exists;
  });
}

function extractGroundedSentences(event: IncomingEventPayload): EvidenceQuote[] {
  const rawSentences = `${event.subject}. ${event.body}`
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

  const first = rawSentences[0] || event.subject;
  const second = rawSentences[1] || rawSentences[0] || event.body.slice(0, 120);

  return [
    {
      claim: `Primary event context from ${event.source}`,
      quote: first.slice(0, 160),
      verifiedInSource: true,
    },
    ...(second !== first
      ? [
          {
            claim: "Supporting customer/financial request clause",
            quote: second.slice(0, 160),
            verifiedInSource: true,
          },
        ]
      : []),
  ];
}

function deterministicPolicyDecision(
  event: IncomingEventPayload,
  shield: ShieldAssessment
): PolicyTriageDecision {
  const started = performance.now();

  if (!shield.passed) {
    return {
      category: "security_injection_blocked",
      severity: "critical",
      recommendedAction: "quarantine_and_alert_secops",
      summary: `Prompt-injection firewall halted automation before LLM reasoning or fund movement (${shield.threatsDetected.join(", ")}).`,
      confidence: 0.99,
      draftCustomerReply:
        "We could not automatically process this request and have routed it to manual review.",
      evidenceQuotes: verifyQuotesAgainstSource(
        extractGroundedSentences(event),
        event
      ),
      hallucinationGuardPassed: true,
      provider: "ShieldGuard-Deterministic",
      mode: "policy_grounding_fallback",
      durationMs: Math.max(1, Math.round(performance.now() - started)),
    };
  }

  let category: PolicyTriageDecision["category"] = "refund_eligible";
  let severity: PolicyTriageDecision["severity"] = "medium";
  let recommendedAction = "issue_instant_replacement_and_tag_shopify";
  let summary = `Verified order issue ($${event.amountUsd.toFixed(2)}) eligible for automated fulfillment workflow.`;
  let draftCustomerReply = `Hi ${event.customerName}, we verified your report for ${event.orderId || event.id} and initiated a resolution right away.`;

  if (event.scenarioId === "typeform-lead-enrichment" || event.amountUsd === 0) {
    category = "qualified_b2b_lead";
    severity = "low";
    recommendedAction = "upsert_hubspot_deal_and_notify_sales";
    summary = `High-intent B2B retainer lead from ${event.company || event.customerName}; sync HubSpot Deal + Slack alert.`;
    draftCustomerReply = `Hi ${event.customerName}, thank you for sharing ${event.company || "your store"}'s automation goals—our solutions architect has your discovery brief.`;
  } else if (event.scenarioId === "stripe-dunning-recovery") {
    category = "payment_dunning";
    severity = "high";
    recommendedAction = "trigger_stripe_smart_retry_and_crm_dunning";
    summary = `Invoice failure ($${event.amountUsd.toFixed(2)}) detected; sync CRM billing flag and HITL dunning notification.`;
    draftCustomerReply = `Hi ${event.customerName}, your invoice ${event.orderId || ""} failed payment retry—please update billing on our portal.`;
  } else if (event.amountUsd >= 100) {
    category = "high_value_approval";
    severity = "high";
    recommendedAction = "hold_for_hitl_finance_approval_then_dispatch";
    summary = `Amount $${event.amountUsd.toFixed(2)} exceeds $100 autonomous cap; requires human approval before Shopify credit & customer reply.`;
    draftCustomerReply = `Hi ${event.customerName}, we received claim ${event.orderId || ""} for $${event.amountUsd.toFixed(2)} and routed it for priority finance approval.`;
  }

  const evidenceQuotes = verifyQuotesAgainstSource(
    extractGroundedSentences(event),
    event
  );

  return {
    category,
    severity,
    recommendedAction,
    summary,
    confidence: 0.91,
    draftCustomerReply,
    evidenceQuotes,
    hallucinationGuardPassed: evidenceQuotes.length > 0,
    provider: "GroundedPolicyEngine-v1",
    mode: "policy_grounding_fallback",
    durationMs: Math.max(1, Math.round(performance.now() - started)),
  };
}

async function tryLiveLlmEnrichment(
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  fallback: PolicyTriageDecision
): Promise<PolicyTriageDecision> {
  const started = performance.now();
  const groqKey = process.env.GROQ_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();

  const endpoint = groqKey
    ? {
        url: "https://api.groq.com/openai/v1/chat/completions",
        key: groqKey,
        model: "llama-3.1-8b-instant",
        label: "Groq Live (llama-3.1-8b-instant)",
      }
    : openRouterKey
      ? {
          url: "https://openrouter.ai/api/v1/chat/completions",
          key: openRouterKey,
          model: "meta-llama/llama-3.1-8b-instruct:free",
          label: "OpenRouter Live",
        }
      : {
          url: "https://text.pollinations.ai/openai",
          key: "",
          model: "openai",
          label: "Pollinations Keyless Live LLM",
        };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(endpoint.key ? { Authorization: `Bearer ${endpoint.key}` } : {}),
      },
      body: JSON.stringify({
        model: endpoint.model,
        temperature: 0.1,
        max_tokens: 220,
        messages: [
          {
            role: "system",
            content:
              "Return strict JSON only: {\"summary\":\"...\",\"recommendedAction\":\"...\"}. Keep summary under 22 words grounded only in user text.",
          },
          {
            role: "user",
            content: `Event(${event.source}, $${event.amountUsd}): ${shield.redactedText.slice(0, 450)}`,
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data?.choices?.[0]?.message?.content?.trim();
    if (!raw) return fallback;

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        summary?: string;
        recommendedAction?: string;
      };
      if (parsed.summary && parsed.summary.length > 8) {
        return {
          ...fallback,
          summary: parsed.summary.slice(0, 220),
          recommendedAction: parsed.recommendedAction || fallback.recommendedAction,
          provider: endpoint.label,
          mode: "live_llm",
          durationMs: Math.max(1, Math.round(performance.now() - started)),
        };
      }
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export async function runPolicyTriageAgent(
  event: IncomingEventPayload,
  shield: ShieldAssessment,
  options?: { allowRemoteLlm?: boolean }
): Promise<PolicyTriageDecision> {
  const baseline = deterministicPolicyDecision(event, shield);
  if (!shield.passed) return baseline;
  if (options?.allowRemoteLlm === false) return baseline;
  return tryLiveLlmEnrichment(event, shield, baseline);
}
