import type { AgentContext } from "./base-agent"
import { RetrievalAgent } from "./retrieval-agent"
import { ActionAgent } from "./action-agent"
import { GuardrailAgent } from "./guardrail-agent"

export interface OrchestrationResult {
  success: boolean
  message: string
  files?: any[]
  actionCard?: any
  agentFlow?: string[]
}

export interface OrchestrationContext {
  message: string
  sessionId?: string
  accessToken?: string
}

export class AgentOrchestrator {
  private retrievalAgent: RetrievalAgent
  private actionAgent: ActionAgent
  private guardrailAgent: GuardrailAgent

  constructor() {
    this.retrievalAgent = new RetrievalAgent()
    this.actionAgent = new ActionAgent()
    this.guardrailAgent = new GuardrailAgent()
  }

  async processMessage(
    message: string, 
    sessionId?: string, 
    accessToken?: string,
    refreshToken?: string
  ): Promise<OrchestrationResult> {
    const context: AgentContext = {
      message,
      sessionId,
      accessToken,
      refreshToken,
      metadata: { timestamp: new Date().toISOString() },
    }

    const agentFlow: string[] = []

    try {
      // Step 1: Guardrail check
      agentFlow.push("GuardrailAgent")
      const guardrailResult = await this.guardrailAgent.process(context)

      if (!guardrailResult.success) {
        return {
          success: false,
          message: guardrailResult.message,
          agentFlow,
        }
      }

      // Step 2: Retrieval
      agentFlow.push("RetrievalAgent")
      const retrievalResult = await this.retrievalAgent.process(context)

      if (!retrievalResult.success) {
        return {
          success: false,
          message: retrievalResult.message,
          agentFlow,
        }
      }

      // Step 3: Check if action is needed
      if (retrievalResult.nextAgent === "ActionAgent" && retrievalResult.requiresConfirmation) {
        agentFlow.push("ActionAgent")

        // Additional guardrail check for actions
        const actionGuardrailContext = {
          ...context,
          intent: retrievalResult.data?.intent,
          files: retrievalResult.data?.files,
          action: "delete",
        }

        const actionGuardrailResult = await this.guardrailAgent.process(actionGuardrailContext)

        if (!actionGuardrailResult.success) {
          return {
            success: false,
            message: actionGuardrailResult.message,
            agentFlow,
          }
        }

        // Process action
        const actionContext = {
          ...context,
          action: "delete_files" as const,
          files: retrievalResult.data?.files,
        }

        const actionResult = await this.actionAgent.process(actionContext)

        return {
          success: actionResult.success,
          message: actionResult.message,
          files: retrievalResult.data?.files,
          actionCard: actionResult.data?.actionCard,
          agentFlow,
        }
      }

      // No action needed, return retrieval results
      return {
        success: true,
        message: retrievalResult.message,
        files: retrievalResult.data?.files,
        agentFlow,
      }
    } catch (error: any) {
      console.error("Orchestration error:", error)
      return {
        success: false,
        message: "I encountered an error while processing your request. Please try again.",
        agentFlow,
      }
    }
  }

  async processConfirmation(
    actionId: string, 
    confirmed: boolean, 
    sessionId?: string,
    accessToken?: string,
    refreshToken?: string
  ): Promise<OrchestrationResult> {
    const context = {
      message: confirmed ? "confirm" : "cancel",
      sessionId,
      accessToken,
      refreshToken,
      action: confirmed ? ("confirm_action" as const) : ("cancel_action" as const),
      actionId,
      confirmed,
    }

    const agentFlow = ["ActionAgent"]

    try {
      const actionResult = await this.actionAgent.process(context)

      return {
        success: actionResult.success,
        message: actionResult.message,
        agentFlow,
      }
    } catch (error: any) {
      console.error("Confirmation processing error:", error)
      return {
        success: false,
        message: "I encountered an error while processing your confirmation. Please try again.",
        agentFlow,
      }
    }
  }

  // Get agent status and health
  getAgentStatus() {
    return {
      agents: {
        retrieval: "active",
        action: "active",
        guardrail: "active",
      },
      timestamp: new Date().toISOString(),
    }
  }
}

// Singleton instance
let orchestrator: AgentOrchestrator | null = null

export function getOrchestrator(): AgentOrchestrator {
  if (!orchestrator) {
    orchestrator = new AgentOrchestrator()
  }
  return orchestrator
}
