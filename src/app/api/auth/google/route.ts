import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { getAppBaseUrl } from '@/lib/config/env';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OAUTH_STATE_COOKIE = 'lostlink_google_oauth';

/**
 * GET /api/auth/google
 * Initiates Google OAuth 2.0 Authorization Code flow with PKCE (S256) and CSRF state cookie.
 * Institutional membership validation is strictly enforced in /api/auth/google/callback.
 */
export async function GET(req: Request) {
  const rateLimited = await enforceRateLimit(
    `google-oauth-init:${getClientIp(req)}`,
    20,
    5 * 60 * 1000,
    { failClosed: false }
  );
  if (rateLimited) return rateLimited;

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { error: 'Google sign-in is not configured on this deployment. Please use email sign-in.' },
      { status: 503 }
    );
  }

  const state = crypto.randomBytes(24).toString('base64url');
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto
    .createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');

  const appOrigin = getAppBaseUrl(req);
  const redirectUri = `${appOrigin}/api/auth/google/callback`;

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('prompt', 'select_account');

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(
    OAUTH_STATE_COOKIE,
    JSON.stringify({ state, codeVerifier }),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/api/auth/google/callback',
      maxAge: 600, // 10 minutes
    }
  );

  return response;
}
