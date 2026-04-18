declare module '@opencode-ai/sdk' {
  export interface OpencodeConfig {
    baseUrl?: string
    [key: string]: any
  }

  export interface Session {
    id: string
    [key: string]: any
  }

  export interface CreateSessionParams {
    body: {
      title?: string
      [key: string]: any
    }
  }

  export interface PromptParams {
    path: { id: string }
    body: {
      parts: Array<{ type: string, text?: string, [key: string]: any }>
      noReply?: boolean
      [key: string]: any
    }
  }

  export interface OpencodeClient {
    session: {
      list(): Promise<{ data: Session[] } | Session[]>
      create(params: CreateSessionParams): Promise<{ data: Session }>
      prompt(params: PromptParams): Promise<any>
    }
    event: {
      subscribe(): Promise<{ stream: AsyncIterable<any> }>
    }
    [key: string]: any
  }

  export function createOpencodeClient(config: OpencodeConfig): OpencodeClient
}
