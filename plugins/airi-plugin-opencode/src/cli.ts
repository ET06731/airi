import { argv, exit } from 'node:process'

import debug from 'debug'

import { Format, LogLevel, LogLevelString, useLogg } from '@guiiai/logg'
import { Client } from '@proj-airi/server-sdk'
import { cac } from 'cac'

import { name, version } from '../package.json'
// import { createOpencodeClient } from '@opencode-ai/sdk'
import { createOpencodeClient } from './client-polyfill'
import { resolveComma, toArray } from './utils/general'

/**
 * OpenCode SDK 消息部分类型
 */
interface OpencodePart {
  type: string
  text?: string
  [key: string]: unknown
}

/**
 * OpenCode SDK 消息类型
 */
interface OpencodeMessage {
  info: {
    id: string
    role: 'user' | 'assistant'
    [key: string]: unknown
  }
  parts: OpencodePart[]
  [key: string]: unknown
}

/**
 * OpenCode SDK 事件类型
 */
interface OpencodeEvent {
  type: string
  properties: Record<string, unknown>
}

interface Options {
  opencodeUrl?: string
  airiUrl?: string
  session?: string
  debug?: boolean | string | string[]
  logLevel?: LogLevelString.Log | LogLevelString.Warning | LogLevelString.Error
  quiet?: boolean
}

// 需要转发给 AIRI 的事件类型
const FORWARDED_EVENT_TYPES = new Set([
  'message.created',
  'message.updated',
  'message.completed',
])

let logger = useLogg(name).withLogLevel(LogLevel.Log).withFormat(Format.Pretty)

const cli = cac('airi-plugin-opencode')
cli.help().version(version)

cli
  .command('start', 'Start OpenCode bridge service to connect AIRI and OpenCode', { ignoreOptionDefaultValue: true })
  .option('--opencode-url <url>', 'OpenCode server URL', { default: 'http://localhost:4096' })
  .option('--airi-url <url>', 'AIRI server WebSocket URL', { default: 'ws://localhost:6121/ws' })
  .option('--session <id>', 'OpenCode session ID to connect to')
  .option('--debug [feat]', 'Show debug logs')
  .option('-l, --logLevel <level>', 'Set log level: info, warn, error, silent')
  .option('--quiet', 'Suppress all logs')
  .action(async (flags: Options) => {
    if (flags?.quiet) {
      logger = logger.withLogLevel(-1 as LogLevel)
    }
    else {
      logger = logger.withLogLevelString(flags?.logLevel ?? LogLevelString.Log)
    }

    const opencodeUrl = flags.opencodeUrl ?? 'http://localhost:4096'
    const airiUrl = flags.airiUrl ?? 'ws://localhost:6121/ws'

    logger.log(`Connecting to OpenCode at ${opencodeUrl}...`)
    logger.log(`Connecting to AIRI at ${airiUrl}...`)

    // 1. 创建 OpenCode 客户端
    const opencodeClient = createOpencodeClient({
      baseUrl: opencodeUrl,
    })

    // 2. 创建 AIRI 客户端
    const airiClient = new Client({
      name: 'proj-airi:plugin-opencode',
      url: airiUrl,
      autoConnect: false,
    })

    await airiClient.connect()
    logger.log('Connected to AIRI server')

    // 3. 获取或创建 OpenCode 会话
    let sessionId = flags.session
    if (!sessionId) {
      try {
        const response = await opencodeClient.session.list()
        // 兼容直接返回数组或 { data: [] } 的情况
        const sessions = Array.isArray(response) ? response : response.data

        if (sessions && sessions.length > 0) {
          sessionId = sessions[0].id
          logger.log(`Using existing session: ${sessionId}`)
        }
        else {
          const newSession = await opencodeClient.session.create({
            body: { title: `AIRI Bridge - ${new Date().toISOString()}` },
          })
          sessionId = newSession.data.id
          logger.log(`Created new session: ${sessionId}`)
        }
      }
      catch (error) {
        logger.withError(error).error('Failed to get/create OpenCode session')
        exit(1)
      }
    }

    // 4. 监听 AIRI 事件，转发到 OpenCode
    airiClient.onEvent('input:text', async (event) => {
      try {
        logger.log(`Forwarding AIRI input to OpenCode: ${event.data.text.slice(0, 50)}...`)
        await opencodeClient.session.prompt({
          path: { id: sessionId! },
          body: {
            parts: [{ type: 'text', text: event.data.text }],
          },
        })
      }
      catch (error) {
        logger.withError(error).error('Failed to send prompt to OpenCode')
      }
    })

    // 5. 订阅 OpenCode 事件流，转发到 AIRI
    try {
      const events = await opencodeClient.event.subscribe()
      logger.log('Subscribed to OpenCode events')

      for await (const event of events.stream as AsyncIterable<OpencodeEvent>) {
        // 过滤事件类型
        if (!FORWARDED_EVENT_TYPES.has(event.type)) {
          continue
        }

        logger.log(`Received OpenCode event: ${event.type}`)

        // 处理消息事件
        if (event.type === 'message.created' || event.type === 'message.completed') {
          // 使用 unknown 进行中间转换，避免类型错误
          const props = event.properties as unknown as { message?: OpencodeMessage }
          const message = props.message

          // 严格空值检查
          if (!message || !message.info) {
            continue
          }

          if (message.info.role === 'user') {
            // 用户消息 - 转发为 AIRI input:text
            const text = extractTextFromParts(message.parts)
            if (text) {
              airiClient.send({
                type: 'input:text',
                data: { text },
              })
            }
          }
          else if (message.info.role === 'assistant') {
            // 助手消息 - 转发为 AIRI output
            const text = extractTextFromParts(message.parts)
            if (text) {
              airiClient.send({
                type: 'output:gen-ai:chat:message',
                data: {
                  message: {
                    role: 'assistant',
                    content: text,
                  },
                },
              })
            }
          }
        }
      }
    }
    catch (error) {
      logger.withError(error).error('Failed to subscribe to OpenCode events')
      exit(1)
    }
  })

