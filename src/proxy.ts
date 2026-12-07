import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'better-auth.session_token';

/**
 * Optimistic auth checks only: cookie presence, never a database lookup.
 * The secure check lives in the data access layer
 * (src/modules/identity/session.ts).
 */
export default function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const hasSession = req.cookies.has(SESSION_COOKIE);

  if (path.startsWith('/dashboard') && !hasSession) {
    return NextResponse.redirect(new URL('/login', req.nextUrl));
  }

  if ((path === '/login' || path === '/signup') && hasSession) {
    return NextResponse.redirect(new URL('/dashboard', req.nextUrl));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/login', '/signup'],
};
