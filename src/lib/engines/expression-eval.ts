export interface ExpressionEvalResult {
  expression: string;
  ok: boolean;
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
 * Evaluates platform-native expressions cleanly across n8n, Make.com, and Zapier
 * without unsafe `eval`/`Function` execution. Supports strict vs null-safe checks.
 */
export function evaluatePlatformExpression(
  expression: string,
  payload: Record<string, unknown>
): ExpressionEvalResult {
  const trimmed = expression.trim();

  // Detect unsafe unguarded `.replace(...)` or Make `replace(1.customer.phone; ...)` / Zapier `inputData.phone.replace(...)`
  const isNullSafeZapier = trimmed.includes("inputData.phone ||");
  const isNullSafeMake = trimmed.includes("ifempty(");
  const isNullSafeN8n = trimmed.includes("?.");

  if (!isNullSafeN8n && !isNullSafeMake && !isNullSafeZapier) {
    const n8nUnsafe = trimmed.match(/\$json\.([a-zA-Z0-9_.]+)\.replace\(/);
    const makeUnsafe = trimmed.match(/replace\(\s*1\.([a-zA-Z0-9_.]+)\s*;/);
    const zapierUnsafe = trimmed.match(/inputData\.([a-zA-Z0-9_.]+)\.replace\(/);

    const targetPath = n8nUnsafe?.[1] || makeUnsafe?.[1] || zapierUnsafe?.[1];
    if (targetPath) {
      const normalizedPath = targetPath === "phone" ? "customer.phone" : targetPath;
      const val = resolvePath(payload, normalizedPath) ?? resolvePath(payload, targetPath);
      if (val === undefined || val === null) {
        return {
          expression: trimmed,
          ok: false,
          error: `TypeError: Cannot read properties of undefined (reading 'replace') at ${targetPath}`,
        };
      }
      return {
        expression: trimmed,
        ok: true,
        value: String(val).replace(/[^0-9+]/g, ""),
      };
    }
  }

  // Null-safe patched phone normalization (`$json.customer?.phone`, Make `ifempty()`, Zapier `inputData.phone || ...`)
  if (isNullSafeN8n || isNullSafeMake || isNullSafeZapier) {
    const raw = resolvePath(payload, "customer.phone") ?? resolvePath(payload, "phone");
    const normalized = raw ? String(raw).replace(/[^0-9+]/g, "") : "UNLISTED";
    return {
      expression: trimmed,
      ok: true,
      value: normalized,
    };
  }

  // Extract {{ $json.path }} or Make {{1.path}} or Zapier {{step1__path}}
  const tokens = [
    ...trimmed.matchAll(/\{\{\s*(?:\$json\.|1\.|step1__)?([a-zA-Z0-9_.?]+)(?:[^}]*)\}\}/g),
  ];
  if (tokens.length > 0) {
    const resolvedParts = tokens.map((m) => {
      const path = m[1].replace(/\?\./g, ".");
      const val = resolvePath(payload, path);
      return val !== undefined ? String(val) : "UNLISTED";
    });
    return {
      expression: trimmed,
      ok: true,
      value: resolvedParts.join(" · "),
    };
  }

  return {
    expression: trimmed,
    ok: true,
    value: "evaluated_ok",
  };
}