cli
  .command('send <prompt>', 'Send a prompt to OpenCode', { ignoreOptionDefaultValue: true })
  .option('--opencode-url <url>', 'OpenCode server URL', { default: 'http://localhost:4096' })
  .option('--session <id>', 'OpenCode session ID')
  .option('--no-reply', 'Do not wait for AI reply')
  .option('--debug [feat]', 'Show debug logs')
  .option('-l, --logLevel <level>', 'Set log level')
  .option('--quiet', 'Suppress all logs')
  .action(async (prompt: string, flags: Options & { noReply?: boolean }) => {
    if (flags?.quiet) {
      logger = logger.withLogLevel(-1 as LogLevel)
    }
    else {
      logger = logger.withLogLevelString(flags?.logLevel ?? LogLevelString.Log)
    }

    const opencodeUrl = flags.opencodeUrl ?? 'http://localhost:4096'

    const opencodeClient = createOpencodeClient({
      baseUrl: opencodeUrl,
    })

    let sessionId = flags.session
    if (!sessionId) {
      const response = await opencodeClient.session.list()
      const sessions = Array.isArray(response) ? response : response.data

      if (sessions && sessions.length > 0) {
        sessionId = sessions[0].id
      }
      else {
        const newSession = await opencodeClient.session.create({
          body: { title: `AIRI CLI - ${new Date().toISOString()}` },
        })
        sessionId = newSession.data.id
      }
    }

    logger.log(`Sending prompt to session ${sessionId}: ${prompt.slice(0, 50)}...`)

    await opencodeClient.session.prompt({
      path: { id: sessionId! },
      body: {
        noReply: flags.noReply,
        parts: [{ type: 'text', text: prompt }],
      },
    })

    logger.log('Prompt sent successfully')
  })

/**
 * 从消息部分中提取文本内容
 */
function extractTextFromParts(parts: OpencodePart[] | undefined): string {
  if (!parts || !Array.isArray(parts)) {
    return ''
  }

  return parts
    .filter(part => part.type === 'text' && typeof part.text === 'string')
    .map(part => part.text!)
    .join('\n')
}

export async function runCLI(): Promise<void> {
  cli.parse(argv, { run: false })

  if (cli.options.debug) {
    let namespace: string
    if (cli.options.debug === true) {
      namespace = `${name}:*`
    }
    else {
      // support debugging multiple flags with comma-separated list
      namespace = resolveComma(toArray(cli.options.debug))
        .map(v => `${name}:${v}`)
        .join(',')
    }

    const enabled = debug.disable()
    if (enabled)
      namespace += `,${enabled}`

    debug.enable(namespace)
    debug(`${name}:debug`)('Debugging enabled', namespace)
  }

  try {
    await cli.runMatchedCommand()
  }
  catch (error) {
    logger.withError(error).error('running failed')
    exit(1)
  }
}
