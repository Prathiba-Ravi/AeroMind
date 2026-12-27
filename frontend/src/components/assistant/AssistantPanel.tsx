import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUp, Bot, CircleHelp, RotateCcw, UserRound } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { ApiError, askAssistant, getAssistantHistory } from '../../services/apiClient.ts'
import type {
  AssistantAnswerRead,
  AssistantAsk,
  AssistantHistoryItemRead,
  FactItem,
} from '../../types/api.ts'
import { Button } from '../ui/Button.tsx'
import { Skeleton } from '../ui/Skeleton.tsx'

const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1]
const SUGGESTED_QUESTIONS = [
  'Which connection has the least buffer?',
  'Which flight times are estimates?',
  'What could a delay affect on this journey?',
]

interface AssistantMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  references: FactItem[]
  notice: string | null
  createdAt: string
}

function isFactItem(value: Record<string, unknown>): value is Record<string, unknown> & FactItem {
  const item = value
  return (
    typeof item.reference_id === 'string' &&
    typeof item.summary === 'string' &&
    (item.kind === 'flight' || item.kind === 'connection' || item.kind === 'alert')
  )
}

function fromHistory(item: AssistantHistoryItemRead): AssistantMessage {
  return {
    id: item.id,
    role: item.role,
    content: item.content,
    references: item.fact_references.filter(isFactItem),
    notice: item.notice,
    createdAt: item.created_at,
  }
}

function fromAnswer(answer: AssistantAnswerRead): AssistantMessage {
  return {
    id: `answer-${Date.now()}-${answer.created_at}`,
    role: 'assistant',
    content: answer.answer,
    references: answer.references,
    notice: answer.notice,
    createdAt: answer.created_at,
  }
}

function assistantError(error: unknown): string {
  if (error instanceof ApiError && error.status === 429) {
    const delay = error.retryAfterSeconds
    return delay === null
      ? 'The assistant is at its request limit. Please wait a little and try again.'
      : `The assistant is at its request limit. Try again in ${delay} second${delay === 1 ? '' : 's'}.`
  }
  if (error instanceof ApiError && error.status === 503) {
    return 'The assistant is temporarily unavailable. Your journey and flight information are still available.'
  }
  return error instanceof Error ? error.message : 'The request failed. Please try again.'
}

function referenceLabel(reference: FactItem): string {
  const prefix = reference.kind === 'flight' ? 'Flight' : reference.kind === 'connection' ? 'Connection' : 'Alert'
  return `${prefix}: ${reference.summary}`
}

