import type { Options as ClaudeAgentOptions, SDKMessage, SDKResultMessage } from '@anthropic-ai/claude-agent-sdk'
import type { Client as ServerClient } from '@proj-airi/server-sdk'

import type { ClaudeCodeEvents, ClaudeCodeResponseEvents } from './types'

// Import query at runtime to avoid bundling issues with the SDK
let queryFn: typeof import('@anthropic-ai/claude-agent-sdk').query | undefined

async function getQueryFn() {
  if (!queryFn) {
    const sdk = await import('@anthropic-ai/claude-agent-sdk')
    queryFn = sdk.query
  }
  return queryFn
}

export interface ClaudeCodeExecutorOptions {
  /**
   * Default working directory for Claude Code execution
   */
  defaultCwd?: string

  /**
   * Default list of allowed tools
   */
  defaultAllowedTools?: string[]

  /**
   * Default permission mode
   */
  defaultPermissionMode?: ClaudeAgentOptions['permissionMode']

  /**
   * Callback for log messages
   */
  onLog?: (level: 'debug' | 'info' | 'warn' | 'error', message: string, data?: unknown) => void
}

type Client = ServerClient<ClaudeCodeEvents & ClaudeCodeResponseEvents>

/**
 * Executor that can run Claude Code programmatically
 */
export class ClaudeCodeExecutor {
  private abortControllers = new Map<string, AbortController>()
  private activeExecutions = new Map<string, Promise<void>>()

  constructor(
    private readonly client: Client,
    private readonly options: ClaudeCodeExecutorOptions = {},
  ) {}

  private log(level: 'debug' | 'info' | 'warn' | 'error', message: string, data?: unknown) {
    this.options.onLog?.(level, message, data)
  }

  /**
   * Execute a prompt in Claude Code
   */
  async execute(params: ClaudeCodeEvents['claude-code:execute']): Promise<void> {
    const requestId = params.requestId || this.generateRequestId()
    const cwd = params.cwd || this.options.defaultCwd || process.cwd()
    const allowedTools = params.allowedTools || this.options.defaultAllowedTools

    this.log('info', `Starting Claude Code execution`, { requestId, prompt: params.prompt.slice(0, 100) })

    const abortController = new AbortController()
    this.abortControllers.set(requestId, abortController)

    const executionPromise = this.runExecution(requestId, {
      prompt: params.prompt,
      cwd,
      allowedTools,
      maxTurns: params.maxTurns,
      abortController,
    })

    this.activeExecutions.set(requestId, executionPromise)

    try {
      await executionPromise
    }
    finally {
      this.abortControllers.delete(requestId)
      this.activeExecutions.delete(requestId)
    }
  }

  private async runExecution(
    requestId: string,
    params: {
      prompt: string
      cwd: string
      allowedTools?: string[]
      maxTurns?: number
      abortController: AbortController
    },
  ): Promise<void> {
    const query = await getQueryFn()

    try {
      const queryInstance = query({
        prompt: params.prompt,
        options: {
          cwd: params.cwd,
          abortController: params.abortController,
          allowedTools: params.allowedTools,
          maxTurns: params.maxTurns,
          permissionMode: this.options.defaultPermissionMode || 'default',
          includePartialMessages: true,
          // Use SDK isolation mode for programmatic use
          settingSources: [],
        },
      })

      let sessionId = ''
      let lastResultMessage: SDKResultMessage | undefined

      // Notify that execution has started
      for await (const message of queryInstance) {
        // Extract session ID from first message
        if (!sessionId && 'session_id' in message) {
          sessionId = message.session_id
          this.sendToAiri('claude-code:started', { requestId, sessionId })
        }

        // Track result messages
        if (message.type === 'result') {
          lastResultMessage = message as SDKResultMessage
        }

        // Forward all messages to AIRI
        this.sendToAiri('claude-code:message', { requestId, message })

        // Log important events
        this.logMessage(message)
      }

      // Determine final result from the last result message
      const isSuccess = lastResultMessage?.subtype === 'success'

      this.sendToAiri('claude-code:completed', {
        requestId,
        sessionId,
        result: isSuccess ? 'success' : 'error',
        summary: this.getResultSummary(lastResultMessage),
      })

      this.log('info', `Claude Code execution completed`, { requestId, result: isSuccess ? 'success' : 'error' })
    }
    catch (error) {
      const isAborted = params.abortController.signal.aborted

      this.sendToAiri('claude-code:completed', {
        requestId,
        sessionId: '',
        result: isAborted ? 'aborted' : 'error',
        summary: isAborted ? 'Execution aborted' : String(error),
      })

      if (!isAborted) {
        this.log('error', `Claude Code execution failed`, { requestId, error })
        throw error
      }
      else {
        this.log('info', `Claude Code execution aborted`, { requestId })
      }
    }
  }

  /**
   * Abort an active execution
   */
  abort(requestId?: string): void {
    if (requestId) {
      const controller = this.abortControllers.get(requestId)
      if (controller) {
        controller.abort()
        this.log('info', `Aborting execution`, { requestId })
      }
    }
    else {
      // Abort all active executions
      for (const [id, controller] of this.abortControllers) {
        controller.abort()
        this.log('info', `Aborting execution`, { requestId: id })
      }
    }
  }

  /**
   * Wait for all active executions to complete
   */
  async waitForAll(): Promise<void> {
    await Promise.allSettled(this.activeExecutions.values())
  }

  private sendToAiri<E extends keyof ClaudeCodeResponseEvents>(
    type: E,
    data: ClaudeCodeResponseEvents[E],
  ): void {
    this.client.send({
      type: type as any,
      data: data as any,
    })
  }

  private logMessage(message: SDKMessage): void {
    if (message.type === 'assistant') {
      const textBlocks = message.message.content.filter(
        (block): block is Extract<typeof block, { type: 'text' }> => block.type === 'text',
      )
      for (const block of textBlocks) {
        this.log('debug', `[Claude] ${block.text.slice(0, 200)}${block.text.length > 200 ? '...' : ''}`)
      }
    }
    else if (message.type === 'system' && message.subtype === 'status') {
      this.log('debug', `[Status] ${message.status}`)
    }
  }

  private getResultSummary(result: SDKResultMessage | undefined): string {
    if (!result) {
      return 'No result received'
    }
    if (result.subtype === 'success') {
      return result.result || 'Completed successfully'
    }
    else {
      return result.errors?.join('; ') || 'Unknown error'
    }
  }

  private generateRequestId(): string {
    return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
  }
}
