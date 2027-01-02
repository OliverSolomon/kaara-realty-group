import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "@/lib/auth/server";

const PUBLIC = ["/admin/login", "/admin/offline", "/admin/set-password", "/admin/request-access"];

export default async function proxy(request: NextRequest) {
  // The login page, the offline page the app caches, set-password links and access requests load without a session.
  if (PUBLIC.includes(request.nextUrl.pathname)) return NextResponse.next();
  const auth = getAuth();
  if (!auth) return NextResponse.redirect(new URL("/admin/login", request.url));
  return auth.middleware({ loginUrl: "/admin/login", publicRoutes: PUBLIC })(request);
}

export const config = {
  matcher: ["/admin/:path*", "/design-studio/:path*"],
};
