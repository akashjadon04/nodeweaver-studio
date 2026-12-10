import { NextResponse } from "next/server";
import { hasDatabaseUrl } from "@/db";
import { getAuth, getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ ok: true, signedIn: false, user: null, databaseConfigured: hasDatabaseUrl() });
  }
  return NextResponse.json({ ok: true, signedIn: true, user, databaseConfigured: hasDatabaseUrl() });
}

export async function DELETE(req: Request) {
  if (!hasDatabaseUrl()) {
    return NextResponse.json({ ok: true, signedIn: false });
  }
  try {
    return await getAuth().api.signOut({ headers: req.headers, asResponse: true });
  } catch {
    return NextResponse.json({ ok: true, signedIn: false });
  }
}
