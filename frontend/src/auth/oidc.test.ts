import { describe, expect, it, vi } from 'vitest'
import { createAuthorizationUrl, readOidcConfig, redeemAuthorizationCode } from './oidc.ts'

const env = {
  VITE_OIDC_AUTHORIZATION_URL: 'https://aeromind.example/authorize',
  VITE_OIDC_TOKEN_URL: 'https://aeromind.example/oauth/token',
  VITE_OIDC_CLIENT_ID: 'public-client-id',
  VITE_OIDC_AUDIENCE: 'https://api.aeromind.example',
}

describe('OIDC client', () => {
  it('requires provider settings and builds the callback URL by default', () => {
    expect(readOidcConfig({}, 'http://localhost:5173')).toBeNull()
    expect(readOidcConfig(env, 'http://localhost:5173')).toMatchObject({
      clientId: 'public-client-id',
      audience: 'https://api.aeromind.example',
      redirectUri: 'http://localhost:5173/auth/callback',
    })
  })

  it('builds a PKCE authorization request and marks sign-up for Auth0 Universal Login', () => {
    const config = readOidcConfig(env, 'http://localhost:5173')!
    const url = new URL(createAuthorizationUrl(config, 'state-value', 'challenge-value', 'signup'))
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('screen_hint')).toBe('signup')
    expect(url.searchParams.get('state')).toBe('state-value')
    expect(url.searchParams.get('audience')).toBe('https://api.aeromind.example')
  })

  it('redeems the code with the verifier and returns only a bearer access token', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(
      JSON.stringify({ access_token: 'signed-access-token', token_type: 'Bearer', expires_in: 900 }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    ))
    const config = readOidcConfig(env, 'http://localhost:5173')!
    await expect(redeemAuthorizationCode(config, 'code-value', 'verifier-value', fetcher))
      .resolves.toBe('signed-access-token')
    expect(fetcher).toHaveBeenCalledWith(config.tokenUrl, expect.objectContaining({ method: 'POST' }))
  })

  it('returns a safe error for provider failures', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('', { status: 401 }))
    const config = readOidcConfig(env, 'http://localhost:5173')!
    await expect(redeemAuthorizationCode(config, 'bad-code', 'verifier-value', fetcher))
      .rejects.toThrow('Sign-in could not be completed')
  })
})
