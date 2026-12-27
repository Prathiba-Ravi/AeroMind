export interface OidcClientConfig {
  authorizationUrl: string
  tokenUrl: string
  clientId: string
  audience: string
  redirectUri: string
}

export interface OidcTokenResponse {
  access_token: string
  token_type?: string
  expires_in?: number
  scope?: string
}

export function readOidcConfig(
  env: Record<string, string | undefined>,
  origin: string,
): OidcClientConfig | null {
  const authorizationUrl = env.VITE_OIDC_AUTHORIZATION_URL?.trim()
  const tokenUrl = env.VITE_OIDC_TOKEN_URL?.trim()
  const clientId = env.VITE_OIDC_CLIENT_ID?.trim()
  const audience = env.VITE_OIDC_AUDIENCE?.trim()
  if (!authorizationUrl || !tokenUrl || !clientId || !audience) return null

  const redirectUri = env.VITE_OIDC_REDIRECT_URI?.trim() || new URL('/auth/callback', origin).toString()
  return { authorizationUrl, tokenUrl, clientId, audience, redirectUri }
}

export function createAuthorizationUrl(
  config: OidcClientConfig,
  state: string,
  codeChallenge: string,
  screen: 'login' | 'signup',
): string {
  const url = new URL(config.authorizationUrl)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('client_id', config.clientId)
  url.searchParams.set('redirect_uri', config.redirectUri)
  url.searchParams.set('scope', 'openid profile email')
  url.searchParams.set('audience', config.audience)
  url.searchParams.set('state', state)
  url.searchParams.set('code_challenge', codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  if (screen === 'signup') url.searchParams.set('screen_hint', 'signup')
  return url.toString()
}

export async function redeemAuthorizationCode(
  config: OidcClientConfig,
  code: string,
  codeVerifier: string,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.clientId,
    code,
    code_verifier: codeVerifier,
    redirect_uri: config.redirectUri,
  })
  const response = await fetcher(config.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  if (!response.ok) {
    throw new Error('Sign-in could not be completed. Check the identity provider settings and try again.')
  }

  const token = (await response.json()) as Partial<OidcTokenResponse>
  if (!token.access_token || token.token_type?.toLowerCase() !== 'bearer') {
    throw new Error('The identity provider did not return a bearer access token.')
  }
  return token.access_token
}

export function randomUrlSafeValue(byteLength = 32): string {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLength))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export async function createCodeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  let binary = ''
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
