import http from 'node:http'

import { randomUUID } from 'node:crypto'

const PORT = 4096
const activeConnections = new Set<http.ServerResponse>()
const sessions = new Map<string, any>()

const server = http.createServer(async (req, res) => {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url || '/', `http://localhost:${PORT}`)
  console.log(`${req.method} ${url.pathname}`)

  // Get Body
  const buffers = []
  for await (const chunk of req) {
    buffers.push(chunk)
  }
  const body = buffers.length ? JSON.parse(Buffer.concat(buffers).toString()) : {}

  // API Routes

  // POST /session - Create Session
  if (req.method === 'POST' && url.pathname === '/session') {
    const id = randomUUID()
    const session = { id, title: body.title || 'Mock Session', created_at: new Date().toISOString() }
    sessions.set(id, session)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: session }))
    return
  }

  // GET /session - List Sessions
  if (req.method === 'GET' && url.pathname === '/session') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    // Return array wrapped in data, or just array? SDK seems to handle both.
    // Let's use array directly as that's what we saw in some docs, or wrapped.
    // Based on my shim, I supported both. Let's return array.
    res.end(JSON.stringify(Array.from(sessions.values())))
    return
  }

  // POST /session/:id/prompt - Send Prompt
  if (req.method === 'POST' && url.pathname.match(/\/session\/[\w-]+\/prompt/)) {
    const sessionId = url.pathname.split('/')[2]

    // Simulate Assistant Reply asynchronously
    setTimeout(() => {
      const userText = body.parts?.[0]?.text || 'User message'

      // 1. Emit User Message Event
      broadcastEvent('message.created', {
        message: {
          info: { id: randomUUID(), role: 'user', session_id: sessionId },
          parts: [{ type: 'text', text: userText }],
        },
      })

      if (!body.noReply) {
        // 2. Emit Assistant Reply Event
        setTimeout(() => {
          broadcastEvent('message.created', {
            message: {
              info: { id: randomUUID(), role: 'assistant', session_id: sessionId },
              parts: [{ type: 'text', text: `Echo from Mock Server: "${userText}"` }],
            },
          })

          broadcastEvent('message.completed', {
            message: {
              info: { id: randomUUID(), role: 'assistant', session_id: sessionId },
              parts: [{ type: 'text', text: `Echo from Mock Server: "${userText}"` }],
            },
          })
        }, 500)
      }
    }, 100)

    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ data: { status: 'queued' } }))
    return
  }

  // GET /event/subscribe - SEE Stream
  if (req.method === 'GET' && url.pathname === '/event/subscribe') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    })

    res.write(`: connected\n\n`)
    activeConnections.add(res)
    console.log('Client subscribed to events')

    req.on('close', () => {
      activeConnections.delete(res)
      console.log('Client unsubscribed')
    })
    return
  }

  res.writeHead(404)
  res.end('Not Found')
})

function broadcastEvent(type: string, properties: any) {
  const event = JSON.stringify({ type, properties })
  for (const client of activeConnections) {
    client.write(`data: ${event}\n\n`)
  }
}

server.listen(PORT, () => {
  console.log(`Mock OpenCode Server running at http://localhost:${PORT}`)
})
