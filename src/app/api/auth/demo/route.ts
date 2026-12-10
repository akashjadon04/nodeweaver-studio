import { NextResponse } from "next/server";
import { hasDatabaseUrl } from "@/db";
import {
  DEMO_OPERATOR_EMAIL,
  DEMO_OPERATOR_PASSWORD,
  ensureDemoAccountExists,
  getAuth,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!hasDatabaseUrl()) {
    return NextResponse.json({ ok: false, error: "Database is not configured." }, { status: 503 });
  }
  try {
    await ensureDemoAccountExists();
    const auth = getAuth();
    const res = await auth.api.signInEmail({
      body: {
        email: DEMO_OPERATOR_EMAIL,
        password: DEMO_OPERATOR_PASSWORD,
      },
      headers: req.headers,
      asResponse: true,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Demo login failed" },
      { status: 500 }
    );
  }
}
