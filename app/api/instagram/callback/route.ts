import { createCipheriv, createHash, randomBytes, timingSafeEqual } from "crypto"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@/lib/supabase/server"

const OAUTH_STATE_COOKIE = "ig_oauth_state"
const GRAPH_API_VERSION = "v27.0"
const IG_PROFILE_FIELDS = "id,username,name,followers_count,follows_count,media_count,profile_picture_url"

interface StoredOAuthState {
  state: string
  userId: string
  expiresAt: number
}

interface MetaError {
  message?: string
  code?: number
}

interface TokenResponse {
  access_token?: string
  token_type?: string
  expires_in?: number
  error?: MetaError
}

interface InstagramBusinessAccount {
  id: string
  username?: string
  name?: string
  followers_count?: number
  follows_count?: number
  media_count?: number
  profile_picture_url?: string
  error?: MetaError
}

interface AccountsResponse {
  data?: Array<{
    id: string
    instagram_business_account?: InstagramBusinessAccount
  }>
  error?: MetaError
}

interface DebugTokenResponse {
  data?: {
    granular_scopes?: Array<{
      scope: string
      target_ids?: string[]
    }>
  }
  error?: MetaError
}

interface MediaItem {
  id: string
  like_count?: number
  comments_count?: number
}

interface MediaResponse {
  data?: MediaItem[]
  error?: MetaError
}

interface InsightsResponse {
  data?: Array<{
    name: string
    total_value?: { value?: number }
  }>
  error?: MetaError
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

async function fetchIgProfileById(igId: string, accessToken: string): Promise<InstagramBusinessAccount | null> {
  const url = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${igId}`)
  url.searchParams.set("fields", IG_PROFILE_FIELDS)
  url.searchParams.set("access_token", accessToken)

  const res = await fetch(url.toString(), { method: "GET", cache: "no-store" })
  const data = (await res.json()) as InstagramBusinessAccount
  if (!res.ok) {
    console.error("[ig-callback] ig_profile failed", {
      status: res.status,
      code: data.error?.code,
      message: data.error?.message,
    })
    return null
  }
  return data?.id ? data : null
}

/**
 * GET /api/instagram/callback
 *
 * Exchanges Meta's authorization code for an access token, discovers the linked
 * Instagram Professional account (supporting both Page-linked and Unified Login
 * granular_scopes target_ids), fetches profile metrics, engagement rate, and
 * 30-day insights, logs non-sensitive diagnostics, and saves the encrypted
 * connection in Supabase.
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
      console.error("[ig-callback] token_exchange failed", {
        status: tokenRes.status,
        code: tokenData.error?.code,
        message: tokenData.error?.message,
      })
      return redirectWithStatus(request, "token_error")
    }

    accessToken = tokenData.access_token
    expiresIn = tokenData.expires_in
  } catch (err) {
    console.error("[ig-callback] token_exchange exception", {
      message: err instanceof Error ? err.message : "unknown",
    })
    return redirectWithStatus(request, "token_error")
  }

  // 7. Discover the specifically authorized Instagram Professional account
  let igAccount: InstagramBusinessAccount | null = null

  // 7a. Check debug_token granular_scopes target_ids FIRST (exact asset chosen in OAuth dialog)
  try {
    const debugUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/debug_token`)
    debugUrl.searchParams.set("input_token", accessToken)
    debugUrl.searchParams.set("access_token", `${metaAppId}|${metaAppSecret}`)

    const debugRes = await fetch(debugUrl.toString(), { method: "GET", cache: "no-store" })
    const debugData = (await debugRes.json()) as DebugTokenResponse

