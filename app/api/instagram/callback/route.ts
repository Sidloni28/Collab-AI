import { createCipheriv, createHash, randomBytes, timingSafeEqual } from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const OAUTH_STATE_COOKIE = "ig_oauth_state"
const GRAPH_API_VERSION = "v27.0"

interface StoredOAuthState {
  state: string
  userId: string
  expiresAt: number
}

interface TokenResponse {
  access_token?: string
  token_type?: string
  expires_in?: number
  error?: { message?: string }
}

interface InstagramBusinessAccount {
  id: string
  username?: string
  name?: string
  followers_count?: number
  media_count?: number
  profile_picture_url?: string
}

interface AccountsResponse {
  data?: Array<{
    id: string
    instagram_business_account?: InstagramBusinessAccount
  }>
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

function encryptToken(token: string, secret: string): string {
  const key = createHash("sha256").update(secret).digest()
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`
}

/**
 * GET /api/instagram/callback
 *
 * Receives the OAuth 2.0 redirect from Meta's Instagram API with Unified Login,
 * validates the authenticated Supabase user and CSRF state cookie, exchanges
 * the authorization code for an access token server-side, fetches the linked
 * Instagram Professional account metadata, and persists it in Supabase.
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

  // 6. Exchange the authorization code for an access token on the server
  const tokenUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/oauth/access_token`)
  tokenUrl.searchParams.set("client_id", metaAppId)
  tokenUrl.searchParams.set("client_secret", metaAppSecret)
  tokenUrl.searchParams.set("redirect_uri", metaRedirectUri)
  tokenUrl.searchParams.set("code", code)

  let accessToken: string
  let expiresIn: number | undefined

  try {
    const tokenRes = await fetch(tokenUrl.toString(), { method: "GET", cache: "no-store" })
    const tokenData = (await tokenRes.json()) as TokenResponse

    if (!tokenRes.ok || !tokenData.access_token) {
      return redirectWithStatus(request, "token_error")
    }

    accessToken = tokenData.access_token
    expiresIn = tokenData.expires_in
  } catch {
    return redirectWithStatus(request, "token_error")
  }

  // 7. Discover the linked Instagram Professional account metadata
  let igAccount: InstagramBusinessAccount | null = null

  try {
    const accountsUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/me/accounts`)
    accountsUrl.searchParams.set(
      "fields",
      "id,instagram_business_account{id,username,name,followers_count,media_count,profile_picture_url}"
    )
    accountsUrl.searchParams.set("access_token", accessToken)

    const accountsRes = await fetch(accountsUrl.toString(), { method: "GET", cache: "no-store" })
    const accountsData = (await accountsRes.json()) as AccountsResponse

    const match = accountsData.data?.find((page) => page.instagram_business_account?.id)
    igAccount = match?.instagram_business_account ?? null
  } catch {
    // Non-fatal: still store the encrypted token so the connection is preserved
  }

  // 8. Encrypt access token and upsert into private `instagram_connections` table
  const encryptionSecret = process.env.INSTAGRAM_TOKEN_ENCRYPTION_KEY || metaAppSecret
  const encryptedAccessToken = encryptToken(accessToken, encryptionSecret)
  const tokenExpiresAt = expiresIn
    ? new Date(Date.now() + expiresIn * 1000).toISOString()
    : null
  const now = new Date().toISOString()

  const { error: dbError } = await supabase
    .from("instagram_connections")
    .upsert(
      {
        user_id: user.id,
        instagram_account_id: igAccount?.id ?? "pending_discovery",
        instagram_username: igAccount?.username ?? null,
        account_name: igAccount?.name ?? null,
        followers_count: igAccount?.followers_count ?? null,
        media_count: igAccount?.media_count ?? null,
        profile_picture_url: igAccount?.profile_picture_url ?? null,
        encrypted_access_token: encryptedAccessToken,
        token_expires_at: tokenExpiresAt,
        status: "connected",
        last_synced_at: now,
        updated_at: now,
      },
      { onConflict: "user_id" }
    )

  if (dbError) {
    return redirectWithStatus(request, "db_error")
  }

  return redirectWithStatus(request, "connected")
}
