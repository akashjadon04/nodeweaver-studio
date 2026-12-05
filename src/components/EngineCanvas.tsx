"use client";

import React from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  GitBranch,
  PauseCircle,
  ShieldAlert,
  Sparkles,
  Wrench,
  Zap,
} from "lucide-react";
import type {
  AutomationPlatform,
  EngineBlueprintGraph,
  VisualNodeSpec,
} from "@/lib/types";

interface EngineCanvasProps {
  graph: EngineBlueprintGraph;
  selectedNodeId: string | null;
  onSelectNode: (node: VisualNodeSpec) => void;
  onDownloadJson: (platform: AutomationPlatform) => void;
  compact?: boolean;
}

const PLATFORM_META: Record<
  AutomationPlatform,
  { name: string; color: string; bgPill: string; borderTint: string; nativeTag: string }
> = {
  n8n: {
    name: "n8n Workflow Engine",
    color: "#EA4B71",
    bgPill: "bg-[#FFF1F4] text-[#BE123C] border-[#FECDD3]",
    borderTint: "border-[#FBCFE8]",
    nativeTag: "n8n-nodes-base + langchain",
  },
  make: {
    name: "Make.com Scenario",
    color: "#6D28D9",
    bgPill: "bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE]",
    borderTint: "border-[#DDD6FE]",
    nativeTag: "flow + BasicRouter + Break",
  },
  zapier: {
    name: "Zapier Zaps",
    color: "#C2410C",
    bgPill: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]",
    borderTint: "border-[#FED7AA]",
    nativeTag: "Trigger + Paths + Autoreplay",
  },
};

function statusStyles(status: VisualNodeSpec["status"]) {
  switch (status) {
    case "succeeded":
      return {
        ring: "border-[#0F766E] bg-[#ECFDF5]/95",
        badge: "bg-[#0F766E] text-white",
        label: "LIVE OK",
      };
    case "repaired":
      return {
        ring: "border-[#0D9488] bg-[#F0FDFA] ring-2 ring-[#0D9488]/25",
        badge: "bg-[#0D9488] text-white",
        label: "SELF-HEALED",
      };
    case "paused_hitl":
      return {
        ring: "border-[#D97706] bg-[#FFFBEB] ring-2 ring-[#F59E0B]/35",
        badge: "bg-[#B45309] text-white",
        label: "PAUSED (HITL)",
      };
    case "error_caught":
    case "blocked":
      return {
        ring: "border-[#C2410C] bg-[#FFF7ED] ring-2 ring-[#C2410C]/25",
        badge: "bg-[#C2410C] text-white",
        label: status === "blocked" ? "BLOCKED" : "CAUGHT ERR",
      };
    case "skipped":
      return {
        ring: "border-[#DDD4C3] bg-[#F9F6F0] opacity-75",
        badge: "bg-[#78716C] text-white",
        label: "HELD",
      };
    default:
      return {
        ring: "border-[#D6CEBC] bg-[#FFFDF9]",
        badge: "bg-[#161513] text-[#FFFDF9]",
        label: "ARMED",
      };
  }
}

function NodeIcon({ role }: { role: VisualNodeSpec["role"] }) {
  switch (role) {
    case "agent":
      return <Bot className="h-3.5 w-3.5" />;
    case "router":
      return <GitBranch className="h-3.5 w-3.5" />;
    case "hitl_gate":
      return <PauseCircle className="h-3.5 w-3.5" />;
    case "error_handler":
      return <Wrench className="h-3.5 w-3.5" />;
    case "condition":
      return <ShieldAlert className="h-3.5 w-3.5" />;
    default:
      return <Zap className="h-3.5 w-3.5" />;
  }
}

