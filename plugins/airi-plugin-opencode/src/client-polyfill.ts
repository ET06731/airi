// import { fetch } from 'undici'

const fetch = globalThis.fetch

export interface OpencodeConfig {
  baseUrl: string
}

export function createOpencodeClient(config: OpencodeConfig) {
  const baseUrl = config.baseUrl.replace(/\/$/, '')

  return {
    session: {
      async list() {
        const res = await fetch(`${baseUrl}/session`)
        if (!res.ok)
          throw new Error(`Failed to list sessions: ${res.statusText}`)
        const data = await res.json()
        return { data }
      },
      async create(params: { body: { title?: string } }) {
        const res = await fetch(`${baseUrl}/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params.body),
        })
        if (!res.ok)
          throw new Error(`Failed to create session: ${res.statusText}`)
        const data = await res.json()
        return { data } // Mock server returns {data: session}
      },
      async prompt(params: { path: { id: string }, body: any }) {
        const res = await fetch(`${baseUrl}/session/${params.path.id}/prompt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params.body),
        })
        if (!res.ok)
          throw new Error(`Failed to prompt: ${res.statusText}`)
        return await res.json()
      },
    },
    event: {
      async subscribe() {
        const res = await fetch(`${baseUrl}/event/subscribe`)
        if (!res.ok)
          throw new Error(`Failed to subscribe: ${res.statusText}`)
        if (!res.body)
          throw new Error('No response body')

        // Simple SSE stream parser for Node.js
        const stream = (async function* () {
          const reader = res.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ''

          try {
            while (true) {
              const { done, value } = await reader.read()
              if (done)
                break

              buffer += decoder.decode(value, { stream: true })
              const lines = buffer.split('\n\n')
              buffer = lines.pop() || ''

              for (const line of lines) {
                if (line.startsWith('data: ')) {
                  try {
                    yield JSON.parse(line.slice(6))
                  }
                  catch (e) {
                    console.error('Failed to parse event:', e)
                  }
                }
              }
            }
          }
          finally {
            reader.releaseLock()
          }
        })()

        return { stream }
      },
    },
  }
}
