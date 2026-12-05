import { createHmac, createHash } from "node:crypto";

const DEFAULT_HMAC_KEY =
  process.env.RELAYFLOW_AUDIT_SECRET || "relayflow-akash-jadon-hmac-audit-v1";

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function signAuditRecord(payload: Record<string, unknown>, prevHash: string): string {
  const canonical = JSON.stringify({ ...payload, prevHash });
  return createHmac("sha256", DEFAULT_HMAC_KEY).update(canonical).digest("hex");
}
