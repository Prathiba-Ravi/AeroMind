import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.tsx'
import { readOidcConfig, redeemAuthorizationCode } from '../auth/oidc.ts'
import { Button } from '../components/ui/Button.tsx'

const STATE_KEY = 'aeromind_oidc_state'
const VERIFIER_KEY = 'aeromind_oidc_verifier'
const RETURN_TO_KEY = 'aeromind_oidc_return_to'

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const { setToken } = useAuth()
  const started = useRef(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (started.current) return
    started.current = true

    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    const returnedState = params.get('state')
    window.history.replaceState({}, document.title, '/auth/callback')
    const config = readOidcConfig({
      VITE_OIDC_AUTHORIZATION_URL: import.meta.env.VITE_OIDC_AUTHORIZATION_URL,
      VITE_OIDC_TOKEN_URL: import.meta.env.VITE_OIDC_TOKEN_URL,
      VITE_OIDC_CLIENT_ID: import.meta.env.VITE_OIDC_CLIENT_ID,
      VITE_OIDC_AUDIENCE: import.meta.env.VITE_OIDC_AUDIENCE,
      VITE_OIDC_REDIRECT_URI: import.meta.env.VITE_OIDC_REDIRECT_URI,
    }, window.location.origin)

    async function complete() {
      const expectedState = sessionStorage.getItem(STATE_KEY)
      const verifier = sessionStorage.getItem(VERIFIER_KEY)
      const returnTo = sessionStorage.getItem(RETURN_TO_KEY)
      sessionStorage.removeItem(STATE_KEY)
      sessionStorage.removeItem(VERIFIER_KEY)
      sessionStorage.removeItem(RETURN_TO_KEY)

      if (params.has('error')) {
        throw new Error('Sign-in cancelled.')
      }
      if (!config) throw new Error('Sign-in is unavailable.')
      if (!code || !returnedState || returnedState !== expectedState || !verifier) {
        throw new Error('Session expired. Sign in again.')
      }

      const accessToken = await redeemAuthorizationCode(config, code, verifier)
      setToken(accessToken)
      navigate(returnTo?.startsWith('/app') ? returnTo : '/app', { replace: true })
    }

    void complete().catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : 'Sign-in failed.')
    })
  }, [navigate, setToken])

  return (
    <main className="min-h-screen bg-midnight px-4 py-16 text-soft sm:px-6">
      <div className="mx-auto max-w-md border-y border-soft/12 py-8">
        <h1 className="font-display text-3xl text-soft">{error ? 'Sign-in failed' : 'Signing in'}</h1>
        {error ? (
          <>
            <p role="alert" className="mt-3 font-sans text-sm leading-relaxed text-red-200">{error}</p>
            <Button href="/login" size="sm" className="mt-6">Try again</Button>
          </>
        ) : (
          <p role="status" aria-live="polite" className="mt-3 font-sans text-sm text-soft/65">Please wait…</p>
        )}
      </div>
    </main>
  )
}
