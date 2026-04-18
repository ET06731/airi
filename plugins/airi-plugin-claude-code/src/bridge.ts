import type { Client } from '@proj-airi/server-sdk'

import type { ClaudeCodeExecutorOptions } from './executor'
import type { ClaudeCodeEvents, ClaudeCodeResponseEvents } from './types'

import { ClaudeCodeExecutor } from './executor'

export interface BidirectionalBridgeOptions extends ClaudeCodeExecutorOptions {
  /**
   * Whether to automatically start listening when created
   * @default true
   */
  autoStart?: boolean
}

/**
 * Bidirectional bridge between AIRI and Claude Code
 *
 * This bridge allows:
 * 1. Forwarding user prompts from Claude Code to AIRI (via hooks)
 * 2. Executing prompts from AIRI in Claude Code (via SDK)
 */
export class BidirectionalBridge {
  private executor: ClaudeCodeExecutor
  private isListening = false

  constructor(
    private readonly client: Client<ClaudeCodeEvents & ClaudeCodeResponseEvents>,
    private readonly options: BidirectionalBridgeOptions = {},
  ) {
    this.executor = new ClaudeCodeExecutor(client, options)
  }

  /**
   * Start listening for AIRI events
   */
  start(): void {
    if (this.isListening) {
      return
    }

    this.isListening = true

    // Listen for execute requests from AIRI
    this.client.onEvent('claude-code:execute' as any, async (event) => {
      const data = event.data as ClaudeCodeEvents['claude-code:execute']
      try {
        await this.executor.execute(data)
      }
      catch (error) {
        this.log('error', 'Failed to execute Claude Code prompt', { error })
      }
    })

    // Listen for abort requests from AIRI
    this.client.onEvent('claude-code:abort' as any, (event) => {
      const data = event.data as ClaudeCodeEvents['claude-code:abort']
      this.executor.abort(data.requestId)
    })

    this.log('info', 'Bidirectional bridge started')
  }

  /**
   * Stop listening and abort all active executions
   */
  async stop(): Promise<void> {
    if (!this.isListening) {
      return
    }

    this.isListening = false
    this.executor.abort()
    await this.executor.waitForAll()

    // Clean up event listeners
    this.client.offEvent('claude-code:execute' as any)
    this.client.offEvent('claude-code:abort' as any)

    this.log('info', 'Bidirectional bridge stopped')
  }

  /**
   * Execute a prompt directly (bypass AIRI event system)
   */
  async execute(params: ClaudeCodeEvents['claude-code:execute']): Promise<void> {
    return this.executor.execute(params)
  }

  private log(level: 'debug' | 'info' | 'warn' | 'error', message: string, data?: unknown) {
    this.options.onLog?.(level, `[BidirectionalBridge] ${message}`, data)
  }
}

/**
 * Create a bidirectional bridge between AIRI and Claude Code
 */
export function createBidirectionalBridge(
  client: Client<ClaudeCodeEvents & ClaudeCodeResponseEvents>,
  options: BidirectionalBridgeOptions = {},
): BidirectionalBridge {
  const bridge = new BidirectionalBridge(client, options)

  if (options.autoStart !== false) {
    bridge.start()
  }

  return bridge
}
