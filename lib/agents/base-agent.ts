export interface AgentContext {
  message: string
  userId?: string
  sessionId?: string
  accessToken?: string
  refreshToken?: string
  metadata?: Record<string, any>
}

export interface AgentResponse {
  success: boolean
  message: string
  data?: any
  nextAgent?: string
  requiresConfirmation?: boolean
  actionId?: string
}

export abstract class BaseAgent {
  protected name: string

  constructor(name: string) {
    this.name = name
  }

  abstract process(context: AgentContext): Promise<AgentResponse>

  protected log(message: string, level: "info" | "warn" | "error" = "info") {
    console.log(`[${this.name}] ${level.toUpperCase()}: ${message}`)
  }
}
