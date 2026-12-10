import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { getDb, hasDatabaseUrl, schema } from "@/db";

export const DEMO_OPERATOR_EMAIL = "akash@akashworks.online";
export const DEMO_OPERATOR_PASSWORD =
  process.env.NODEWEAVER_DEMO_PASSWORD || "NodeWeaver!Operator2026";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

function getTrustedOrigins(): string[] {
  const origins = new Set<string>([
    "http://localhost:3000",
    "http://localhost:3005",
    "https://nodeweaver-studio.vercel.app",
  ]);
  const candidates = [
    process.env.BETTER_AUTH_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : undefined,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
  ];
  for (const candidate of candidates) {
    if (candidate && candidate.startsWith("http")) {
      origins.add(candidate.replace(/\/$/, ""));
    }
  }
  return Array.from(origins);
}

function createAuthInstance() {
  const db = getDb();
  const secret =
    process.env.BETTER_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "nodeweaver-local-dev-secret-change-in-prod-32";

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    basePath: "/api/auth",
    secret,
    trustedOrigins: getTrustedOrigins(),
    emailAndPassword: {
      enabled: true,
      autoSignIn: true,
      minPasswordLength: 6,
    },
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 300,
      },
    },
    advanced: {
      cookiePrefix: "nodeweaver",
    },
    plugins: [nextCookies()],
  });
}

type BetterAuthInstance = ReturnType<typeof createAuthInstance>;

interface GlobalAuthCache {
  __nwBetterAuth?: BetterAuthInstance;
}

const g = globalThis as unknown as GlobalAuthCache;

export function getAuth(): BetterAuthInstance {
  if (!g.__nwBetterAuth) {
    g.__nwBetterAuth = createAuthInstance();
  }
  return g.__nwBetterAuth;
}

export async function getSessionUser(req?: Request): Promise<AuthenticatedUser | null> {
  if (!hasDatabaseUrl()) return null;
  try {
    const auth = getAuth();
    let reqHeaders: Headers;
    if (req) {
      reqHeaders = req.headers;
    } else {
      const { headers } = await import("next/headers");
      reqHeaders = await headers();
    }
    const result = await auth.api.getSession({ headers: reqHeaders });
    if (!result?.user) return null;
    return {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
      emailVerified: Boolean(result.user.emailVerified),
    };
  } catch {
    return null;
  }
}

export async function ensureDemoAccountExists(): Promise<AuthenticatedUser> {
  const db = getDb();
  const existing = await db
    .select()
    .from(schema.user)
    .where(eq(schema.user.email, DEMO_OPERATOR_EMAIL))
    .limit(1);

  if (existing[0]) {
    return {
      id: existing[0].id,
      name: existing[0].name,
      email: existing[0].email,
      emailVerified: Boolean(existing[0].emailVerified),
    };
  }

  const auth = getAuth();
  const res = await auth.api.signUpEmail({
    body: {
      name: "Akash Jadon",
      email: DEMO_OPERATOR_EMAIL,
      password: DEMO_OPERATOR_PASSWORD,
    },
  });

  return {
    id: res.user.id,
    name: res.user.name,
    email: res.user.email,
    emailVerified: Boolean(res.user.emailVerified),
  };
}
