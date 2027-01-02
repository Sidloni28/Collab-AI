import { randomBytes } from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const OAUTH_STATE_COOKIE = "ig_oauth_state"
const STATE_TTL_SECONDS = 600 // 10 minutes

/**
 * GET /api/instagram/connect
 *
 * Initiates Meta's Instagram API with Unified Login OAuth flow for the
 * currently authenticated Collab AI user. Generates a CSRF state token,
 * stores it in a short-lived HttpOnly cookie bound to the Supabase user ID,
 * and redirects to Meta's OAuth dialog.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) {
    return NextResponse.redirect(new URL("/login", request.url))
  }

  const metaAppId = process.env.META_APP_ID
  const metaConfigId = process.env.META_LOGIN_CONFIG_ID
  const metaRedirectUri = process.env.META_REDIRECT_URI

  if (!metaAppId || !metaConfigId || !metaRedirectUri) {
    const url = new URL("/dashboard/creator", request.url)
    url.searchParams.set("instagram", "config_missing")
    return NextResponse.redirect(url)
  }

  const state = randomBytes(32).toString("hex")
  const storedState = JSON.stringify({
    state,
    userId: user.id,
    expiresAt: Date.now() + STATE_TTL_SECONDS * 1000,
  })

  const metaAuthUrl = new URL("https://www.facebook.com/dialog/oauth")
  metaAuthUrl.searchParams.set("client_id", metaAppId)
  metaAuthUrl.searchParams.set("config_id", metaConfigId)
  metaAuthUrl.searchParams.set("redirect_uri", metaRedirectUri)
  metaAuthUrl.searchParams.set("response_type", "code")
  metaAuthUrl.searchParams.set("state", state)
  metaAuthUrl.searchParams.set("auth_type", "rerequest")
  metaAuthUrl.searchParams.set("prompt", "login")

  const response = NextResponse.redirect(metaAuthUrl)
  response.cookies.set(OAUTH_STATE_COOKIE, storedState, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STATE_TTL_SECONDS,
  })

  return response
}
