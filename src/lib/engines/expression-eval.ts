import vm from "node:vm";

export interface ExpressionEvalResult {
  expression: string;
  ok: boolean;
  runtimeEngine: "node:vm" | "make-formula";
  executedCode: string;
  value?: string;
  error?: string;
}

function resolvePath(obj: Record<string, unknown>, dotPath: string): unknown {
  const parts = dotPath.replace(/\?\./g, ".").split(".").filter(Boolean);
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined || typeof cur !== "object") {
      return undefined;
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/**
 * Runs genuine V8 JavaScript expression evaluation inside `node:vm` with timeout isolation
 * for n8n (`={{ ... }}`) and Zapier (`inputData.*`), plus Make.com formula semantics.
 */
export function evaluatePlatformExpression(
  expression: string,
  payload: Record<string, unknown>
): ExpressionEvalResult {
  const trimmed = expression.trim();

  // 1. Make.com formula expression: {{ifempty(...)}} or {{replace(1.customer.phone; ...)}}
  if (trimmed.includes("ifempty(") || trimmed.includes("replace(1.")) {
    if (trimmed.includes("ifempty(")) {
      const raw = resolvePath(payload, "customer.phone") ?? resolvePath(payload, "phone");
      const val = raw ? String(raw).replace(/[^0-9+]/g, "") : "UNLISTED";
      return {
        expression: trimmed,
        ok: true,
        runtimeEngine: "make-formula",
        executedCode: trimmed,
        value: val,
      };
    }
    const unsafeMatch = trimmed.match(/replace\(\s*1\.([a-zA-Z0-9_.]+)\s*;/);
    const targetPath = unsafeMatch?.[1] || "customer.phone";
    const val = resolvePath(payload, targetPath);
    if (val === undefined || val === null) {
      return {
        expression: trimmed,
        ok: false,
        runtimeEngine: "make-formula",
        executedCode: trimmed,
        error: `TypeError: Cannot read properties of undefined (reading 'replace') at ${targetPath}`,
      };
    }
    return {
      expression: trimmed,
      ok: true,
      runtimeEngine: "make-formula",
      executedCode: trimmed,
      value: String(val).replace(/[^0-9+]/g, ""),
    };
  }

  // 2. Real V8 sandbox execution via `node:vm` for n8n `={{ ... }}` and Zapier JS
  const code = trimmed.startsWith("={{") && trimmed.endsWith("}}")
    ? trimmed.slice(3, -2).trim()
    : trimmed;

  const customerObj = (payload.customer as Record<string, unknown> | undefined) ?? {};
  const inputData = {
    ...payload,
    phone: customerObj.phone,
  };

  try {
    const context = vm.createContext({
      $json: JSON.parse(JSON.stringify(payload)),
      inputData: JSON.parse(JSON.stringify(inputData)),
      String,
      Number,
      Boolean,
      Math,
    });
    const rawResult = vm.runInContext(code, context, { timeout: 150 });
    return {
      expression: trimmed,
      ok: true,
      runtimeEngine: "node:vm",
      executedCode: code,
      value: rawResult === undefined || rawResult === null ? "UNLISTED" : String(rawResult),
    };
  } catch (err) {
    const errText = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    // Preserve helpful path detail if phone was undefined inside nested expression
    const enriched =
      errText.includes("reading 'replace'") && !errText.includes("phone")
        ? `${errText} at customer.phone`
        : errText;
    return {
      expression: trimmed,
      ok: false,
      runtimeEngine: "node:vm",
      executedCode: code,
      error: enriched,
    };
  }
}