export function AssistantPanel({
  journeyId,
  token,
  onCitation,
}: {
  journeyId: string
  token: string | null
  onCitation: (referenceId: string) => void
}) {
  const queryClient = useQueryClient()
  const reduced = useReducedMotion()
  const historyKey = ['assistant-history', journeyId] as const
  const historyQuery = useQuery({
    queryKey: historyKey,
    queryFn: ({ signal }) => getAssistantHistory(token, journeyId, signal),
  })
  const [messages, setMessages] = useState<AssistantMessage[]>([])
  const [draft, setDraft] = useState('')
  const [lastRequest, setLastRequest] = useState<AssistantAsk | null>(null)

  useEffect(() => {
    if (historyQuery.data) setMessages(historyQuery.data.map(fromHistory))
  }, [historyQuery.data])

  const ask = useMutation({
    mutationFn: (request: AssistantAsk) => askAssistant(request, token),
    onSuccess: (answer) => {
      setMessages((current) => [...current, fromAnswer(answer)])
      void queryClient.invalidateQueries({ queryKey: historyKey })
    },
  })

  const send = (message: string, appendQuestion = true) => {
    const cleaned = message.trim()
    if (!cleaned || ask.isPending) return
    const request = { message: cleaned, journey_id: journeyId }
    setLastRequest(request)
    if (appendQuestion) {
      setMessages((current) => [
        ...current,
        {
          id: `question-${Date.now()}`,
          role: 'user',
          content: cleaned,
          references: [],
          notice: null,
          createdAt: new Date().toISOString(),
        },
      ])
    }
    setDraft('')
    ask.mutate(request)
  }

  const requestError = ask.isError ? assistantError(ask.error) : null

  return (
    <aside aria-labelledby="journey-assistant-title" className="min-w-0 border border-soft/12 bg-[#081928]">
      <div className="border-b border-soft/10 px-4 py-4 sm:px-5">
        <p className="eyebrow">Journey assistant</p>
        <div className="mt-2 flex items-center gap-2">
          <Bot size={17} aria-hidden="true" className="text-aviation" />
          <h2 id="journey-assistant-title" className="font-display text-xl text-soft">Ask about this trip</h2>
        </div>
        <p className="mt-1 font-sans text-xs leading-relaxed text-soft/60">
          Answers use the journey&apos;s simulated flight and connection facts. Live lookup results are not sent to the assistant.
        </p>
      </div>

      <div className="max-h-[32rem] space-y-4 overflow-y-auto px-4 py-4 sm:px-5" aria-live="polite" aria-relevant="additions text">
        {historyQuery.isLoading && (
          <div aria-busy="true" aria-label="Loading assistant history" className="space-y-3">
            <Skeleton className="h-16 w-4/5" />
            <Skeleton className="ml-auto h-12 w-3/5" />
          </div>
        )}
        {historyQuery.isError && (
          <div role="alert" className="border-l border-status-cancelled/70 pl-3">
            <p className="font-sans text-xs text-red-100">Conversation history could not be loaded: {assistantError(historyQuery.error)}</p>
            <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => void historyQuery.refetch()}>Try again</Button>
          </div>
        )}
        {!historyQuery.isLoading && !historyQuery.isError && messages.length === 0 && (
          <div className="border-l border-aviation/50 pl-3">
            <p className="font-display text-lg text-soft">Start with a question</p>
            <p className="mt-1 font-sans text-xs text-soft/55">The assistant will cite the journey facts it uses.</p>
          </div>
        )}

        {messages.map((message, index) => (
          <motion.article
            key={message.id}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.24, delay: reduced ? 0 : Math.min(index * 0.025, 0.16), ease: EASE }}
            className={message.role === 'user' ? 'ml-5 border-l border-gold/50 bg-midnight/65 px-3 py-2.5' : 'mr-2 border-l border-aviation/55 px-3 py-2.5'}
          >
            <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-soft/50">
              {message.role === 'user' ? <UserRound size={11} aria-hidden="true" /> : <Bot size={11} aria-hidden="true" />}
              {message.role === 'user' ? 'You' : 'AeroMind'}
            </div>
            <p className="mt-1.5 whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-soft/85">{message.content}</p>
            {message.references.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Cited journey facts">
                {message.references.map((reference) => (
                  <button
                    key={reference.reference_id}
                    type="button"
                    onClick={() => onCitation(reference.reference_id)}
                    className="max-w-full rounded-[2px] border border-aviation/30 bg-ocean/35 px-2 py-1 text-left font-mono text-[10px] text-aviation underline decoration-aviation/40 underline-offset-2 hover:border-gold/50 hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                    title={referenceLabel(reference)}
                  >
                    <span className="line-clamp-2">{referenceLabel(reference)}</span>
                  </button>
                ))}
              </div>
            )}
            {message.notice && (
              <p className="mt-3 border-t border-soft/10 pt-2 font-sans text-[11px] leading-relaxed text-soft/55">{message.notice}</p>
            )}
          </motion.article>
        ))}
        {ask.isPending && (
          <div role="status" className="mr-2 border-l border-aviation/55 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-soft/50">AeroMind is checking the journey…</p>
            <Skeleton className="mt-2 h-8 w-4/5" />
          </div>
        )}
      </div>

      {requestError && (
        <div role="alert" className="mx-4 mb-3 border-l border-status-cancelled/70 pl-3 sm:mx-5">
          <p className="font-sans text-xs leading-relaxed text-red-100">{requestError}</p>
          {lastRequest && (
            <Button type="button" variant="ghost" size="sm" className="mt-1" onClick={() => send(lastRequest.message, false)}>
              <RotateCcw size={12} aria-hidden="true" /> Try again
            </Button>
          )}
        </div>
      )}

      {!historyQuery.isError && (
        <div className="border-t border-soft/10 px-4 py-4 sm:px-5">
          <p className="mb-2 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-soft/45">
            <CircleHelp size={11} aria-hidden="true" /> Suggested questions
          </p>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((question) => (
              <button
                key={question}
                type="button"
                disabled={ask.isPending}
                onClick={() => send(question)}
                className="rounded-[2px] border border-soft/15 px-2 py-1.5 text-left font-sans text-[11px] leading-snug text-soft/70 hover:border-gold/50 hover:text-gold disabled:opacity-45"
              >
                {question}
              </button>
            ))}
          </div>
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              send(draft)
            }}
          >
            <div className="min-w-0 flex-1">
              <label htmlFor="journey-assistant-message" className="sr-only">Ask a question about this journey</label>
              <textarea
                id="journey-assistant-message"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.shiftKey) {
                    event.preventDefault()
                    send(draft)
                  }
                }}
                rows={2}
                maxLength={4000}
                disabled={ask.isPending}
                placeholder="Ask about the connection or a flight…"
                className="max-h-32 min-h-12 w-full resize-y rounded-[2px] border border-soft/20 bg-midnight px-3 py-2 font-sans text-xs text-soft placeholder:text-soft/35 focus:border-gold focus:outline-none disabled:opacity-60"
              />
              <p className="mt-1 font-mono text-[9px] text-soft/35">Enter to send · Shift+Enter for a new line</p>
            </div>
            <Button type="submit" size="sm" aria-label="Send question" disabled={ask.isPending || !draft.trim()}>
              <ArrowUp size={14} aria-hidden="true" />
            </Button>
          </form>
        </div>
      )}
    </aside>
  )
}
