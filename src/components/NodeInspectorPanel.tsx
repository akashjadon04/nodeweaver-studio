"use client";

import React, { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Code2,
  FlaskConical,
  KeyRound,
  PauseCircle,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import type {
  AuditLedgerEntry,
  DeadLetterEntry,
  EvalSuiteReport,
  PipelineRunRecord,
  VisualNodeSpec,
} from "@/lib/types";

interface NodeInspectorPanelProps {
  activeRun: PipelineRunRecord | null;
  selectedNode: VisualNodeSpec | null;
  dlq: DeadLetterEntry[];
  auditLog: AuditLedgerEntry[];
  evalReport: EvalSuiteReport | null;
  mcpOutput: string;
  busyAction: string | null;
  onHitlDecide: (runId: string, decision: "approve" | "reject", editedAmountUsd?: number, note?: string) => Promise<void>;
  onDlqReplay: (dlqId: string) => Promise<void>;
  onRunEvals: () => Promise<void>;
  onCallMcp: (tool: string, scoped: boolean) => Promise<void>;
}

function defaultNoteForRun(run: PipelineRunRecord | null): string {
  if (!run) return "Reviewed policy thresholds & approved downstream execution.";
  if (run.event.scenarioId === "duplicate-stripe-fx-hitl") {
    return "Verified duplicate invoice idempotency check & settlement amount.";
  }
  if (!run.shield.passed) {
    return "Completed security quarantine review prior to manual release.";
  }
  return `Verified policy cap ($${run.hitl.amountUsd.toFixed(2)}) & order execution payload.`;
}

export function NodeInspectorPanel({
  activeRun,
  selectedNode,
  dlq,
  auditLog,
  evalReport,
  mcpOutput,
  busyAction,
  onHitlDecide,
  onDlqReplay,
  onRunEvals,
  onCallMcp,
}: NodeInspectorPanelProps) {
  const [tab, setTab] = useState<"node" | "hitl" | "dlq" | "mcp_evals">("node");
  const [editedAmount, setEditedAmount] = useState<string>("");
  const [operatorNote, setOperatorNote] = useState<string>(() => defaultNoteForRun(activeRun));
  const [verifyResult, setVerifyResult] = useState<Record<string, { valid: boolean; recomputedHmac: string; verifiedAt: string }>>({});
  const [verifyingNodeId, setVerifyingNodeId] = useState<string | null>(null);

  useEffect(() => {
    setOperatorNote(defaultNoteForRun(activeRun));
    setEditedAmount("");
  }, [activeRun?.runId]);

  const handleVerifyProof = async (node: VisualNodeSpec) => {
    if (!node.proof) return;
    setVerifyingNodeId(node.id);
    try {
      const resp = await fetch("/api/proofs/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          proof: node.proof,
          requestPayload: node.inputPreview,
          responsePayload: node.outputPreview,
        }),
      });
      const json = (await resp.json()) as {
        valid?: boolean;
        recomputedHmac?: string;
        verifiedAt?: string;
      };
      if (json.recomputedHmac) {
        setVerifyResult((prev) => ({
          ...prev,
          [`${node.platform}:${node.id}`]: {
            valid: Boolean(json.valid),
            recomputedHmac: json.recomputedHmac || "",
            verifiedAt: json.verifiedAt || new Date().toISOString(),
          },
        }));
      }
    } finally {
      setVerifyingNodeId(null);
    }
  };

  const showHitlAlert = activeRun && activeRun.hitl.status === "pending";
  const effectiveTab = showHitlAlert && tab === "node" && !selectedNode ? "hitl" : tab;

  return (
    <aside className="flex flex-col rounded-xl border border-[#DDD4C3] bg-[#FFFDF9] shadow-[0_2px_10px_rgba(22,21,19,0.04)] overflow-hidden">
      {/* Inspector Tab Bar */}
      <div className="grid grid-cols-4 border-b border-[#E8E0D1] bg-[#FAF7F0] text-[11px] font-semibold">
        {[
          { id: "node", label: "Node", icon: Code2 },
          { id: "hitl", label: `HITL${showHitlAlert ? " (1)" : ""}`, icon: PauseCircle },
          { id: "dlq", label: `DLQ (${dlq.filter((d) => d.status === "open").length})`, icon: Wrench },
          { id: "mcp_evals", label: "MCP/Eval", icon: FlaskConical },
        ].map((item) => {
          const Icon = item.icon;
          const isActive = effectiveTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`flex items-center justify-center gap-1 py-2.5 border-b-2 transition-colors cursor-pointer ${
                isActive
                  ? "border-[#161513] bg-[#FFFDF9] text-[#161513]"
                  : "border-transparent text-[#6E675C] hover:text-[#161513]"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="p-4 space-y-4 overflow-y-auto max-h-[760px]">
        {/* NODE TAB */}
        {effectiveTab === "node" && (
          <>
            {selectedNode ? (
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-code text-[10.5px] uppercase text-[#5C574F]">
                      {selectedNode.platform.toUpperCase()} · {selectedNode.role}
                    </div>
                    <h4 className="text-base font-bold text-[#161513]">{selectedNode.label}</h4>
                    <div className="font-code text-[11px] text-[#0F766E]">{selectedNode.nativeType}</div>
                  </div>
                  <span className="rounded-md bg-[#F2ECE0] px-2 py-0.5 font-code text-[11px] font-semibold text-[#161513]">
                    {selectedNode.status}
                  </span>
                </div>

                {selectedNode.expression && (
                  <div className="rounded-lg border border-[#E5DEC9] bg-[#FAF7F0] p-2.5">
                    <div className="font-code text-[10px] uppercase font-bold text-[#5C574F] mb-1">
                      Platform Expression
                    </div>
                    <code className="block break-all font-code text-[11px] text-[#161513]">
                      {selectedNode.repairedExpression || selectedNode.expression}
                    </code>
                  </div>
                )}

                {selectedNode.patchDiff && (
                  <div className="rounded-lg border border-[#99F6E4] bg-[#F0FDFA] p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F766E]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Self-Healing Agent Patch Applied
                    </div>
                    <p className="text-xs text-[#115E59]">{selectedNode.patchDiff.reason}</p>
                    <div className="font-code text-[10.5px] rounded bg-white/90 border border-[#CCFBF1] p-2 space-y-1.5">
                      <div className="text-[#C2410C] break-all">
                        <span className="font-bold uppercase mr-1">Before:</span>
                        - {selectedNode.patchDiff.before}
                      </div>
                      <div className="text-[#0F766E] break-all">
                        <span className="font-bold uppercase mr-1">After:</span>
                        + {selectedNode.patchDiff.after}
                      </div>
                    </div>
                  </div>
                )}

                {selectedNode.errorMessage && (
                  <div className="rounded-lg border border-[#FDBA74] bg-[#FFF7ED] p-2.5 text-xs text-[#9A3412]">
                    <strong>Error Trigger Caught:</strong> {selectedNode.errorMessage}
                  </div>
                )}

                {selectedNode.proof && (
                  <div className="rounded-lg border border-[#A7F3D0] bg-[#ECFDF5]/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-code text-[10px] font-bold uppercase text-[#065F46] flex items-center gap-1">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Cryptographic Node Proof
                      </span>
                      <span className="rounded bg-white px-1.5 py-0.5 font-code text-[10px] font-semibold text-[#0F766E] border border-[#A7F3D0]">
                        {selectedNode.proof.runtimeEngine} · {selectedNode.proof.measuredLatencyMs}ms
                      </span>
                    </div>
                    <div className="font-code text-[10px] text-[#115E59] space-y-0.5 break-all">
                      <div>Endpoint: {selectedNode.proof.endpointOrRuntime}</div>
                      {selectedNode.proof.httpStatus !== undefined && (
                        <div>HTTP Status: {selectedNode.proof.httpStatus}</div>
                      )}
                      <div>Req SHA-256: {selectedNode.proof.requestSha256.slice(0, 24)}…</div>
                      <div>Res SHA-256: {selectedNode.proof.responseSha256.slice(0, 24)}…</div>
                      <div>HMAC Digest: {selectedNode.proof.hmacDigest.slice(0, 24)}…</div>
                    </div>
                    <button
                      type="button"
                      disabled={verifyingNodeId === selectedNode.id}
                      onClick={() => handleVerifyProof(selectedNode)}
                      className="w-full rounded-md bg-[#0F766E] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#0D5F58] cursor-pointer"
                    >
                      {verifyingNodeId === selectedNode.id
                        ? "Recomputing SHA-256 & HMAC..."
                        : "Verify Proof Cryptographically"}
                    </button>
                    {verifyResult[`${selectedNode.platform}:${selectedNode.id}`] && (
                      <div className="rounded bg-white/95 border border-[#6EE7B7] px-2 py-1.5 font-code text-[10px] text-[#065F46]">
                        {verifyResult[`${selectedNode.platform}:${selectedNode.id}`].valid
                          ? `VERIFIED OK (${verifyResult[`${selectedNode.platform}:${selectedNode.id}`].recomputedHmac.slice(0, 20)}…)`
                          : "VERIFICATION MISMATCH"}
                      </div>
                    )}
                    {selectedNode.proof.reproduceCurl && (
                      <div className="space-y-1">
                        <div className="font-code text-[9.5px] uppercase text-[#5C574F]">
                          Reproduce via Terminal curl
                        </div>
                        <pre className="whitespace-pre-wrap break-all rounded bg-[#161513] p-2 font-code text-[9.5px] text-[#E7E2D8]">
                          {selectedNode.proof.reproduceCurl}
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <div className="font-code text-[10px] uppercase font-bold text-[#5C574F] mb-1">
                    Node Output / Config
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-lg border border-[#E5DEC9] bg-[#161513] p-2.5 font-code text-[10.5px] text-[#E7E2D8]">
                    {JSON.stringify(
                      {
                        config: selectedNode.config,
                        output: selectedNode.outputPreview || { state: selectedNode.status },
                      },
                      null,
                      2
                    )}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#D6CEBC] bg-[#FAF7F0] p-4 text-xs text-[#5C574F]">
                Click any node on the <strong>n8n</strong>, <strong>Make.com</strong>, or <strong>Zapier</strong> canvas to inspect its expression, schema diff, and live I/O payload.
              </div>
            )}
          </>
        )}

        {/* HITL TAB */}
        {effectiveTab === "hitl" && (
          <div className="space-y-3">
            {activeRun ? (
              <>
                <div className={`rounded-xl border p-3.5 ${activeRun.hitl.status === "pending" ? "border-[#F59E0B] bg-[#FFFBEB]" : "border-[#D6CEBC] bg-[#FAF7F0]"}`}>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-code text-[10.5px] font-bold uppercase text-[#B45309]">
                      Human Intervention Gate
                    </span>
                    <span className="rounded-full bg-white px-2 py-0.5 font-code text-[10px] font-bold uppercase text-[#161513] border border-[#E5DEC9]">
                      {activeRun.hitl.status}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[#161513]">{activeRun.event.title}</div>
                  <p className="text-xs text-[#5C574F] mt-1">{activeRun.hitl.reason}</p>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-white p-2 border border-[#E5DEC9]">
                      <div className="text-[#6E675C]">Claim Amount</div>
                      <div className="font-bold text-[#161513]">${activeRun.hitl.amountUsd.toFixed(2)}</div>
                    </div>
                    <div className="rounded-lg bg-white p-2 border border-[#E5DEC9]">
                      <div className="text-[#6E675C]">Policy Auto-Cap</div>
                      <div className="font-bold text-[#0F766E]">${activeRun.hitl.thresholdUsd.toFixed(2)}</div>
                    </div>
                  </div>
                </div>

                {activeRun.hitl.status === "pending" && (
                  <div className="space-y-2.5 rounded-xl border border-[#DDD4C3] bg-white p-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5C574F] mb-1">
                        Adjust Approved Amount USD (optional)
                      </label>
                      <input
                        type="number"
                        value={editedAmount}
                        onChange={(e) => setEditedAmount(e.target.value)}
                        placeholder={String(activeRun.hitl.amountUsd)}
                        className="w-full rounded-lg border border-[#D4CAB7] px-2.5 py-1.5 text-xs font-code text-[#161513] focus:outline-none focus:border-[#161513]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#5C574F] mb-1">
                        Operator Audit Note
                      </label>
                      <input
                        type="text"
                        value={operatorNote}
                        onChange={(e) => setOperatorNote(e.target.value)}
                        className="w-full rounded-lg border border-[#D4CAB7] px-2.5 py-1.5 text-xs text-[#161513] focus:outline-none focus:border-[#161513]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          onHitlDecide(
                            activeRun.runId,
                            "approve",
                            editedAmount ? Number(editedAmount) : undefined,
                            operatorNote
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F766E] px-3 py-2 text-xs font-bold text-white hover:bg-[#0D5F58] disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve &amp; Resume
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => onHitlDecide(activeRun.runId, "reject", undefined, operatorNote)}
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C2410C] bg-white px-3 py-2 text-xs font-bold text-[#C2410C] hover:bg-[#FFF7ED] disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject &amp; Hold
                      </button>
                    </div>
                  </div>
                )}

                {activeRun.triage.evidenceQuotes.length > 0 && (
                  <div className="rounded-lg border border-[#E5DEC9] bg-[#FAF7F0] p-3 space-y-1.5">
                    <div className="font-code text-[10px] font-bold uppercase text-[#5C574F]">
                      Grounded Source Evidence (Zero Hallucination)
                    </div>
                    {activeRun.triage.evidenceQuotes.map((q, idx) => (
                      <div key={idx} className="text-[11px] bg-white rounded border border-[#E8E0D1] p-2">
                        <span className="font-semibold text-[#0F766E]">{q.claim}: </span>
                        <span className="text-[#161513]">&ldquo;{q.quote}&rdquo;</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        {/* DLQ & AUDIT LEDGER TAB */}
        {effectiveTab === "dlq" && (
          <div className="space-y-3">
            <div className="text-xs font-bold text-[#161513] flex items-center justify-between">
              <span>Error Trigger / Dead-Letter Vault</span>
              <span className="font-code text-[10.5px] text-[#5C574F]">{dlq.length} tracked</span>
            </div>
            {dlq.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#D6CEBC] bg-[#FAF7F0] p-3 text-xs text-[#5C574F]">
                No unrecovered failures. Toggle &ldquo;Inject Broken Schema&rdquo; with Auto-Heal OFF to inspect manual DLQ repair &amp; replay.
              </div>
            ) : (
              <div className="space-y-2">
                {dlq.slice(0, 6).map((item) => (
                  <div key={item.id} className="rounded-lg border border-[#E5DEC9] bg-[#FAF7F0] p-2.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#161513]">
                        {item.platform.toUpperCase()} · {item.failedNodeName}
                      </span>
                      <span className={`rounded px-1.5 py-0.5 font-code text-[10px] font-semibold ${item.status === "open" ? "bg-[#FFF7ED] text-[#C2410C]" : "bg-[#ECFDF5] text-[#0F766E]"}`}>
                        {item.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5C574F]">{item.errorMessage}</p>
                    {item.status === "open" && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => onDlqReplay(item.id)}
                        className="inline-flex items-center gap-1 rounded-md bg-[#161513] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2F2D29] cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Self-Heal &amp; Replay Node
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-[#E8E0D1]">
              <div className="text-xs font-bold text-[#161513] mb-2 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#0F766E]" />
                Chained SHA-256 HMAC Audit Ledger
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {auditLog.slice(0, 8).map((entry) => (
                  <div key={entry.id} className="rounded border border-[#E8E0D1] bg-white p-2 font-code text-[10px]">
                    <div className="flex justify-between text-[#161513] font-semibold">
                      <span>{entry.action}</span>
                      <span>{entry.platformScope}</span>
                    </div>
                    <div className="truncate text-[#6E675C]">
                      sig: {entry.hmacSignature.slice(0, 22)}... · actor: {entry.actor}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* MCP & EVALS TAB */}
        {effectiveTab === "mcp_evals" && (
          <div className="space-y-3">
            <div className="rounded-lg border border-[#E5DEC9] bg-[#FAF7F0] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#161513] flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-[#0F766E]" />
                  Live Benchmark Evals (/api/evals)
                </span>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={onRunEvals}
                  className="inline-flex items-center gap-1 rounded-md bg-[#161513] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#2F2D29] cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  Run 8 Evals
                </button>
              </div>
              {evalReport && (
                <div className="space-y-1.5">
                  <div className="font-code text-xs font-bold text-[#0F766E]">
                    Result: {evalReport.passed}/{evalReport.total} passed ({evalReport.passRate}%)
                  </div>
                  {evalReport.results.map((r) => (
                    <div key={r.id} className="flex items-start justify-between gap-2 rounded border border-[#E8E0D1] bg-white px-2 py-1.5 text-[11px]">
                      <span className="text-[#161513]">{r.name}</span>
                      <span className={`font-code font-bold shrink-0 ${r.passed ? "text-[#0F766E]" : "text-[#C2410C]"}`}>
                        {r.passed ? "PASS" : "FAIL"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E5DEC9] bg-[#FAF7F0] p-3 space-y-2">
              <div className="text-xs font-bold text-[#161513] flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[#B45309]" />
                Scoped MCP JSON-RPC 2.0 (/api/mcp)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => onCallMcp("list_runs", true)}
                  className="rounded border border-[#D4CAB7] bg-white px-2 py-1 font-code text-[10.5px] font-medium hover:bg-[#F2ECE0] cursor-pointer"
                >
                  list_runs (read)
                </button>
                <button
                  type="button"
                  onClick={() => onCallMcp("verify_audit_chain", true)}
                  className="rounded border border-[#D4CAB7] bg-white px-2 py-1 font-code text-[10.5px] font-medium hover:bg-[#F2ECE0] cursor-pointer"
                >
                  verify_audit_chain
                </button>
                <button
                  type="button"
                  onClick={() => onCallMcp("approve_hitl_payout", false)}
                  className="rounded border border-[#FDBA74] bg-[#FFF7ED] px-2 py-1 font-code text-[10.5px] font-medium text-[#C2410C] hover:bg-[#FFEDD5] cursor-pointer"
                >
                  Test RBAC Block (No approve Scope)
                </button>
              </div>
              {mcpOutput && (
                <pre className="max-h-44 overflow-auto rounded border border-[#DDD4C3] bg-[#161513] p-2 font-code text-[10px] text-[#E7E2D8]">
                  {mcpOutput}
                </pre>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
