"use client";

import React, { useMemo } from "react";
import { CheckCircle2, Download, ShieldCheck } from "lucide-react";
import WorkflowBlueprint from "@/components/ui/interactive-workflow-blueprint";
import {
  engineGraphToWorkflowBlueprint,
  NODEWEAVER_CONNECTION_APPS,
} from "@/lib/engines/blueprint-adapter";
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
  { name: string; color: string; nativeTag: string }
> = {
  n8n: {
    name: "n8n Workflow Engine",
    color: "#EA4B71",
    nativeTag: "n8n-nodes-base + node:vm",
  },
  make: {
    name: "Make.com Scenario",
    color: "#6D28D9",
    nativeTag: "flow + BasicRouter + Break",
  },
  zapier: {
    name: "Zapier Zaps",
    color: "#C2410C",
    nativeTag: "Trigger + Paths + Code VM",
  },
};

export function EngineCanvas({
  graph,
  onSelectNode,
  onDownloadJson,
}: EngineCanvasProps) {
  const meta = PLATFORM_META[graph.platform];
  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const blueprintGraph = useMemo(() => engineGraphToWorkflowBlueprint(graph), [graph]);

  const verifiedCount = graph.nodes.filter((n) => Boolean(n.proof)).length;
  const succeededCount = graph.nodes.filter(
    (n) => n.status === "succeeded" || n.status === "repaired"
  ).length;

  return (
    <div className="rounded-2xl border border-[#DDD4C3] bg-[#FFFDF9] shadow-[0_2px_12px_rgba(22,21,19,0.05)] overflow-hidden">
      {/* Platform Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E0D1] bg-[#FAF7F0] px-4 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-bold uppercase tracking-wide shrink-0"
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
          <span className="hidden xl:inline-block font-code text-[11px] text-[#6E675C] truncate">
            {meta.nativeTag}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#D6CEBC] bg-white px-2.5 py-0.5 font-code text-[11px] font-semibold text-[#161513]">
            <ShieldCheck className="h-3 w-3 text-[#0F766E]" />
            {succeededCount}/{graph.nodes.length} Active · {verifiedCount} Proofs
          </span>
          {graph.webhookDispatch && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2.5 py-0.5 font-code text-[11px] font-medium text-[#065F46]">
              <CheckCircle2 className="h-3 w-3" />
              POST {graph.webhookDispatch.httpStatus} · {graph.webhookDispatch.latencyMs}ms
            </span>
          )}
          <button
            type="button"
            onClick={() => onDownloadJson(graph.platform)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D4CAB7] bg-white px-2.5 py-1 text-xs font-medium text-[#161513] hover:bg-[#F5F1E8] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-[#5C574F]" />
            Export {graph.platform === "make" ? "Blueprint" : "Native JSON"}
          </button>
        </div>
      </div>

      {/* Interactive React Flow Node Blueprint (@/components/ui/interactive-workflow-blueprint) */}
      <div className="p-2.5 bg-[#F8F5EE]">
        <WorkflowBlueprint
          key={`${graph.platform}-${graph.nodes.map((n) => `${n.id}:${n.status}:${n.latencyMs}`).join(",")}`}
          title={meta.name}
          subtitle={graph.triggerDescription}
          statusText={
            graph.webhookDispatch
              ? `Live HTTP ${graph.webhookDispatch.httpStatus} -> ${graph.webhookDispatch.targetUrl} · ${verifiedCount} SHA-256 proofs`
              : `${verifiedCount} SHA-256 node proofs verified`
          }
          initialGraph={blueprintGraph}
          apps={NODEWEAVER_CONNECTION_APPS}
          onNodeSelect={(wfNode) => {
            const matched = nodeMap.get(wfNode.id);
            if (matched) onSelectNode(matched);
          }}
        />
      </div>
    </div>
  );
}
