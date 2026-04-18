import type { HookInput as ClaudeHookInput, SDKMessage } from '@anthropic-ai/claude-agent-sdk'

/**
 * Re-export Claude SDK types for convenience
 */
export type HookInput = ClaudeHookInput

/**
 * Events that can be received from AIRI Channel Server
 */
export interface ClaudeCodeEvents {
  /**
   * Request to execute a prompt in Claude Code
   */
  'claude-code:execute': {
    /** The prompt to send to Claude Code */
    prompt: string
    /** Optional working directory */
    cwd?: string
    /** List of tools to allow (defaults to all Claude Code tools) */
    allowedTools?: string[]
    /** Maximum number of turns */
    maxTurns?: number
    /** Request ID for tracking responses */
    requestId?: string
  }

  /**
   * Request to abort current Claude Code execution
   */
  'claude-code:abort': {
    /** Request ID to abort */
    requestId?: string
  }
}

/**
 * Events that can be sent to AIRI Channel Server
 */
export interface ClaudeCodeResponseEvents {
  /**
   * Claude Code execution started
   */
  'claude-code:started': {
    requestId: string
    sessionId: string
  }

  /**
   * Claude Code execution progress (streaming message)
   */
  'claude-code:message': {
    requestId: string
    message: SDKMessage
  }

  /**
   * Claude Code execution completed
   */
  'claude-code:completed': {
    requestId: string
    sessionId: string
    result: 'success' | 'error' | 'aborted'
    summary?: string
  }

  /**
   * Claude Code tool use event (forwarded from hooks)
   */
  'claude-code:tool-use': {
    requestId?: string
    toolName: string
    toolInput: unknown
    event: 'pre' | 'post'
  }
}