export function EngineCanvas({
  graph,
  selectedNodeId,
  onSelectNode,
  onDownloadJson,
  compact = false,
}: EngineCanvasProps) {
  const meta = PLATFORM_META[graph.platform];
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const cardW = 186;
  const cardH = 88;
  const vbWidth = 1096;
  const vbHeight = 290;

  return (
    <div className="rounded-xl border border-[#DDD4C3] bg-[#FFFDF9] shadow-[0_2px_10px_rgba(22,21,19,0.04)] overflow-hidden">
      {/* Platform Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E0D1] bg-[#FAF7F0] px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-bold uppercase tracking-wide"
            style={{
              borderColor: `${meta.color}40`,
              backgroundColor: `${meta.color}12`,
              color: meta.color,
            }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.color }} />
            {graph.platform.toUpperCase()}
          </span>
          <h3 className="text-sm font-semibold text-[#161513] truncate">{graph.workflowName}</h3>
          <span className="hidden sm:inline-block font-code text-[11px] text-[#6E675C]">
            {graph.triggerDescription}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {graph.webhookDispatch && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-code text-[11px] font-medium text-[#065F46]">
              <CheckCircle2 className="h-3 w-3" />
              POST {graph.webhookDispatch.httpStatus} · {graph.webhookDispatch.latencyMs}ms
            </span>
          )}
          <button
            type="button"
            onClick={() => onDownloadJson(graph.platform)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4CAB7] bg-white px-2.5 py-1 text-xs font-medium text-[#161513] hover:bg-[#F5F1E8] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#5C574F]" />
            Export {graph.platform === "make" ? "Blueprint" : "JSON"}
          </button>
        </div>
      </div>

      {/* Interactive Scrollable Node Canvas */}
      <div className="relative overflow-x-auto bg-[#FCF9F3] p-3">
        <div
          className="relative mx-auto"
          style={{ width: compact ? "100%" : `${vbWidth}px`, minWidth: "960px", height: `${vbHeight}px` }}
        >
          {/* Animated SVG Connector Layer */}
          <svg
            viewBox={`0 0 ${vbWidth} ${vbHeight}`}
            className="pointer-events-none absolute inset-0 h-full w-full"
            preserveAspectRatio="none"
          >
            <defs>
              <marker id={`arrow-ok-${graph.platform}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#0F766E" />
              </marker>
              <marker id={`arrow-err-${graph.platform}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#C2410C" />
              </marker>
              <marker id={`arrow-idle-${graph.platform}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 8 5 L 0 9 z" fill="#A89F91" />
              </marker>
            </defs>

            {graph.edges.map((edge) => {
              const src = nodeMap.get(edge.from);
              const dst = nodeMap.get(edge.to);
              if (!src || !dst) return null;

              const isErrorEdge = edge.kind === "error";
              const x1 = isErrorEdge ? src.x + cardW / 2 : src.x + cardW;
              const y1 = isErrorEdge ? src.y + cardH : src.y + cardH / 2;
              const x2 = isErrorEdge
                ? src.x < dst.x
                  ? dst.x
                  : dst.x + cardW
                : dst.x;
              const y2 = isErrorEdge ? dst.y + cardH / 2 : dst.y + cardH / 2;

              const d = isErrorEdge
                ? `M ${x1} ${y1} C ${x1} ${y2}, ${x1} ${y2}, ${x2} ${y2}`
                : `M ${x1} ${y1} C ${x1 + 20} ${y1}, ${x2 - 20} ${y2}, ${x2} ${y2}`;

              const stroke = isErrorEdge
                ? edge.active
                  ? "#C2410C"
                  : "#D4CBB8"
                : edge.active
                  ? "#0F766E"
                  : "#B5AC9D";
              const marker = isErrorEdge
                ? edge.active
                  ? `url(#arrow-err-${graph.platform})`
                  : `url(#arrow-idle-${graph.platform})`
                : edge.active
                  ? `url(#arrow-ok-${graph.platform})`
                  : `url(#arrow-idle-${graph.platform})`;

              return (
                <g key={edge.id}>
                  <path
                    d={d}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={edge.active ? 2.2 : 1.5}
                    className={edge.active ? "nw-flow-edge" : ""}
                    markerEnd={marker}
                  />
                  {edge.label && (
                    <text
                      x={(x1 + x2) / 2}
                      y={(y1 + y2) / 2 - 6}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="monospace"
                      fill={isErrorEdge ? "#9A3412" : "#5C574F"}
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Interactive Clickable Node Cards / Make Modules */}
          {graph.nodes.map((node) => {
            const st = statusStyles(node.status);
            const isSelected = selectedNodeId === node.id;
            const isMakeRouter = graph.platform === "make" && node.role === "router";

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => onSelectNode(node)}
                style={{ left: `${node.x}px`, top: `${node.y}px`, width: `${cardW}px`, height: `${cardH}px` }}
                className={`absolute flex flex-col justify-between text-left transition-all cursor-pointer p-2.5 border ${
                  graph.platform === "make"
                    ? isMakeRouter
                      ? "rounded-2xl border-dashed"
                      : "rounded-full px-4 text-center items-center"
                    : graph.platform === "zapier"
                      ? "rounded-md"
                      : "rounded-xl"
                } ${st.ring} ${
                  isSelected
                    ? "ring-2 ring-[#161513] shadow-md -translate-y-0.5"
                    : "hover:shadow-sm hover:-translate-y-0.5"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-code text-[9.5px] font-bold uppercase ${st.badge}`}>
                    <NodeIcon role={node.role} />
                    {st.label}
                  </span>
                  {node.status === "repaired" && (
                    <Sparkles className="h-3.5 w-3.5 text-[#0D9488] shrink-0" />
                  )}
                  {node.status === "error_caught" && (
                    <AlertTriangle className="h-3.5 w-3.5 text-[#C2410C] shrink-0" />
                  )}
                </div>

                <div className="min-w-0 w-full">
                  <div className="truncate text-[12px] font-bold text-[#161513] leading-tight">
                    {node.label}
                  </div>
                  <div className="truncate font-code text-[10px] text-[#5C574F] mt-0.5">
                    {node.nativeType}
                  </div>
                </div>

                <div className="flex w-full items-center justify-between gap-1 font-code text-[9.5px] text-[#6E675C]">
                  <span className="truncate">{node.retryPolicy || "standard"}</span>
                  {node.latencyMs > 0 && <span className="shrink-0 font-semibold">{node.latencyMs}ms</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
