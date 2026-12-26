import { NextResponse } from 'next/server';
import { destroySession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { SUDO_COOKIE_NAME } from '@/lib/auth/reauth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    await destroySession(req);
    const response = NextResponse.json(
      {
        success: true,
        message: 'Logged out successfully',
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );

    const expiredCookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax' as const,
      path: '/',
      expires: new Date(0),
      maxAge: 0,
    };

    response.cookies.set(SESSION_COOKIE_NAME, '', expiredCookieOptions);
    response.cookies.set(SUDO_COOKIE_NAME, '', expiredCookieOptions);

    return response;
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json(
      { error: 'Failed to complete logout' },
      { status: 500 }
    );
  }
}
