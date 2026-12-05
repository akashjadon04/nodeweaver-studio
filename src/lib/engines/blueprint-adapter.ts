import type { WorkflowApp, WorkflowGraph, WorkflowKind, WorkflowNode } from "@/components/ui/interactive-workflow-blueprint";
import type { EngineBlueprintGraph, VisualNodeSpec } from "@/lib/types";

const PLATFORM_LOGOS: Record<string, string> = {
  n8n: "https://cdn.simpleicons.org/n8n/EA4B71",
  make: "https://cdn.simpleicons.org/make/6D28D9",
  zapier: "https://cdn.simpleicons.org/zapier/FF4F00",
  shopify: "https://cdn.simpleicons.org/shopify/7AB55C",
  hubspot: "https://cdn.simpleicons.org/hubspot/FF7A59",
  stripe: "https://cdn.simpleicons.org/stripe/635BFF",
  slack:
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23E01E5A' d='M6 15a2 2 0 1 1-2-2h2v2zm1 0a2 2 0 1 1 4 0v5a2 2 0 1 1-4 0v-5z'/%3E%3Cpath fill='%2336C5F0' d='M9 6a2 2 0 1 1 2-2v2H9zm0 1a2 2 0 1 1 0 4H4a2 2 0 1 1 0-4h5z'/%3E%3Cpath fill='%232EB67D' d='M18 9a2 2 0 1 1 2 2h-2V9zm-1 0a2 2 0 1 1-4 0V4a2 2 0 1 1 4 0v5z'/%3E%3Cpath fill='%23ECB22E' d='M15 18a2 2 0 1 1-2 2v-2h2zm0-1a2 2 0 1 1 0-4h5a2 2 0 1 1 0 4h-5z'/%3E%3C/svg%3E",
};

function resolveNodeLogo(node: VisualNodeSpec): string {
  const hay = `${node.label} ${node.appName}`.toLowerCase();
  if (hay.includes("shopify")) return PLATFORM_LOGOS.shopify;
  if (hay.includes("hubspot")) return PLATFORM_LOGOS.hubspot;
  if (hay.includes("stripe")) return PLATFORM_LOGOS.stripe;
  if (hay.includes("slack")) return PLATFORM_LOGOS.slack;
  return PLATFORM_LOGOS[node.platform] || PLATFORM_LOGOS.n8n;
}

function mapRoleToKind(role: VisualNodeSpec["role"]): WorkflowKind {
  switch (role) {
    case "trigger":
      return "trigger";
    case "agent":
      return "agent";
    case "hitl_gate":
    case "error_handler":
      return "review";
    case "action":
      return "delivery";
    default:
      return "integration";
  }
}

function mapStatusToBadge(node: VisualNodeSpec): {
  statusLabel: string;
  statusTone: "live" | "healed" | "paused" | "blocked" | "idle";
} {
  switch (node.status) {
    case "succeeded":
      return {
        statusLabel: node.proof?.httpStatus
          ? `HTTP ${node.proof.httpStatus} · ${node.latencyMs}ms`
          : `LIVE OK · ${node.latencyMs}ms`,
        statusTone: "live",
      };
    case "repaired":
      return {
        statusLabel: `SELF-HEALED · ${node.latencyMs}ms`,
        statusTone: "healed",
      };
    case "paused_hitl":
      return { statusLabel: "HITL PAUSED", statusTone: "paused" };
    case "blocked":
    case "error_caught":
      return {
        statusLabel: node.status === "blocked" ? "BLOCKED" : "CAUGHT ERR",
        statusTone: "blocked",
      };
    case "skipped":
      return { statusLabel: "HELD / STANDBY", statusTone: "idle" };
    default:
      return { statusLabel: "ARMED", statusTone: "idle" };
  }
}

export function engineGraphToWorkflowBlueprint(graph: EngineBlueprintGraph): WorkflowGraph {
  const nodes: WorkflowNode[] = graph.nodes.map((node, index) => {
    const isErrorBranch = node.role === "error_handler";
    const col = isErrorBranch ? 2 : index;
    const rowY = isErrorBranch ? 235 : index % 2 === 0 ? 35 : 115;
    const { statusLabel, statusTone } = mapStatusToBadge(node);

    return {
      id: node.id,
      type: "blueprint",
      position: { x: 24 + col * 245, y: rowY },
      data: {
        label: node.label,
        detail:
          node.errorMessage ||
          node.patchDiff?.reason ||
          node.retryPolicy ||
          node.nativeType,
        kind: mapRoleToKind(node.role),
        tool: `${node.platform.toUpperCase()} · ${node.appName}`,
        logo: resolveNodeLogo(node),
        statusLabel,
        statusTone,
        httpStatus: node.proof?.httpStatus,
        latencyMs: node.latencyMs,
        proofHash: node.proof?.hmacDigest?.slice(0, 12),
      },
    };
  });

  const edges = graph.edges.map((e) => ({
    id: e.id,
    source: e.from,
    target: e.to,
    type: "blueprint" as const,
  }));

  return { nodes, edges };
}

export const NODEWEAVER_CONNECTION_APPS: WorkflowApp[] = [
  {
    id: "n8n",
    name: "n8n",
    logo: PLATFORM_LOGOS.n8n,
    actions: [
      { label: "Webhook Trigger", detail: "Ingest Shopify / HubSpot / Stripe webhooks.", kind: "trigger", tool: "n8n Webhook" },
      { label: "Shield + AI Agent", detail: "Prompt injection scan & grounded triage.", kind: "agent", tool: "n8n LangChain" },
      { label: "Error Trigger Repair", detail: "Catch null schema & auto-patch node code.", kind: "review", tool: "n8n ErrorTrigger" },
    ],
  },
  {
    id: "make",
    name: "Make.com",
    logo: PLATFORM_LOGOS.make,
    actions: [
      { label: "BasicRouter + Filter", detail: "Route orders cleanly across fulfillment caps.", kind: "integration", tool: "Make Router" },
      { label: "Break 3x Backoff", detail: "Retry 429 throttles with Warehouse B failover.", kind: "review", tool: "Make Break" },
    ],
  },
  {
    id: "zapier",
    name: "Zapier",
    logo: PLATFORM_LOGOS.zapier,
    actions: [
      { label: "Code by Zapier (VM)", detail: "Run safe phone & SKU transforms in JS sandbox.", kind: "integration", tool: "Zapier Code" },
      { label: "Autoreplay + Slack", detail: "Alert #ops-alerts with signed HTTP proof.", kind: "delivery", tool: "Zapier Slack" },
    ],
  },
  {
    id: "hubspot",
    name: "HubSpot",
    logo: PLATFORM_LOGOS.hubspot,
    actions: [
      { label: "Upsert Deal & Owner", detail: "Sync qualified VIP / wholesale order stage.", kind: "delivery", tool: "HubSpot CRM" },
    ],
  },
  {
    id: "slack",
    name: "Slack HITL",
    logo: PLATFORM_LOGOS.slack,
    actions: [
      { label: "Human Sign-off Gate", detail: "Pause refunds >= $100 until operator approves.", kind: "review", tool: "Slack HITL" },
    ],
  },
];
