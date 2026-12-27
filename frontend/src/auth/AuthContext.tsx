import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

const STORAGE_KEY = 'aeromind_auth_token'
const DEFAULT_DEV_TOKEN = 'dev'

interface AuthContextValue {
  token: string | null
  isDevMode: boolean
  userLabel: string
  setToken: (nextToken: string | null) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const isDevMode = import.meta.env.DEV && !import.meta.env.VITE_OIDC_CLIENT_ID
  const [token, setTokenState] = useState<string | null>(() => {
    const stored = readStoredToken()
    if (stored) return stored
    return isDevMode ? DEFAULT_DEV_TOKEN : null
  })

  const setToken = (nextToken: string | null) => {
    const cleaned = nextToken?.trim() || null
    setTokenState(cleaned)
    try {
      if (cleaned) {
        window.localStorage.setItem(STORAGE_KEY, cleaned)
      } else {
        window.localStorage.removeItem(STORAGE_KEY)
      }
    } catch {
      // Ignore storage restrictions
    }
  }

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      isDevMode,
      userLabel: isDevMode ? 'dev-test-user' : token ? 'Authenticated' : 'Guest',
      setToken,
    }),
    [token, isDevMode],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
