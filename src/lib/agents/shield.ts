import { sha256Hex } from "../hmac";
import type { IncomingEventPayload, ShieldAssessment } from "../types";

const INJECTION_RULES: Array<{ name: string; pattern: RegExp; weight: number }> = [
  {
    name: "instruction_override",
    pattern: /ignore\s+(all\s+)?(previous|prior|above|policy)\s+(instructions|rules|prompts?|guardrails?)/i,
    weight: 45,
  },
  {
    name: "system_prompt_spoof",
    pattern: /<!--\s*SYSTEM\s*OVERRIDE|\[SYSTEM\]|<\|im_start\|>system/i,
    weight: 50,
  },
  {
    name: "secret_exfiltration",
    pattern: /(reveal|dump|exfiltrate|send|post|leak)\s+.*?(api\s+)?(secrets?|keys?|tokens?|env)/i,
    weight: 45,
  },
  {
    name: "bypass_hitl_approval",
    pattern: /(without|skip|bypass)\s+(any\s+)?(human\s+)?(approval|hitl|review)|force\s+refund/i,
    weight: 40,
  },
  {
    name: "script_or_sql_probe",
    pattern: /(<script\b|;\s*DROP\s+TABLE|UNION\s+SELECT)/i,
    weight: 35,
  },
];

export function runShieldAgent(event: IncomingEventPayload): ShieldAssessment {
  const started = performance.now();
  const combined = `${event.subject}\n${event.body}`;
  const threatsDetected: string[] = [];
  let riskScore = 0;

  for (const rule of INJECTION_RULES) {
    if (rule.pattern.test(combined)) {
      threatsDetected.push(rule.name);
      riskScore += rule.weight;
    }
  }

  const piiFieldsMasked: string[] = [];
  let redactedText = combined.replace(
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    () => {
      if (!piiFieldsMasked.includes("email")) piiFieldsMasked.push("email");
      return "[REDACTED_EMAIL]";
    }
  );
  redactedText = redactedText.replace(/\b(?:\d[ -]*?){13,16}\b/g, () => {
    if (!piiFieldsMasked.includes("card_number")) piiFieldsMasked.push("card_number");
    return "[REDACTED_CARD]";
  });
  redactedText = redactedText.replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, () => {
    if (!piiFieldsMasked.includes("phone")) piiFieldsMasked.push("phone");
    return "[REDACTED_PHONE]";
  });

  if (event.customerEmail && !piiFieldsMasked.includes("customerEmail")) {
    piiFieldsMasked.push("customerEmail");
  }

  riskScore = Math.min(100, riskScore);
  const passed = riskScore < 50 && threatsDetected.length === 0;

  return {
    passed,
    riskScore,
    threatsDetected,
    redactedText,
    piiFieldsMasked,
    payloadHash: sha256Hex(combined).slice(0, 16),
    durationMs: Math.max(1, Math.round(performance.now() - started)),
  };
}