    if (!debugRes.ok) {
      console.error("[ig-callback] debug_token failed", {
        status: debugRes.status,
        code: debugData.error?.code,
        message: debugData.error?.message,
      })
    } else {
      const scopes = debugData.data?.granular_scopes ?? []
      console.info("[ig-callback] debug_token scopes", {
        scopes: scopes.map((s) => ({ scope: s.scope, targetCount: s.target_ids?.length ?? 0 })),
      })
      const igScope = scopes.find(
        (s) =>
          (s.scope === "instagram_basic" ||
            s.scope === "instagram_business_basic" ||
            s.scope === "instagram_manage_insights") &&
          s.target_ids &&
          s.target_ids.length > 0
      )
      const targetIds = igScope?.target_ids ?? []
      // Pick the most recently authorized target ID if multiple are returned
      const targetIgId = targetIds[targetIds.length - 1]

      if (targetIgId) {
        igAccount = await fetchIgProfileById(targetIgId, accessToken)
        console.info("[ig-callback] selected target_id", {
          targetCount: targetIds.length,
          selectedUsername: igAccount?.username ?? null,
        })
      }
    }
  } catch (err) {
    console.error("[ig-callback] debug_token exception", {
      message: err instanceof Error ? err.message : "unknown",
    })
  }

  // 7b. Fallback to Facebook Page-linked discovery
  if (!igAccount) {
    try {
      const accountsUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/me/accounts`)
      accountsUrl.searchParams.set("fields", `id,instagram_business_account{${IG_PROFILE_FIELDS}}`)
      accountsUrl.searchParams.set("access_token", accessToken)

      const accountsRes = await fetch(accountsUrl.toString(), { method: "GET", cache: "no-store" })
      const accountsData = (await accountsRes.json()) as AccountsResponse

      if (!accountsRes.ok) {
        console.error("[ig-callback] me_accounts failed", {
          status: accountsRes.status,
          code: accountsData.error?.code,
          message: accountsData.error?.message,
        })
      } else {
        const linked = (accountsData.data ?? [])
          .map((page) => page.instagram_business_account)
          .filter((acc): acc is InstagramBusinessAccount => Boolean(acc?.id))
        igAccount = linked[linked.length - 1] ?? null
        console.info("[ig-callback] me_accounts result", {
          pagesCount: accountsData.data?.length ?? 0,
          linkedUsernames: linked.map((a) => a.username),
        })
      }
    } catch (err) {
      console.error("[ig-callback] me_accounts exception", {
        message: err instanceof Error ? err.message : "unknown",
      })
    }
  }

  // 7c. Unified Login fallback: check direct assigned IG accounts and Business Portfolio IG accounts
  if (!igAccount) {
    const directEndpoints = [
      `https://graph.facebook.com/${GRAPH_API_VERSION}/me/assigned_instagram_accounts?fields=${IG_PROFILE_FIELDS}`,
      `https://graph.facebook.com/${GRAPH_API_VERSION}/me/instagram_accounts?fields=${IG_PROFILE_FIELDS}`,
      `https://graph.facebook.com/${GRAPH_API_VERSION}/me?fields=${IG_PROFILE_FIELDS}`,
    ]

    for (const endpoint of directEndpoints) {
      if (igAccount) break
      try {
        const url = new URL(endpoint)
        url.searchParams.set("access_token", accessToken)
        const res = await fetch(url.toString(), { method: "GET", cache: "no-store" })
        const json = (await res.json()) as {
          id?: string
          username?: string
          followers_count?: number
          data?: InstagramBusinessAccount[]
          error?: MetaError
        }

        if (!res.ok) {
          console.info("[ig-callback] fallback endpoint failed", {
            path: url.pathname,
            status: res.status,
            code: json.error?.code,
            message: json.error?.message,
          })
          continue
        }

        if (json.data && json.data.length > 0 && json.data[0].id) {
          igAccount = json.data[0]
          console.info("[ig-callback] found via fallback list", { path: url.pathname, count: json.data.length })
        } else if (json.id && (json.username || typeof json.followers_count === "number")) {
          igAccount = json as InstagramBusinessAccount
          console.info("[ig-callback] found via direct /me", { path: url.pathname })
        } else {
          console.info("[ig-callback] fallback endpoint empty", { path: url.pathname, count: json.data?.length ?? 0 })
        }
      } catch (err) {
        console.error("[ig-callback] fallback endpoint exception", {
          message: err instanceof Error ? err.message : "unknown",
        })
      }
    }
  }

  // 7d. Check /me/businesses -> owned_instagram_accounts (Business Portfolio SUAT)
  if (!igAccount) {
    try {
      const bizUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/me/businesses`)
      bizUrl.searchParams.set("fields", `id,name,owned_instagram_accounts{${IG_PROFILE_FIELDS}},instagram_accounts{${IG_PROFILE_FIELDS}}`)
      bizUrl.searchParams.set("access_token", accessToken)

      const bizRes = await fetch(bizUrl.toString(), { method: "GET", cache: "no-store" })
      const bizJson = (await bizRes.json()) as {
        data?: Array<{
          id: string
          owned_instagram_accounts?: { data?: InstagramBusinessAccount[] }
          instagram_accounts?: { data?: InstagramBusinessAccount[] }
        }>
        error?: MetaError
      }

      if (!bizRes.ok) {
        console.info("[ig-callback] me_businesses failed", {
          status: bizRes.status,
          code: bizJson.error?.code,
          message: bizJson.error?.message,
        })
      } else {
        const businesses = bizJson.data ?? []
        console.info("[ig-callback] me_businesses result", { businessCount: businesses.length })
        for (const biz of businesses) {
          const candidate =
            biz.owned_instagram_accounts?.data?.[0] ??
            biz.instagram_accounts?.data?.[0]
          if (candidate?.id) {
            igAccount = candidate
            break
          }
        }
      }
    } catch (err) {
      console.error("[ig-callback] me_businesses exception", {
        message: err instanceof Error ? err.message : "unknown",
      })
    }
  }

  // 8. Fetch recent media for engagement rate calculation (likes & comments)
  let avgLikes: number | null = null
  let avgComments: number | null = null
  let engagementRate: number | null = null

  if (igAccount?.id) {
    try {
      const mediaUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${igAccount.id}/media`)
      mediaUrl.searchParams.set("fields", "id,like_count,comments_count")
      mediaUrl.searchParams.set("limit", "25")
      mediaUrl.searchParams.set("access_token", accessToken)

      const mediaRes = await fetch(mediaUrl.toString(), { method: "GET", cache: "no-store" })
      const mediaData = (await mediaRes.json()) as MediaResponse

      if (!mediaRes.ok) {
        console.error("[ig-callback] ig_media failed", {
          status: mediaRes.status,
          code: mediaData.error?.code,
          message: mediaData.error?.message,
        })
      } else {
        const items = mediaData.data ?? []
        if (items.length > 0) {
          const totalLikes = items.reduce((sum, item) => sum + (item.like_count ?? 0), 0)
          const totalComments = items.reduce((sum, item) => sum + (item.comments_count ?? 0), 0)
          avgLikes = Math.round(totalLikes / items.length)
          avgComments = Math.round(totalComments / items.length)

          if (igAccount.followers_count && igAccount.followers_count > 0) {
            const avgEngagement = (totalLikes + totalComments) / items.length
            engagementRate = Number(((avgEngagement / igAccount.followers_count) * 100).toFixed(2))
          }
        }
        console.info("[ig-callback] ig_media result", {
          mediaCount: items.length,
          hasEngagementRate: engagementRate !== null,
        })
      }
    } catch (err) {
      console.error("[ig-callback] ig_media exception", {
        message: err instanceof Error ? err.message : "unknown",
      })
    }
  }

  // 9. Fetch 30-day account insights (reach, accounts_engaged, profile_views)
  let reach30d: number | null = null
  let insightsData: Record<string, unknown> | null = null

  if (igAccount?.id) {
    try {
      const since = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60
      const until = Math.floor(Date.now() / 1000)
      const insightsUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${igAccount.id}/insights`)
      insightsUrl.searchParams.set("metric", "reach,accounts_engaged,profile_views")
      insightsUrl.searchParams.set("period", "day")
      insightsUrl.searchParams.set("metric_type", "total_value")
      insightsUrl.searchParams.set("since", String(since))
      insightsUrl.searchParams.set("until", String(until))
      insightsUrl.searchParams.set("access_token", accessToken)

      const insightsRes = await fetch(insightsUrl.toString(), { method: "GET", cache: "no-store" })
      const parsed = (await insightsRes.json()) as InsightsResponse

      if (!insightsRes.ok) {
        console.error("[ig-callback] ig_insights failed", {
          status: insightsRes.status,
          code: parsed.error?.code,
          message: parsed.error?.message,
        })
      } else {
        const summary: Record<string, number> = {}
        for (const metric of parsed.data ?? []) {
          const val = metric.total_value?.value
          if (typeof val === "number") {
            summary[metric.name] = val
          }
        }
        reach30d = typeof summary.reach === "number" ? summary.reach : null
        insightsData = Object.keys(summary).length > 0 ? summary : null
        console.info("[ig-callback] ig_insights result", { metrics: Object.keys(summary) })
      }
    } catch (err) {
      console.error("[ig-callback] ig_insights exception", {
        message: err instanceof Error ? err.message : "unknown",
      })
    }
  }

  // 10. Encrypt access token and upsert full metrics into private `instagram_connections` table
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
        follows_count: igAccount?.follows_count ?? null,
        media_count: igAccount?.media_count ?? null,
        engagement_rate: engagementRate,
        avg_likes: avgLikes,
        avg_comments: avgComments,
        reach_30d: reach30d,
        profile_picture_url: igAccount?.profile_picture_url ?? null,
        insights_data: insightsData,
        encrypted_access_token: encryptedAccessToken,
        token_expires_at: tokenExpiresAt,
        status: "connected",
        last_synced_at: now,
        updated_at: now,
      },
      { onConflict: "user_id" }
    )

  if (dbError) {
    console.error("[ig-callback] supabase_upsert failed", {
      code: dbError.code,
      message: dbError.message,
    })
    return redirectWithStatus(request, "db_error")
  }

  return redirectWithStatus(request, "connected")
}
