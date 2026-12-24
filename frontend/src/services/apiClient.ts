const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

export interface ApiHealthResult {
  connected: boolean
  service?: string
  version?: string
}

export async function checkApiHealth(signal?: AbortSignal): Promise<ApiHealthResult> {
  try {
    const response = await fetch(`${API_BASE_URL}/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    })
    if (!response.ok) {
      return { connected: false }
    }
    const data = (await response.json()) as {
      status?: string
      service?: string
      version?: string
    }
    return {
      connected: data.status === 'ok',
      service: data.service,
      version: data.version,
    }
  } catch {
    return { connected: false }
  }
}
