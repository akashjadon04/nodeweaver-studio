"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FileCheck2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Workflow,
  XCircle,
} from "lucide-react";
import type {
  AuditLogEntry,
  AutomationPlatform,
  DlqEntry,
  EvalCaseResult,
  IncomingEventPayload,
  PipelineRunRecord,
} from "@/lib/types";

type ActiveTab = "orchestrator" | "hitl" | "dlq" | "mcp" | "evals" | "runbook";

interface DashboardState {
  scenarios: IncomingEventPayload[];
  runs: PipelineRunRecord[];
  dlq: DlqEntry[];
  auditLog: AuditLogEntry[];
  spendUsedUsd: number;
  dailySpendCapUsd: number;
  paused: boolean;
}

interface EvalReport {
  total: number;
  passed: number;
  failed: number;
  passRate: number;
  results: EvalCaseResult[];
  ranAt: string;
}

const STATUS_STYLE: Record<string, string> = {
  completed: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  succeeded: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  pending_approval: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  skipped_hitl: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  blocked_by_shield: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  blocked: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  dlq_captured: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  dlq_failed: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  rejected: "border-slate-500/40 bg-slate-500/15 text-slate-300",
};

export default function RelayFlowConsole() {
  const [data, setData] = useState<DashboardState | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>("orchestrator");
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [selectedPlatformJson, setSelectedPlatformJson] = useState<AutomationPlatform>("n8n");
  const [selectedScenarioIdx, setSelectedScenarioIdx] = useState<number>(0);
  const [customSubject, setCustomSubject] = useState<string>("");
  const [customBody, setCustomBody] = useState<string>("");
  const [customAmount, setCustomAmount] = useState<string>("68.5");
  const [running, setRunning] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [evalReport, setEvalReport] = useState<EvalReport | null>(null);
  const [mcpOutput, setMcpOutput] = useState<string>("");
  const [mcpScopeMode, setMcpScopeMode] = useState<"full" | "readonly">("full");

  const loadState = useCallback(async () => {
    const res = await fetch("/api/pipeline", { cache: "no-store" });
    const json = (await res.json()) as DashboardState;
    setData(json);
    if (json.runs.length > 0 && !selectedRunId) {
      setSelectedRunId(json.runs[0].runId);
    }
    if (json.scenarios.length > 0 && !customSubject) {
      const s = json.scenarios[0];
      setCustomSubject(s.subject);
      setCustomBody(s.body);
      setCustomAmount(String(s.amountUsd));
    }
  }, [selectedRunId, customSubject]);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleSelectScenario = (idx: number) => {
    setSelectedScenarioIdx(idx);
    const s = data?.scenarios[idx];
    if (s) {
      setCustomSubject(s.subject);
      setCustomBody(s.body);
      setCustomAmount(String(s.amountUsd));
    }
  };

  const handleRunScenario = async (idx?: number) => {
    if (!data) return;
    setRunning(true);
    setErrorBanner(null);
    try {
      const targetIdx = idx ?? selectedScenarioIdx;
      const base = data.scenarios[targetIdx] || data.scenarios[0];
      const useCustom = idx === undefined;
      const payload: IncomingEventPayload = {
        ...base,
        id: `evt_${Date.now().toString(36)}`,
        subject: useCustom && customSubject ? customSubject : base.subject,
        body: useCustom && customBody ? customBody : base.body,
        amountUsd: useCustom ? Number(customAmount || 0) : base.amountUsd,
      };
      const res = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: payload, allowRemoteLlm: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorBanner(json.error || "Pipeline request failed");
      } else if (json.run) {
        setSelectedRunId(json.run.runId);
        await loadState();
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Network error");
    } finally {
      setRunning(false);
    }
  };

  const handleHitlDecision = async (runId: string, decision: "approve" | "reject") => {
    setBusyAction(`${runId}-${decision}`);
    try {
      const res = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "hitl_decide", runId, decision }),
      });
      if (res.ok) {
        await loadState();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleDlqReplay = async (dlqId: string) => {
    setBusyAction(dlqId);
    try {
      const res = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dlq_replay", dlqId }),
      });
      if (res.ok) {
        await loadState();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleKillSwitch = async () => {
    if (!data) return;
    setBusyAction("kill-switch");
    try {
      await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "kill_switch", paused: !data.paused }),
      });
      await loadState();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunEvals = async () => {
    setBusyAction("evals");
    try {
      const res = await fetch("/api/evals", { method: "POST" });
      const json = (await res.json()) as EvalReport;
      setEvalReport(json);
      await loadState();
    } finally {
      setBusyAction(null);
    }
  };

  const handleCallMcp = async (method: string, params?: Record<string, unknown>) => {
    setBusyAction("mcp");
    try {
      const scopes =
        mcpScopeMode === "full"
          ? "read:runs,dispatch:automation,read:audit,refund:execute"
          : "read:runs";
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-mcp-scopes": scopes,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params }),
      });
      const json = await res.json();
      setMcpOutput(JSON.stringify(json, null, 2));
      await loadState();
    } finally {
      setBusyAction(null);
    }
  };

  const downloadJson = (filename: string, obj: unknown) => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeRun =
    data?.runs.find((r) => r.runId === selectedRunId) || data?.runs[0] || null;
  const pendingHitlRuns = data?.runs.filter((r) => r.status === "pending_approval") || [];
  const openDlq = data?.dlq.filter((d) => d.status === "open") || [];
  const activeArtifact = activeRun?.dispatches.find(
    (d) => d.platform === selectedPlatformJson
  );

  return (
    <div className="min-h-screen bg-[#060a12] text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#080d17]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              <Workflow className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  RelayFlow AI
                </h1>
                <span className="rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-300">
                  by Akash Jadon
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Multi-Agent ClientOps · Real n8n + Make.com + Zapier Dispatcher &amp; Scoped MCP
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 font-mono text-slate-300">
              Spend: <span className="text-emerald-400">${(data?.spendUsedUsd ?? 0).toFixed(4)}</span> / ${data?.dailySpendCapUsd ?? 25}
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-slate-300">
              Engines: <span className="font-semibold text-emerald-300">n8n · Make · Zapier</span>
            </div>
            <button
              type="button"
              onClick={handleToggleKillSwitch}
              disabled={busyAction === "kill-switch"}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold transition ${
                data?.paused
                  ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                  : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              {data?.paused ? "KILL SWITCH ON (Paused)" : "Pipelines Armed"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {/* Plain English Explanation Banner */}
        <section className="rounded-xl border border-slate-800/90 bg-gradient-to-r from-slate-900/90 via-[#0d1526] to-slate-900/90 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                What This System Solves in Plain English
              </div>
              <p className="text-sm text-slate-200 leading-relaxed">
                For Shopify brands and digital agencies: every incoming refund claim, failed invoice, or B2B lead passes through{" "}
                <strong className="text-white">5 AI Agents</strong> (Prompt-Injection Shield → Grounded Evidence Verifier → Cost Router → Human Approval Gate) before compiling &amp; firing real webhooks across{" "}
                <strong className="text-cyan-300">n8n</strong>, <strong className="text-violet-300">Make.com</strong>, and{" "}
                <strong className="text-orange-300">Zapier</strong>.
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <a
                href="https://akashworks.online"
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500"
              >
                akashworks.online
              </a>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("evals");
                  void handleRunEvals();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                Run 8 Reliability Evals
              </button>
            </div>
          </div>
        </section>

        {errorBanner && (
          <div className="flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner(null)} className="text-xs underline">
              Dismiss
            </button>
          </div>
        )}

        {/* Navigation Tabs */}
        <nav className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
          {(
            [
              ["orchestrator", "Orchestrator & Multi-Engine Runs"],
              ["hitl", `HITL Approvals (${pendingHitlRuns.length})`],
              ["dlq", `Dead-Letter Queue (${openDlq.length})`],
              ["mcp", "Scoped MCP & Audit Ledger"],
              ["evals", "Eval Suite"],
              ["runbook", "Operator Runbook"],
            ] as Array<[ActiveTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                activeTab === id
                  ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/50"
                  : "bg-slate-900/70 text-slate-400 border border-slate-800 hover:text-slate-200"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* TAB 1: ORCHESTRATOR */}
        {activeTab === "orchestrator" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left column: Event Trigger & Run History */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-xl border border-slate-800 bg-[#0b111e] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">1. Trigger Incoming Webhook</h2>
                  <span className="text-[11px] text-slate-400">5 real scenarios</span>
                </div>

                <div className="grid grid-cols-1 gap-1.5">
                  {data?.scenarios.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectScenario(idx)}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                        selectedScenarioIdx === idx
                          ? "border-cyan-500/60 bg-cyan-500/10 text-cyan-100"
                          : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <span className="font-medium truncate pr-2">{s.subject}</span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400">
                        ${s.amountUsd}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="space-y-2 pt-1">
                  <label className="block text-[11px] font-medium text-slate-400">
                    Event Subject
                  </label>
                  <input
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <label className="block text-[11px] font-medium text-slate-400">
                        Payload Body
                      </label>
                      <textarea
                        rows={3}
                        value={customBody}
                        onChange={(e) => setCustomBody(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400">
                        Amount ($)
                      </label>
                      <input
                        type="number"
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
                      />
                      <p className="mt-1 text-[10px] text-slate-500">
                        &ge; $100 pauses in HITL
                      </p>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={running}
                  onClick={() => void handleRunScenario()}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 py-2.5 text-xs font-bold text-white hover:bg-cyan-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {running
                    ? "Running 5 Agents & Compiling n8n/Make/Zapier..."
                    : "Execute 5-Agent + 3-Engine Pipeline"}
                </button>
              </div>

              {/* Execution History */}
              <div className="rounded-xl border border-slate-800 bg-[#0b111e] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Recent Executions</h2>
                  <button
                    type="button"
                    onClick={() => void loadState()}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
                  >
                    <RefreshCw className="h-3 w-3" /> Refresh
                  </button>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {data?.runs.map((run) => (
                    <button
                      key={run.runId}
                      type="button"
                      onClick={() => setSelectedRunId(run.runId)}
                      className={`w-full rounded-lg border p-2.5 text-left transition ${
                        activeRun?.runId === run.runId
                          ? "border-emerald-500/60 bg-emerald-500/10"
                          : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-slate-100">
                          {run.event.subject}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            STATUS_STYLE[run.status] || "border-slate-700 text-slate-300"
                          }`}
                        >
                          {run.status.replace(/_/g, " ")}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                        <span>{run.triage.provider}</span>
                        <span className="font-mono">{run.totalDurationMs}ms</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right column: Active Run Inspector */}
            <div className="space-y-4 lg:col-span-7">
              {activeRun ? (
                <>
                  {/* 5 Agent Stages Trace */}
                  <div className="rounded-xl border border-slate-800 bg-[#0b111e] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                      <div>
                        <span className="font-mono text-[11px] text-slate-400">
                          {activeRun.runId}
                        </span>
                        <h3 className="text-sm font-bold text-white">
                          {activeRun.event.subject}
                        </h3>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs font-bold uppercase ${
                          STATUS_STYLE[activeRun.status] || ""
                        }`}
                      >
                        {activeRun.status.replace(/_/g, " ")}
                      </span>
                    </div>

                    {/* Stage Cards */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {/* Shield */}
                      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="flex items-center gap-1.5 text-slate-200">
                            {activeRun.shield.passed ? (
                              <ShieldCheck className="h-4 w-4 text-emerald-400" />
                            ) : (
                              <ShieldAlert className="h-4 w-4 text-rose-400" />
                            )}
                            1. Shield &amp; PII Agent
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            Risk {activeRun.shield.riskScore}/100
                          </span>
                        </div>
                        <p className="text-xs text-slate-300">
                          {activeRun.shield.passed
                            ? `Clean payload · Masked PII: ${activeRun.shield.piiFieldsMasked.join(", ") || "none"}`
                            : `BLOCKED Threats: ${activeRun.shield.threatsDetected.join(", ")}`}
                        </p>
                      </div>

                      {/* Model Cost Router */}
                      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="flex items-center gap-1.5 text-slate-200">
                            <Cpu className="h-4 w-4 text-cyan-400" />
                            2. Model &amp; Spend Router
                          </span>
                          <span className="font-mono text-[11px] text-emerald-400">
                            ${activeRun.modelRoute.estimatedCostUsd.toFixed(4)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 truncate">
                          {activeRun.modelRoute.selectedModel} ({activeRun.modelRoute.stepsUsed}/{activeRun.modelRoute.maxSteps} steps)
                        </p>
                      </div>
                    </div>

                    {/* Evidence Grounding */}
                    <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-white">
                          3. Grounded Policy Agent ({activeRun.triage.provider} · {activeRun.triage.mode})
                        </span>
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                          {activeRun.triage.evidenceQuotes.length} Verified Quote(s) · Hallucination Guard ON
                        </span>
                      </div>
                      <p className="text-xs text-slate-200">{activeRun.triage.summary}</p>
                      <div className="space-y-1">
                        {activeRun.triage.evidenceQuotes.map((q, i) => (
                          <div
                            key={i}
                            className="rounded border border-slate-800 bg-slate-950/80 px-2.5 py-1.5 text-[11px] text-slate-300"
                          >
                            <span className="font-semibold text-cyan-300">Evidence Quote:</span> &ldquo;{q.quote}&rdquo;
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* HITL Gate Status */}
                    {activeRun.status === "pending_approval" && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                        <div className="text-xs text-amber-200">
                          <span className="font-bold">4. HITL Approval Required:</span>{" "}
                          {activeRun.hitl.reason}
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => void handleHitlDecision(activeRun.runId, "approve")}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                          >
                            Approve &amp; Dispatch
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleHitlDecision(activeRun.runId, "reject")}
                            className="rounded-lg border border-rose-500/50 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Side-by-Side n8n / Make.com / Zapier Engines */}
                  <div className="rounded-xl border border-slate-800 bg-[#0b111e] p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-white">
                        5. Multi-Engine Dispatch Results (n8n + Make.com + Zapier)
                      </h3>
                      <span className="text-[11px] text-slate-400">
                        Schema-validated &amp; executed side-by-side
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      {activeRun.dispatches.map((d) => (
                        <div
                          key={d.platform}
                          className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold uppercase text-white">
                              {d.platform === "make" ? "Make.com" : d.platform}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                STATUS_STYLE[d.status] || ""
                              }`}
                            >
                              HTTP {d.httpStatus}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {d.nodeCount} nodes · Schema {d.schemaValid ? "VALID" : "INVALID"} · {d.latencyMs}ms
                          </div>
                          <div className="space-y-1">
                            {d.executedSteps.map((st) => (
                              <div
                                key={st.stepId}
                                className="flex items-center gap-1.5 text-[11px] text-slate-300"
                              >
                                {st.status === "ok" ? (
                                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                                ) : st.status === "skipped" ? (
                                  <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" />
                                ) : (
                                  <XCircle className="h-3 w-3 shrink-0 text-rose-400" />
                                )}
                                <span className="truncate">{st.name}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Inspect / Export Compiled Workflow JSON */}
                    <div className="space-y-2 border-t border-slate-800 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex gap-1.5">
                          {(["n8n", "make", "zapier"] as AutomationPlatform[]).map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setSelectedPlatformJson(p)}
                              className={`rounded-md px-2.5 py-1 text-xs font-semibold uppercase ${
                                selectedPlatformJson === p
                                  ? "bg-slate-700 text-white"
                                  : "bg-slate-900 text-slate-400 hover:text-slate-200"
                              }`}
                            >
                              {p === "make" ? "Make.com Blueprint" : p === "n8n" ? "n8n Workflow" : "Zapier Spec"}
                            </button>
                          ))}
                        </div>
                        {activeArtifact && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadJson(
                                `relayflow-${selectedPlatformJson}-${activeRun.scenarioId}.json`,
                                activeArtifact.artifactJson
                              )
                            }
                            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                          >
                            <Download className="h-3.5 w-3.5" /> Download Importable JSON
                          </button>
                        )}
                      </div>
                      <pre className="max-h-60 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
                        {activeArtifact
                          ? JSON.stringify(activeArtifact.artifactJson, null, 2)
                          : "Select an engine above"}
                      </pre>
                    </div>
                  </div>
                </>
              ) : (
                <div className="rounded-xl border border-slate-800 bg-[#0b111e] p-8 text-center text-sm text-slate-400">
                  Loading orchestration state...
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: HITL APPROVALS */}
        {activeTab === "hitl" && (
          <section className="rounded-xl border border-slate-800 bg-[#0b111e] p-5 space-y-4">
            <h2 className="text-base font-bold text-white">
              Human-in-the-Loop Financial &amp; Outbound Approval Queue
            </h2>
            {pendingHitlRuns.length === 0 ? (
              <p className="text-sm text-slate-400">
                No pending approvals right now. Run Scenario 2 ($640 Wholesale Freight Claim) in Orchestrator to trigger HITL pause.
              </p>
            ) : (
              <div className="space-y-3">
                {pendingHitlRuns.map((run) => (
                  <div
                    key={run.runId}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
                        <AlertTriangle className="h-4 w-4" />
                        {run.hitl.policyRule} · ${run.event.amountUsd.toFixed(2)}
                      </div>
                      <h3 className="text-sm font-bold text-white">{run.event.subject}</h3>
                      <p className="text-xs text-slate-300">{run.triage.summary}</p>
                      <p className="text-[11px] text-slate-400">
                        Draft Reply: &ldquo;{run.triage.draftCustomerReply}&rdquo;
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busyAction === `${run.runId}-approve`}
                        onClick={() => void handleHitlDecision(run.runId, "approve")}
                        className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                      >
                        Approve &amp; Dispatch All Engines
                      </button>
                      <button
                        type="button"
                        disabled={busyAction === `${run.runId}-reject`}
                        onClick={() => void handleHitlDecision(run.runId, "reject")}
                        className="rounded-lg border border-rose-500/50 bg-rose-500/15 px-4 py-2 text-xs font-semibold text-rose-200"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: DLQ RECOVERY */}
        {activeTab === "dlq" && (
          <section className="rounded-xl border border-slate-800 bg-[#0b111e] p-5 space-y-4">
            <h2 className="text-base font-bold text-white">
              Dead-Letter Queue (Make builtin:Break + n8n ErrorTrigger Capture)
            </h2>
            {!data?.dlq.length ? (
              <p className="text-sm text-slate-400">
                No dead-letter events yet. Run Scenario 5 (Stripe Dunning 503 Resilience Test) to trigger DLQ capture and replay.
              </p>
            ) : (
              <div className="space-y-3">
                {data.dlq.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-bold">
                        <span className="uppercase text-cyan-300">{item.platform}</span>
                        <span className="font-mono text-rose-300">HTTP {item.errorCode}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            item.status === "replayed_ok"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-orange-500/20 text-orange-300"
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{item.errorMessage}</p>
                    </div>
                    {item.status === "open" && (
                      <button
                        type="button"
                        disabled={busyAction === item.id}
                        onClick={() => void handleDlqReplay(item.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-cyan-500"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Replay Event Now
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: MCP & HMAC AUDIT LOG */}
        {activeTab === "mcp" && (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-800 bg-[#0b111e] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Terminal className="h-4 w-4 text-cyan-400" /> Live JSON-RPC 2.0 MCP Tester (`/api/mcp`)
                </h2>
                <select
                  value={mcpScopeMode}
                  onChange={(e) => setMcpScopeMode(e.target.value as "full" | "readonly")}
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                >
                  <option value="full">Caller Scopes: full (w/o HITL token)</option>
                  <option value="readonly">Caller Scopes: read:runs only</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleCallMcp("tools/list")}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700"
                >
                  tools/list
                </button>
                <button
                  type="button"
                  onClick={() => void handleCallMcp("tools/call", { name: "list_clientops_runs", arguments: { limit: 3 } })}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold hover:bg-slate-700"
                >
                  call: list_clientops_runs
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCallMcp("tools/call", {
                      name: "execute_high_value_refund",
                      arguments: { orderId: "SHP-90244", amountUsd: 640 },
                    })
                  }
                  className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200"
                >
                  Test Unapproved Refund Guardrail
                </button>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-cyan-200">
                {mcpOutput || "Click any MCP action above to execute live JSON-RPC against /api/mcp."}
              </pre>
            </section>

            <section className="rounded-xl border border-slate-800 bg-[#0b111e] p-4 space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white">
                <Activity className="h-4 w-4 text-emerald-400" /> Chained SHA-256 HMAC Audit Ledger
              </h2>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {data?.auditLog.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{entry.action}</span>
                      <span className="font-mono text-[10px] text-cyan-300">{entry.scope}</span>
                    </div>
                    <p className="text-[11px] text-slate-300">{entry.detail}</p>
                    <div className="font-mono text-[10px] text-slate-500 truncate">
                      HMAC: {entry.hmacSignature}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 5: EVALS */}
        {activeTab === "evals" && (
          <section className="rounded-xl border border-slate-800 bg-[#0b111e] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  Automated Reliability, Injection &amp; Engine Compliance Evals
                </h2>
                <p className="text-xs text-slate-400">
                  Verifies Prompt Shield, PII redaction, quote grounding, HITL approvals, 3-engine schema validity, DLQ replay &amp; MCP RBAC.
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction === "evals"}
                onClick={() => void handleRunEvals()}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
              >
                {busyAction === "evals" ? "Running Evals..." : "Run Eval Benchmark Now"}
              </button>
            </div>
            {evalReport && (
              <div className="space-y-3">
                <div className="flex gap-4 text-sm font-bold">
                  <span className="text-emerald-400">
                    Passed: {evalReport.passed}/{evalReport.total} ({evalReport.passRate}%)
                  </span>
                  <span className="text-slate-400 font-normal text-xs self-center">
                    Ran at {evalReport.ranAt}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {evalReport.results.map((r) => (
                    <div
                      key={r.id}
                      className={`rounded-lg border p-3 text-xs space-y-1 ${
                        r.passed
                          ? "border-emerald-500/30 bg-emerald-500/5"
                          : "border-rose-500/40 bg-rose-500/10"
                      }`}
                    >
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-white">{r.name}</span>
                        <span className={r.passed ? "text-emerald-400" : "text-rose-400"}>
                          {r.passed ? "PASS" : "FAIL"}
                        </span>
                      </div>
                      <div className="text-slate-400">Expected: {r.expected}</div>
                      <div className="font-mono text-[11px] text-slate-300">Actual: {r.actual}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 6: OPERATOR RUNBOOK */}
        {activeTab === "runbook" && (
          <section className="rounded-xl border border-slate-800 bg-[#0b111e] p-5 space-y-4 text-xs leading-relaxed text-slate-300">
            <h2 className="text-base font-bold text-white">
              Agent &amp; Automation Operator Runbook (RelayFlow AI)
            </h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4 space-y-2">
                <h3 className="font-bold text-emerald-300">What Agents Can Do Autonomously</h3>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Validate incoming webhooks, strip PII, and reject prompt-injection attacks.</li>
                  <li>Extract quote-grounded policy classifications without inventing promises.</li>
                  <li>Compile &amp; dispatch B2B CRM leads and refunds strictly under <strong>$100.00</strong> across n8n, Make.com, and Zapier.</li>
                </ul>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4 space-y-2">
                <h3 className="font-bold text-amber-300">What Requires Human Approval / Kill Switch</h3>
                <ul className="list-disc pl-4 space-y-1">
                  <li>Any refund or credit <strong>&ge; $100.00</strong> pauses automatically in the HITL Queue.</li>
                  <li>MCP <code>execute_high_value_refund</code> rejects calls lacking <code>refund:execute</code> scope or valid approval tokens.</li>
                  <li>Header <strong>Kill Switch</strong> immediately halts all automated dispatches across all 3 engines (HTTP 423).</li>
                </ul>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
