"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertOctagon,
  Bot,
  CheckCircle2,
  Cpu,
  Key,
  Layers,
  PauseCircle,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wand2,
  XCircle,
} from "lucide-react";
import { EngineCanvas } from "@/components/EngineCanvas";
import { NodeInspectorPanel } from "@/components/NodeInspectorPanel";
import { ProjectWorkflowTree } from "@/components/ui/projec-t-workflow-tree";
import type {
  AuditLedgerEntry,
  AutomationPlatform,
  DeadLetterEntry,
  EvalSuiteReport,
  FaultInjectionConfig,
  IncomingEventPayload,
  PipelineRunRecord,
  VisualNodeSpec,
} from "@/lib/types";

const STORAGE_KEY = "nodeweaver_workspace_v3";

export default function NodeWeaverStudioPage() {
  const [scenarios, setScenarios] = useState<IncomingEventPayload[]>([]);
  const [runs, setRuns] = useState<PipelineRunRecord[]>([]);
  const [dlq, setDlq] = useState<DeadLetterEntry[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLedgerEntry[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<VisualNodeSpec | null>(null);
  const [engineFilter, setEngineFilter] = useState<"all" | AutomationPlatform | "hitl_tree">("all");
  const [inputMode, setInputMode] = useState<"scenarios" | "custom">("scenarios");
  const [selectedScenarioIdx, setSelectedScenarioIdx] = useState<number>(0);

  // Fault & Live Architect controls (clean healthy defaults)
  const [faults, setFaults] = useState<FaultInjectionConfig>({
    simulateRateLimit429: false,
    injectBrokenSchema: false,
    forceHitlPause: false,
    autoSelfHeal: true,
    externalWebhookUrl: "",
  });
  const [customPrompt, setCustomPrompt] = useState<string>(
    "Route incoming HubSpot enterprise demo requests ($85 SLA check), enrich company domain via Clearbit, sync Slack #sales-alerts, and run n8n/Make/Zapier node verification."
  );
  const [customAmountUsd, setCustomAmountUsd] = useState<number>(85);
  const [byokProvider, setByokProvider] = useState<"builtin" | "openrouter_gpt4o" | "openrouter_sonnet">("builtin");
  const [byokKey, setByokKey] = useState<string>("");
  const [showKeyBox, setShowKeyBox] = useState<boolean>(false);

  const [evalReport, setEvalReport] = useState<EvalSuiteReport | null>(null);
  const [mcpOutput, setMcpOutput] = useState<string>("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 4000);
  }, []);

  const persistWorkspace = useCallback(
    (nextRuns: PipelineRunRecord[], nextDlq: DeadLetterEntry[], nextAudit: AuditLedgerEntry[]) => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            runs: nextRuns.slice(0, 12),
            dlq: nextDlq.slice(0, 12),
            auditLog: nextAudit.slice(0, 20),
          })
        );
      } catch {
        // ignore storage quota
      }
    },
    []
  );

  const loadWorkspace = useCallback(async () => {
    try {
      const resp = await fetch("/api/pipeline", { cache: "no-store" });
      const data = (await resp.json()) as {
        scenarios: IncomingEventPayload[];
        runs: PipelineRunRecord[];
        dlq: DeadLetterEntry[];
        auditLog: AuditLedgerEntry[];
      };

      setScenarios(data.scenarios || []);
      let mergedRuns = data.runs || [];
      let mergedDlq = data.dlq || [];
      let mergedAudit = data.auditLog || [];

      try {
        const cachedRaw = localStorage.getItem(STORAGE_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as {
            runs?: PipelineRunRecord[];
            dlq?: DeadLetterEntry[];
            auditLog?: AuditLedgerEntry[];
          };
          if (cached.runs?.length) {
            const seen = new Set(mergedRuns.map((r) => r.runId));
            mergedRuns = [...mergedRuns, ...cached.runs.filter((r) => !seen.has(r.runId))].slice(0, 12);
          }
          if (cached.dlq?.length) {
            const seen = new Set(mergedDlq.map((d) => d.id));
            mergedDlq = [...mergedDlq, ...cached.dlq.filter((d) => !seen.has(d.id))].slice(0, 12);
          }
          if (cached.auditLog?.length) {
            const seen = new Set(mergedAudit.map((a) => a.id));
            mergedAudit = [...mergedAudit, ...cached.auditLog.filter((a) => !seen.has(a.id))].slice(0, 20);
          }
        }
      } catch {
        // ignore bad localStorage
      }

      setRuns(mergedRuns);
      setDlq(mergedDlq);
      setAuditLog(mergedAudit);
      if (mergedRuns[0]) {
        setSelectedRunId((cur) => cur || mergedRuns[0].runId);
        setSelectedNode((cur) => cur || mergedRuns[0].graphs.n8n.nodes[0]);
      }
    } catch {
      showToast("Failed to reach pipeline control API");
    }
  }, [showToast]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const activeRun = runs.find((r) => r.runId === selectedRunId) || runs[0] || null;

  const handleSelectScenario = (idx: number) => {
    setSelectedScenarioIdx(idx);
    const sc = scenarios[idx];
    if (sc) {
      setFaults({ ...sc.faults, externalWebhookUrl: faults.externalWebhookUrl || "" });
    }
  };

  const handleRunPipeline = async () => {
    setBusyAction("run");
    try {
      const payload =
        inputMode === "custom"
          ? {
              customPrompt,
              customAmountUsd,
              faultOverrides: faults,
              byokApiKey: byokKey || undefined,
              clientRuns: runs,
              clientDlq: dlq,
              clientAudit: auditLog,
            }
          : {
              scenarioIndex: selectedScenarioIdx,
              faultOverrides: faults,
              byokApiKey: byokKey || undefined,
              clientRuns: runs,
              clientDlq: dlq,
              clientAudit: auditLog,
            };

      const resp = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        run?: PipelineRunRecord;
        runs?: PipelineRunRecord[];
        dlq?: DeadLetterEntry[];
        auditLog?: AuditLedgerEntry[];
        error?: string;
      };
      if (!resp.ok || !data.run) {
        showToast(data.error || "Execution rejected");
        return;
      }

      const nextRuns = data.runs || [data.run, ...runs];
      const nextDlq = data.dlq || dlq;
      const nextAudit = data.auditLog || auditLog;

      setRuns(nextRuns);
      setDlq(nextDlq);
      setAuditLog(nextAudit);
      persistWorkspace(nextRuns, nextDlq, nextAudit);
      setSelectedRunId(data.run.runId);
      setSelectedNode(data.run.graphs.n8n.nodes[3] || data.run.graphs.n8n.nodes[0]);
      showToast(
        data.run.status === "blocked_by_shield"
          ? "Prompt Shield quarantined malicious payload — payout halted!"
          : data.run.status === "dlq_captured"
            ? "Runtime fault captured into Dead Letter Queue for manual replay"
            : data.run.status === "pending_approval"
              ? "Paused at Human Intervention Gate (>= $100 threshold)"
              : data.run.repairedNodesCount > 0
                ? `Self-Healing Agent repaired ${data.run.repairedNodesCount} nodes cleanly!`
                : "Executed n8n + Make.com + Zapier cleanly!"
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleHitlDecide = async (
    runId: string,
    decision: "approve" | "reject",
    editedAmountUsd?: number,
    operatorNote?: string
  ) => {
    setBusyAction("hitl");
    try {
      const targetRun = runs.find((r) => r.runId === runId);
      const resp = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "hitl_decide",
          runId,
          decision,
          editedAmountUsd,
          operatorNote,
          targetRun,
          clientRuns: runs,
          clientDlq: dlq,
          clientAudit: auditLog,
        }),
      });
      const data = (await resp.json()) as {
        run?: PipelineRunRecord;
        runs?: PipelineRunRecord[];
        dlq?: DeadLetterEntry[];
        auditLog?: AuditLedgerEntry[];
      };
      if (data.run) {
        const nextRuns = (data.runs || runs).map((r) => (r.runId === data.run!.runId ? data.run! : r));
        const nextDlq = data.dlq || dlq;
        const nextAudit = data.auditLog || auditLog;
        setRuns(nextRuns);
        setDlq(nextDlq);
        setAuditLog(nextAudit);
        persistWorkspace(nextRuns, nextDlq, nextAudit);
        setSelectedNode(data.run.graphs.n8n.nodes[4]);
        showToast(
          decision === "approve"
            ? "Human Approval Signed -> Resumed all 3 engines!"
            : "Execution Rejected & Recorded to HMAC Ledger"
        );
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDlqReplay = async (dlqId: string) => {
    setBusyAction("dlq");
    try {
      const resp = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "dlq_replay",
          dlqId,
          clientRuns: runs,
          clientDlq: dlq,
          clientAudit: auditLog,
        }),
      });
      const data = (await resp.json()) as {
        runs?: PipelineRunRecord[];
        dlq?: DeadLetterEntry[];
        auditLog?: AuditLedgerEntry[];
      };
      if (data.dlq) {
        const nextRuns = data.runs || runs;
        const nextDlq = data.dlq;
        const nextAudit = data.auditLog || auditLog;
        setRuns(nextRuns);
        setDlq(nextDlq);
        setAuditLog(nextAudit);
        persistWorkspace(nextRuns, nextDlq, nextAudit);
        showToast("Self-Healing Agent patched failed node & replayed DLQ!");
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunEvals = async () => {
    setBusyAction("evals");
    try {
      const resp = await fetch("/api/evals", { method: "POST" });
      const data = (await resp.json()) as EvalSuiteReport;
      setEvalReport(data);
      showToast(`Eval suite completed: ${data.passed}/${data.total} passed`);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCallMcp = async (tool: string, scoped: boolean) => {
    setBusyAction("mcp");
    try {
      const resp = await fetch("/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-mcp-scopes": scoped ? "read:runs,dispatch:automation,read:audit" : "read:runs",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "tools/call",
          params: { name: tool, arguments: { runId: activeRun?.runId } },
        }),
      });
      const json = await resp.json();
      setMcpOutput(JSON.stringify(json, null, 2));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadJson = (platform: AutomationPlatform) => {
    if (!activeRun) return;
    const json = activeRun.graphs[platform].nativeJson;
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nodeweaver-${platform}-${activeRun.event.scenarioId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded valid ${platform.toUpperCase()} blueprint JSON`);
  };

  const platformsToShow: AutomationPlatform[] =
    engineFilter === "hitl_tree"
      ? []
      : engineFilter === "all"
        ? ["n8n", "make", "zapier"]
        : [engineFilter];

  const repairedTotal = runs.reduce((acc, r) => acc + r.repairedNodesCount, 0);
  const pausedTotal = runs.filter((r) => r.hitl.status === "pending").length;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Studio Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#DDD4C3] bg-[#FFFDF9]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            {/* Custom Tactile Brand SVG */}
            <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
              <rect width="36" height="36" rx="9" fill="#161513" />
              <circle cx="11" cy="18" r="3" fill="#EA4B71" />
              <circle cx="25" cy="11" r="3" fill="#10B981" />
              <circle cx="25" cy="25" r="3" fill="#F59E0B" />
              <path d="M14 18H18.5C20.5 18 20.5 11 22 11M18.5 18C20.5 18 20.5 25 22 25" stroke="#FFFDF9" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-[#161513]">
                  NodeWeaver Studio
                </h1>
                <span className="rounded-full border border-[#DDD4C3] bg-[#F6F2EA] px-2 py-0.5 font-code text-[10px] font-semibold uppercase text-[#5C574F]">
                  Akash Jadon
                </span>
              </div>
              <p className="text-xs text-[#5C574F]">
                <span className="font-editorial italic text-[13px]">Visible</span> Tri-Engine Automations (n8n · Make.com · Zapier) + Autonomous Self-Heal &amp; HITL
              </p>
            </div>
          </div>

          {/* Live Studio Telemetry + BYOK + Engine Focus Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden xl:flex items-center gap-2 rounded-lg border border-[#E5DEC9] bg-[#FAF7F0] px-3 py-1.5 font-code text-[11px]">
              <span className="text-[#0F766E] font-bold">{runs.length} Runs</span>
              <span className="text-[#CFC5B2]">|</span>
              <span className="text-[#0D9488] font-bold">{repairedTotal} Self-Healed Nodes</span>
              <span className="text-[#CFC5B2]">|</span>
              <span className={pausedTotal > 0 ? "text-[#B45309] font-bold" : "text-[#5C574F]"}>
                {pausedTotal} HITL Paused
              </span>
            </div>

            <div className="inline-flex rounded-lg border border-[#D6CEBC] bg-[#FAF7F0] p-0.5 text-xs font-semibold">
              {[
                { id: "all", label: "All 3 Engines" },
                { id: "n8n", label: "n8n" },
                { id: "make", label: "Make.com" },
                { id: "zapier", label: "Zapier" },
                { id: "hitl_tree", label: "HITL & Planned Tree" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setEngineFilter(t.id as typeof engineFilter)}
                  className={`rounded-md px-2.5 py-1 transition-colors cursor-pointer ${
                    engineFilter === t.id
                      ? "bg-[#161513] text-[#FFFDF9]"
                      : "text-[#5C574F] hover:text-[#161513]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowKeyBox((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                byokKey
                  ? "border-[#0F766E] bg-[#ECFDF5] text-[#0F766E]"
                  : "border-[#D6CEBC] bg-white text-[#161513] hover:bg-[#F5F1E8]"
              }`}
            >
              <Key className="h-3.5 w-3.5" />
              {byokKey ? "BYOK Live LLM ON" : "Optional API Key"}
            </button>

            <button
              type="button"
              onClick={handleRunEvals}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6CEBC] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#161513] hover:bg-[#F5F1E8] cursor-pointer"
            >
              <Terminal className="h-3.5 w-3.5 text-[#0F766E]" />
              Verify 8 Evals
            </button>
          </div>
        </div>

        {showKeyBox && (
          <div className="border-t border-[#E8E0D1] bg-[#FAF7F0] px-4 py-2.5 sm:px-6">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 text-xs">
              <label className="font-semibold text-[#161513]">Provider:</label>
              <select
                aria-label="BYOK LLM Provider"
                value={byokProvider}
                onChange={(e) => setByokProvider(e.target.value as typeof byokProvider)}
                className="rounded-lg border border-[#D4CAB7] bg-white px-2.5 py-1 text-xs font-medium text-[#161513]"
              >
                <option value="builtin">NodeWeaver Policy Grounder (Built-in)</option>
                <option value="openrouter_gpt4o">OpenRouter · GPT-4o Mini (BYOK)</option>
                <option value="openrouter_sonnet">OpenRouter · Claude 3.7 Sonnet (BYOK)</option>
              </select>
              <span className="font-semibold text-[#161513]">API Key (optional):</span>
              <input
                type="password"
                value={byokKey}
                onChange={(e) => setByokKey(e.target.value)}
                placeholder="sk-or-v1-... (leave blank for deterministic grounded policy mode)"
                className="min-w-[260px] flex-1 max-w-md rounded-lg border border-[#D4CAB7] bg-white px-3 py-1 font-code text-xs text-[#161513]"
              />
            </div>
          </div>
        )}
      </header>

      {/* Main 3-Column Architectural Workbench */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[310px_minmax(0,1fr)_350px] sm:p-6">
        {/* LEFT RAIL: Real Problem Intake + Fault Controls + History */}
        <section className="space-y-4">
          <div className="rounded-xl border border-[#DDD4C3] bg-[#FFFDF9] p-4 shadow-[0_2px_10px_rgba(22,21,19,0.04)] space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#5C574F] flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-[#161513]" />
                Problem Workbench
              </h2>
              <div className="inline-flex rounded-md border border-[#E5DEC9] bg-[#FAF7F0] p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setInputMode("scenarios")}
                  className={`rounded px-2 py-0.5 cursor-pointer ${
                    inputMode === "scenarios" ? "bg-[#161513] text-white" : "text-[#5C574F]"
                  }`}
                >
                  Scenarios
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode("custom");
                    setFaults((prev) => ({
                      simulateRateLimit429: false,
                      injectBrokenSchema: false,
                      forceHitlPause: false,
                      autoSelfHeal: true,
                      externalWebhookUrl: prev.externalWebhookUrl || "",
                    }));
                  }}
                  className={`rounded px-2 py-0.5 cursor-pointer ${
                    inputMode === "custom" ? "bg-[#161513] text-white" : "text-[#5C574F]"
                  }`}
                >
                  Architect Prompt
                </button>
              </div>
            </div>

            {inputMode === "scenarios" ? (
              <div className="space-y-2">
                {scenarios.map((sc, idx) => {
                  const active = selectedScenarioIdx === idx;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => handleSelectScenario(idx)}
                      className={`w-full rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                        active
                          ? "border-[#161513] bg-[#F5F1E8] shadow-xs"
                          : "border-[#E8E0D1] bg-white hover:border-[#CFC5B2]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-code text-[10px] font-bold uppercase text-[#0F766E]">
                          {sc.source.split("/")[0]}
                        </span>
                        <span className="font-code text-[10.5px] font-bold text-[#161513]">
                          ${sc.amountUsd.toFixed(0)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs font-bold text-[#161513]">{sc.title}</div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-[#5C574F]">{sc.problemStatement}</p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2.5">
                <label className="block text-xs font-semibold text-[#161513]">
                  Describe Any Automation Problem
                </label>
                <textarea
                  rows={4}
                  value={customPrompt}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setCustomPrompt(nextVal);
                    const dollarMatch = nextVal.match(/\$([0-9]+(?:\.[0-9]{1,2})?)/);
                    if (dollarMatch) {
                      setCustomAmountUsd(Number(dollarMatch[1]));
                    }
                  }}
                  className="w-full rounded-lg border border-[#D4CAB7] bg-white p-2.5 text-xs text-[#161513] focus:border-[#161513] focus:outline-none"
                />
                <div>
                  <label className="block text-[11px] font-semibold text-[#5C574F] mb-1">
                    Transaction / Claim Amount (USD)
                  </label>
                  <input
                    type="number"
                    value={customAmountUsd}
                    onChange={(e) => setCustomAmountUsd(Number(e.target.value || 0))}
                    className="w-full rounded-lg border border-[#D4CAB7] bg-white px-2.5 py-1.5 font-code text-xs text-[#161513]"
                  />
                </div>
              </div>
            )}

            {/* Interactive Fault & Resilience Controls */}
            <div className="rounded-lg border border-[#E5DEC9] bg-[#FAF7F0] p-3 space-y-2">
              <div className="font-code text-[10.5px] font-bold uppercase text-[#5C574F]">
                Fault Injection &amp; Recovery Lab
              </div>
              {[
                {
                  key: "simulateRateLimit429",
                  label: "Inject 429 Rate Limit (Warehouse A)",
                },
                {
                  key: "injectBrokenSchema",
                  label: "Inject Missing customer.phone Field",
                },
                {
                  key: "autoSelfHeal",
                  label: "Auto-Invoke Self-Healing Repair Agent",
                },
                {
                  key: "forceHitlPause",
                  label: "Force Human Intervention Hold",
                },
              ].map((ctrl) => (
                <label key={ctrl.key} className="flex items-center justify-between gap-2 text-xs text-[#161513] cursor-pointer">
                  <span>{ctrl.label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(faults[ctrl.key as keyof FaultInjectionConfig])}
                    onChange={(e) =>
                      setFaults((prev) => ({ ...prev, [ctrl.key]: e.target.checked }))
                    }
                    className="h-4 w-4 accent-[#0F766E] rounded cursor-pointer"
                  />
                </label>
              ))}

              <div className="pt-1">
                <label className="block text-[11px] font-semibold text-[#5C574F] mb-1">
                  Target Webhook URL (blank = live /api/webhook-echo)
                </label>
                <input
                  type="text"
                  value={faults.externalWebhookUrl || ""}
                  onChange={(e) => setFaults((p) => ({ ...p, externalWebhookUrl: e.target.value }))}
                  placeholder="/api/webhook-echo or https://..."
                  className="w-full rounded-md border border-[#D4CAB7] bg-white px-2.5 py-1 font-code text-[11px] text-[#161513]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleRunPipeline}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#161513] px-4 py-2.5 text-sm font-bold text-[#FFFDF9] shadow-xs hover:bg-[#2A2825] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {busyAction === "run" ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : inputMode === "custom" ? (
                <Wand2 className="h-4 w-4 text-[#10B981]" />
              ) : (
                <Play className="h-4 w-4 text-[#10B981]" />
              )}
              {busyAction === "run"
                ? "Running Agents + 3 Engines..."
                : inputMode === "custom"
                  ? "Synthesize & Run All 3"
                  : "Execute Agents & Visible Nodes"}
            </button>
          </div>

          {/* Execution Run Selector */}
          <div className="rounded-xl border border-[#DDD4C3] bg-[#FFFDF9] p-4 shadow-[0_2px_10px_rgba(22,21,19,0.04)] space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C574F]">
              Execution Timeline ({runs.length})
            </h3>
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {runs.map((r) => (
                <button
                  key={r.runId}
                  type="button"
                  onClick={() => {
                    setSelectedRunId(r.runId);
                    setSelectedNode(r.graphs.n8n.nodes[3] || r.graphs.n8n.nodes[0]);
                  }}
                  className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    activeRun?.runId === r.runId
                      ? "border-[#161513] bg-[#F5F1E8]"
                      : "border-[#E8E0D1] bg-white hover:bg-[#FAF7F0]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-bold text-[#161513]">{r.event.title}</span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 font-code text-[9.5px] font-bold uppercase ${
                        r.status === "pending_approval"
                          ? "bg-[#FFFBEB] text-[#B45309]"
                          : r.status === "blocked_by_shield" || r.status === "rejected"
                            ? "bg-[#FFF7ED] text-[#C2410C]"
                            : "bg-[#ECFDF5] text-[#0F766E]"
                      }`}
                    >
                      {r.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between font-code text-[10px] text-[#6E675C]">
                    <span>${r.event.amountUsd.toFixed(0)} · {r.repairedNodesCount} healed</span>
                    <span>{r.totalDurationMs}ms</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* CENTER STAGE: Visible Working AI Agents + Real Visible Tri-Engine Node Graphs */}
        <section className="space-y-4 min-w-0">
          {toastMsg && (
            <div className="rounded-xl border border-[#161513] bg-[#161513] px-4 py-2.5 text-xs font-semibold text-[#FFFDF9] shadow-sm flex items-center justify-between">
              <span>{toastMsg}</span>
              <button type="button" onClick={() => setToastMsg(null)} className="text-[#CFC5B2] hover:text-white cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {/* Active Problem Context + HITL Intervention Banner */}
          {activeRun && (
            <div className="rounded-xl border border-[#DDD4C3] bg-[#FFFDF9] p-4 shadow-[0_2px_10px_rgba(22,21,19,0.04)] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#161513] px-2 py-0.5 font-code text-[10px] font-bold uppercase text-white">
                      {activeRun.runId}
                    </span>
                    <span className="font-code text-xs text-[#5C574F]">
                      {activeRun.event.source} · Provider: {activeRun.triage.provider}
                    </span>
                  </div>
                  <h2 className="text-lg font-extrabold text-[#161513]">{activeRun.event.title}</h2>
                  <p className="text-xs text-[#5C574F] max-w-3xl">{activeRun.triage.summary}</p>
                </div>

                {activeRun.hitl.status === "pending" && (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#F59E0B] bg-[#FFFBEB] px-3 py-2">
                    <PauseCircle className="h-4 w-4 text-[#B45309]" />
                    <span className="text-xs font-bold text-[#78350F]">
                      Human Intervention Paused (${activeRun.hitl.amountUsd.toFixed(2)})
                    </span>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleHitlDecide(activeRun.runId, "approve")}
                      className="rounded-lg bg-[#0F766E] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#0D5F58] cursor-pointer"
                    >
                      Approve &amp; Resume
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleHitlDecide(activeRun.runId, "reject")}
                      className="rounded-lg border border-[#C2410C] bg-white px-2.5 py-1 text-xs font-bold text-[#C2410C] hover:bg-[#FFF7ED] cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>

              {/* Visible Working AI Agent Crew Timeline */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
                {activeRun.agents.map((agent) => (
                  <div
                    key={agent.agentId}
                    className={`rounded-lg border p-2.5 text-xs ${
                      agent.status === "repaired"
                        ? "border-[#99F6E4] bg-[#F0FDFA]"
                        : agent.status === "paused"
                          ? "border-[#FDE68A] bg-[#FFFBEB]"
                          : agent.status === "blocked"
                            ? "border-[#FED7AA] bg-[#FFF7ED]"
                            : "border-[#E5DEC9] bg-[#FAF7F0]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-[#161513] flex items-center gap-1.5">
                        {agent.status === "repaired" ? (
                          <Sparkles className="h-3.5 w-3.5 text-[#0D9488]" />
                        ) : agent.status === "paused" ? (
                          <PauseCircle className="h-3.5 w-3.5 text-[#B45309]" />
                        ) : agent.status === "blocked" ? (
                          <AlertOctagon className="h-3.5 w-3.5 text-[#C2410C]" />
                        ) : (
                          <Bot className="h-3.5 w-3.5 text-[#0F766E]" />
                        )}
                        {agent.agentName}
                      </span>
                      <span className="font-code text-[10px] text-[#5C574F]">{agent.durationMs}ms</span>
                    </div>
                    <div className="font-code text-[10px] text-[#5C574F] mt-0.5">{agent.roleTitle}</div>
                    <p className="mt-1.5 text-[11px] text-[#161513] line-clamp-3">{agent.reasoning}</p>
                    {agent.toolCalls[0] && (
                      <div className="mt-2 rounded border border-[#E5DEC9] bg-white px-2 py-1 font-code text-[10px] leading-tight text-[#0F766E] overflow-x-auto whitespace-nowrap">
                        {agent.toolCalls[0].tool}()
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Visible Real Interactive Node Graphs: n8n + Make.com + Zapier + HITL & Planned Tree */}
          {activeRun ? (
            <div className="space-y-4">
              {(engineFilter === "hitl_tree" || activeRun.hitl.status === "pending") && (
                <div className="rounded-2xl border border-[#DDD4C3] bg-[#FFFDF9] shadow-[0_2px_12px_rgba(22,21,19,0.05)] overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E0D1] bg-[#FAF7F0] px-4 py-2.5">
                    <div>
                      <h3 className="text-sm font-semibold text-[#161513]">
                        HITL Intervention &amp; Planned Execution Tree
                      </h3>
                      <p className="text-xs text-[#5C574F]">
                        Interactive role assignment, remediation checklist &amp; proof verification notes
                      </p>
                    </div>
                    <span className="rounded-full border border-[#D6CEBC] bg-white px-2.5 py-0.5 font-code text-[11px] font-semibold text-[#0F766E]">
                      {activeRun.hitl.status === "pending"
                        ? "HITL PAUSED · SIGN-OFF REQUIRED"
                        : "VERIFIED · AUTONOMOUS TREE"}
                    </span>
                  </div>
                  <div className="bg-white">
                    <ProjectWorkflowTree
                      theme="light"
                      clientName={activeRun.event.company || activeRun.event.customerName}
                      onboardedDate={`$${activeRun.event.amountUsd.toFixed(0)} · ${activeRun.runId.slice(-4)}`}
                      taskTitle={activeRun.event.title.slice(0, 34)}
                      notesTitle="Proof Digest"
                      notesUpdated={activeRun.status.replace(/_/g, " ")}
                      notesPreview={`HMAC: ${activeRun.shield.payloadHash.slice(0, 20)}... · ${activeRun.triage.summary}`}
                      subtasksHeading="Planned Recovery Steps"
                      subtaskTitle={
                        activeRun.hitl.status === "pending"
                          ? `Approve $${activeRun.hitl.amountUsd.toFixed(0)} HITL Gate`
                          : "Verify HTTP 200 & SHA-256 Proofs"
                      }
                      rolesPillLabel="Assigned Agents"
                      pmRoleTitle="Akash Jadon (HITL)"
                      pmRoleSubtitle="Human Intervention Approver"
                      uxRoleTitle="Self-Heal & Ops Agent"
                      uxRoleSubtitle="node:vm Repair & Webhook Dispatch"
                    />
                  </div>
                </div>
              )}

              {platformsToShow.map((platform) => (
                <EngineCanvas
                  key={`${activeRun.runId}-${platform}`}
                  graph={activeRun.graphs[platform]}
                  selectedNodeId={selectedNode?.id || null}
                  onSelectNode={setSelectedNode}
                  onDownloadJson={handleDownloadJson}
                  compact={platformsToShow.length === 1}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#D6CEBC] bg-[#FFFDF9] p-12 text-center text-sm text-[#5C574F]">
              Loading live tri-engine automation graphs...
            </div>
          )}

          {/* Live Eval Summary Strip when evaluated */}
          {evalReport && (
            <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-[#065F46]">
                {evalReport.failed === 0 ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4 text-[#C2410C]" />}
                Benchmark Eval Suite: {evalReport.passed}/{evalReport.total} cases passed ({evalReport.passRate}%)
              </div>
              <div className="flex items-center gap-2 font-code text-[11px] text-[#0F766E]">
                <Cpu className="h-3.5 w-3.5" />
                <ShieldAlert className="h-3.5 w-3.5" />
                Prompt Shield + HITL Caps + Self-Heal Verified
              </div>
            </div>
          )}
        </section>

        {/* RIGHT INSPECTOR PANEL */}
        <NodeInspectorPanel
          activeRun={activeRun}
          selectedNode={selectedNode}
          dlq={dlq}
          auditLog={auditLog}
          evalReport={evalReport}
          mcpOutput={mcpOutput}
          busyAction={busyAction}
          onHitlDecide={handleHitlDecide}
          onDlqReplay={handleDlqReplay}
          onRunEvals={handleRunEvals}
          onCallMcp={handleCallMcp}
        />
      </main>
    </div>
  );
}
