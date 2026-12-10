import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/signin", "/signup"];

function hasBetterAuthCookie(request: NextRequest, cookiePrefix: string): boolean {
  const candidates = [
    `__Secure-${cookiePrefix}.session_token`,
    `${cookiePrefix}.session_token`,
    `__Secure-${cookiePrefix}-session_token`,
    `${cookiePrefix}-session_token`,
  ];
  return candidates.some((name) => Boolean(request.cookies.get(name)?.value));
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    PUBLIC_PATHS.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  ) {
    return NextResponse.next();
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.next();
  }

  if (!hasBetterAuthCookie(request, "nodeweaver")) {
    const signInUrl = new URL("/signin", request.url);
    if (pathname !== "/") {
      signInUrl.searchParams.set("next", pathname);
    }
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
