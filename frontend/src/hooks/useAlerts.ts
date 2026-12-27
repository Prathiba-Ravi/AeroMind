import { useQuery } from '@tanstack/react-query'
import { listAlerts } from '../services/apiClient.ts'

export const ALERTS_QUERY_KEY = ['alerts'] as const

export function useAlerts(token: string | null) {
  return useQuery({
    queryKey: ALERTS_QUERY_KEY,
    queryFn: ({ signal }) => listAlerts(token, signal),
    refetchInterval: 30_000,
  })
}
