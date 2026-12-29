import { timingSafeEqual } from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const OAUTH_STATE_COOKIE = "ig_oauth_state"

interface StoredOAuthState {
  state: string
  userId: string
  expiresAt: number
}

function redirectWithStatus(request: NextRequest, status: string): NextResponse {
  const url = new URL("/dashboard/creator", request.url)
  url.searchParams.set("instagram", status)
  const response = NextResponse.redirect(url)
  response.cookies.delete(OAUTH_STATE_COOKIE)
  return response
}

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8")
  const bufB = Buffer.from(b, "utf8")
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * GET /api/instagram/callback
 *
 * Receives the OAuth 2.0 redirect from Meta's Instagram API with Unified Login.
 * Validates the authenticated Supabase user and CSRF OAuth state cookie before
 * preparing for server-side authorization-code exchange.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const code = searchParams.get("code")
  const state = searchParams.get("state")
  const oauthError = searchParams.get("error")
  const errorReason = searchParams.get("error_reason")

  // 1. Handle user cancellation or Meta authorization errors
  if (oauthError) {
    const status =
      oauthError === "access_denied" || errorReason === "user_denied"
        ? "cancelled"
        : "auth_error"
    return redirectWithStatus(request, status)
  }

  // 2. Ensure the request is associated with an authenticated Collab AI user
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    const loginUrl = new URL("/login", request.url)
    const response = NextResponse.redirect(loginUrl)
    response.cookies.delete(OAUTH_STATE_COOKIE)
    return response
  }

  // 3. Require both authorization code and state parameter
  if (!code || !state) {
    return redirectWithStatus(request, "missing_params")
  }

  // 4. Validate OAuth state against the short-lived HttpOnly cookie
  const rawStateCookie = request.cookies.get(OAUTH_STATE_COOKIE)?.value
  if (!rawStateCookie) {
    return redirectWithStatus(request, "state_missing")
  }

  let parsedState: StoredOAuthState
  try {
    parsedState = JSON.parse(rawStateCookie) as StoredOAuthState
  } catch {
    return redirectWithStatus(request, "state_invalid")
  }

  if (
    !parsedState.state ||
    !parsedState.userId ||
    !parsedState.expiresAt ||
    Date.now() > parsedState.expiresAt ||
    parsedState.userId !== user.id ||
    !safeCompare(parsedState.state, state)
  ) {
    return redirectWithStatus(request, "state_mismatch")
  }

  // 5. Verify required server-side Meta configuration is present
  const metaAppId = process.env.META_APP_ID
  const metaAppSecret = process.env.META_APP_SECRET
  const metaRedirectUri = process.env.META_REDIRECT_URI

  if (!metaAppId || !metaAppSecret || !metaRedirectUri) {
    return redirectWithStatus(request, "config_missing")
  }

  // 6. Callback infrastructure verified.
  // Next phase: exchange `code` server-side via Meta Graph API
  // (`https://graph.facebook.com/v27.0/oauth/access_token`)
  // and persist the encrypted token + IG professional account metadata
  // in a private Supabase table linked to `user.id`.
  return redirectWithStatus(request, "callback_verified")
}
