import type { AutomationPlatform } from "@/lib/types";

export interface NodeRepairPatch {
  platform: AutomationPlatform;
  before: string;
  after: string;
  reason: string;
  patchConfig: Record<string, unknown>;
}

/**
 * Self-Healing Node Repair Agent: inspects failed expressions / transient 429-503 errors
 * across n8n, Make.com, and Zapier and returns safe null-checked expressions & backoff retries.
 */
export function synthesizeNodeRepair(
  platform: AutomationPlatform,
  failureType: "schema_null_ref" | "429_rate_limit" | "503_upstream",
  originalExpr?: string
): NodeRepairPatch {
  if (failureType === "schema_null_ref") {
    if (platform === "n8n") {
      return {
        platform,
        before: originalExpr || "={{ $json.customer.phone.replace(/[^0-9+]/g, '') }}",
        after: "={{ $json.customer?.phone ? String($json.customer.phone).replace(/[^0-9+]/g,'') : 'UNLISTED' }}",
        reason: "Patched optional chaining + null fallback so missing customer.phone never throws TypeError.",
        patchConfig: { fallbackValue: "UNLISTED", continueOnFail: false },
      };
    }
    if (platform === "make") {
      return {
        platform,
        before: originalExpr || "{{replace(1.customer.phone; '/[^0-9+]/g'; '')}}",
        after: "{{ifempty(1.customer.phone; 'UNLISTED')}}",
        reason: "Wrapped Make.com phone mapper in ifempty() guard prior to CRM sync.",
        patchConfig: { breakDirective: true, maxAttempts: 3 },
      };
    }
    return {
      platform,
      before: originalExpr || "inputData.phone.replace(/[^0-9+]/g, '')",
      after: "inputData.phone ? String(inputData.phone).replace(/[^0-9+]/g, '') : 'UNLISTED'",
      reason: "Added safe default coercion in Code by Zapier step before action dispatch.",
      patchConfig: { autoreplay: true },
    };
  }

  return {
    platform,
    before: "maxTries: 1, backoff: none",
    after:
      platform === "n8n"
        ? "retryOnFail: true, maxTries: 3, waitBetweenTries: 1500ms -> fallback Warehouse B"
        : platform === "make"
          ? "builtin:BreakDirective (3 retries · 60s interval) + backup 3PL route"
          : "Autoreplay ON + Webhook Exponential Backoff -> Fallback Queue",
    reason:
      failureType === "429_rate_limit"
        ? "Handled upstream HTTP 429 rate-limit burst by enabling exponential retry + switching primary 3PL endpoint to Warehouse B."
        : "Caught 503 upstream failure cleanly via error branch and queued deterministic replay.",
    patchConfig: { retryOnFail: true, maxTries: 3, fallbackHub: "Midwest-3PL-B" },
  };
}
