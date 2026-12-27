import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { ArrowRight, Compass, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/AuthContext.tsx'
import {
  createAuthorizationUrl,
  createCodeChallenge,
  randomUrlSafeValue,
  readOidcConfig,
} from '../auth/oidc.ts'
import { Button } from '../components/ui/Button.tsx'

const STATE_KEY = 'aeromind_oidc_state'
const VERIFIER_KEY = 'aeromind_oidc_verifier'
const RETURN_TO_KEY = 'aeromind_oidc_return_to'

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const { token, isDevMode } = useAuth()
  const location = useLocation()
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const config = readOidcConfig({
    VITE_OIDC_AUTHORIZATION_URL: import.meta.env.VITE_OIDC_AUTHORIZATION_URL,
    VITE_OIDC_TOKEN_URL: import.meta.env.VITE_OIDC_TOKEN_URL,
    VITE_OIDC_CLIENT_ID: import.meta.env.VITE_OIDC_CLIENT_ID,
    VITE_OIDC_AUDIENCE: import.meta.env.VITE_OIDC_AUDIENCE,
    VITE_OIDC_REDIRECT_URI: import.meta.env.VITE_OIDC_REDIRECT_URI,
  }, window.location.origin)

  if (token && !isDevMode) return <Navigate to="/app" replace />

  async function beginSignIn() {
    if (!config) return
    setError(null)
    setStarting(true)
    try {
      const state = randomUrlSafeValue(24)
      const verifier = randomUrlSafeValue(48)
      const challenge = await createCodeChallenge(verifier)
      sessionStorage.setItem(STATE_KEY, state)
      sessionStorage.setItem(VERIFIER_KEY, verifier)
      const from = (location.state as { from?: unknown } | null)?.from
      sessionStorage.setItem(RETURN_TO_KEY, typeof from === 'string' && from.startsWith('/app') ? from : '/app')
      window.location.assign(createAuthorizationUrl(config, state, challenge, mode))
    } catch {
      sessionStorage.removeItem(STATE_KEY)
      sessionStorage.removeItem(VERIFIER_KEY)
      sessionStorage.removeItem(RETURN_TO_KEY)
      setError('Sign-in could not start in this browser. Please try again.')
      setStarting(false)
    }
  }

  const title = mode === 'login' ? 'Welcome back' : 'Create your AeroMind account'
  const subtitle = mode === 'login'
    ? 'Sign in to review your journeys and connection alerts.'
    : 'Create an account with our secure identity provider to save and monitor journeys.'

  return (
    <main className="min-h-screen bg-midnight px-4 py-12 text-soft sm:px-6 sm:py-20">
      <div className="mx-auto max-w-md">
        <Link to="/" className="inline-flex items-center gap-3 font-display text-xl tracking-[0.16em] text-soft hover:text-gold">
          <Compass size={20} aria-hidden="true" className="text-gold" /> AEROMIND
        </Link>
        <div className="mt-10 border-y border-soft/12 py-8 sm:mt-14 sm:py-10">
          <p className="eyebrow">Account access</p>
          <h1 className="mt-3 font-display text-4xl text-soft">{title}</h1>
          <p className="mt-3 font-sans text-sm leading-relaxed text-soft/70">{subtitle}</p>

          {token && isDevMode && (
            <div className="mt-5 border-l-2 border-gold/60 bg-ocean/25 px-4 py-3">
              <p className="font-sans text-xs leading-relaxed text-soft/75">The local preview is already signed in as the fixed development user.</p>
              <Link to="/app" className="mt-2 inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-gold hover:text-soft">Open the sample app <ArrowRight size={13} aria-hidden="true" /></Link>
            </div>
          )}

          <div className="mt-7 border-l-2 border-aviation/60 bg-ocean/25 px-4 py-3">
            <p className="flex items-start gap-2 font-sans text-xs leading-relaxed text-soft/75">
              <ShieldCheck size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-aviation" />
              AeroMind does not collect or store your password. Sign-in and account creation happen on the configured identity provider.
            </p>
          </div>

          {!config && (
            <p role="status" className="mt-5 border border-gold/25 px-4 py-3 font-sans text-xs leading-relaxed text-gold">
              Account access is not configured yet. Set the `VITE_OIDC_*` values in `frontend/.env.local`, configure the callback URL with your identity provider, and restart Vite.
            </p>
          )}
          {error && <p role="alert" className="mt-4 font-sans text-sm text-red-200">{error}</p>}

          <Button type="button" size="md" className="mt-7 w-full" disabled={!config || starting} onClick={() => void beginSignIn()}>
            {starting ? 'Connecting…' : mode === 'login' ? 'Continue to sign in' : 'Continue to create account'}
            {!starting && <ArrowRight size={15} aria-hidden="true" />}
          </Button>

          <p className="mt-5 text-center font-sans text-sm text-soft/65">
            {mode === 'login' ? 'New to AeroMind?' : 'Already have an account?'}{' '}
            <Link to={mode === 'login' ? '/signup' : '/login'} state={location.state} className="text-gold underline decoration-gold/40 underline-offset-4 hover:decoration-gold">
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </Link>
          </p>
        </div>
        <Link to="/" className="mt-5 inline-flex font-mono text-[10px] uppercase tracking-[0.12em] text-aviation hover:text-gold">Return to AeroMind</Link>
      </div>
    </main>
  )
}
