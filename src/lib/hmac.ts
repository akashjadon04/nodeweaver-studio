import { createHmac, createHash } from "node:crypto";
import type { NodeExecutionProof } from "@/lib/types";

const DEFAULT_HMAC_KEY =
  process.env.NODEWEAVER_AUDIT_SECRET || "nodeweaver-akash-jadon-hmac-audit-v2";

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function signAuditRecord(payload: Record<string, unknown>, prevHash: string): string {
  const canonical = JSON.stringify({ ...payload, prevHash });
  return createHmac("sha256", DEFAULT_HMAC_KEY).update(canonical).digest("hex");
}

export function verifyAuditRecord(
  payload: Record<string, unknown>,
  prevHash: string,
  expectedSignature: string
): boolean {
  return signAuditRecord(payload, prevHash) === expectedSignature;
}

export function buildNodeExecutionProof(params: {
  nodeId: string;
  platform: string;
  runtimeEngine: NodeExecutionProof["runtimeEngine"];
  endpointOrRuntime: string;
  httpStatus?: number;
  measuredLatencyMs: number;
  vmExpressionExecuted?: string;
  requestPayload: unknown;
  responsePayload: unknown;
  reproduceCurl?: string;
}): NodeExecutionProof {
  const timestampIso = new Date().toISOString();
  const proofId = `prf_${params.platform}_${params.nodeId}_${Date.now().toString(36)}`;
  const requestSha256 = sha256Hex(JSON.stringify(params.requestPayload ?? {}));
  const responseSha256 = sha256Hex(JSON.stringify(params.responsePayload ?? {}));
  const canonical = JSON.stringify({
    proofId,
    timestampIso,
    runtimeEngine: params.runtimeEngine,
    endpointOrRuntime: params.endpointOrRuntime,
    httpStatus: params.httpStatus ?? null,
    measuredLatencyMs: params.measuredLatencyMs,
    requestSha256,
    responseSha256,
  });
  const hmacDigest = createHmac("sha256", DEFAULT_HMAC_KEY).update(canonical).digest("hex");
  return {
    proofId,
    timestampIso,
    runtimeEngine: params.runtimeEngine,
    endpointOrRuntime: params.endpointOrRuntime,
    httpStatus: params.httpStatus,
    measuredLatencyMs: params.measuredLatencyMs,
    vmExpressionExecuted: params.vmExpressionExecuted,
    requestSha256,
    responseSha256,
    hmacDigest,
    reproduceCurl: params.reproduceCurl,
  };
}

export function verifyNodeExecutionProof(
  proof: NodeExecutionProof,
  requestPayload?: unknown,
  responsePayload?: unknown
): { valid: boolean; recomputedHmac: string; requestHashMatches: boolean; responseHashMatches: boolean } {
  const requestHashMatches =
    requestPayload === undefined ? true : sha256Hex(JSON.stringify(requestPayload ?? {})) === proof.requestSha256;
  const responseHashMatches =
    responsePayload === undefined ? true : sha256Hex(JSON.stringify(responsePayload ?? {})) === proof.responseSha256;

  const canonical = JSON.stringify({
    proofId: proof.proofId,
    timestampIso: proof.timestampIso,
    runtimeEngine: proof.runtimeEngine,
    endpointOrRuntime: proof.endpointOrRuntime,
    httpStatus: proof.httpStatus ?? null,
    measuredLatencyMs: proof.measuredLatencyMs,
    requestSha256: proof.requestSha256,
    responseSha256: proof.responseSha256,
  });
  const recomputedHmac = createHmac("sha256", DEFAULT_HMAC_KEY).update(canonical).digest("hex");

  return {
    valid: recomputedHmac === proof.hmacDigest && requestHashMatches && responseHashMatches,
    recomputedHmac,
    requestHashMatches,
    responseHashMatches,
  };
}
