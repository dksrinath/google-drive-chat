import { BaseAgent, type AgentContext, type AgentResponse } from "./base-agent"
import type { DriveFile } from "@/lib/google-drive"
import { getGeminiClient } from "@/lib/ai/gemini-client"

export interface GuardrailContext extends AgentContext {
  intent?: string
  files?: DriveFile[]
  action?: string
}

export class GuardrailAgent extends BaseAgent {
  private aiClient: ReturnType<typeof getGeminiClient> | null = null
  private readonly maxFiles: number

  constructor() {
    super("GuardrailAgent")

    this.maxFiles = parseInt(process.env.MAX_DELETE_FILES || "10")

    // Initialize AI client if available
    try {
      if (process.env.GEMINI_API_KEY) {
        this.aiClient = getGeminiClient()
      }
    } catch (error) {
      this.log("AI client not available, using rule-based validation", "warn")
    }
  }

  async process(context: AgentContext): Promise<AgentResponse> {
    try {
      const guardrailContext = context as GuardrailContext

      this.log(`Starting guardrail validation for intent: ${guardrailContext.intent}, action: ${guardrailContext.action}`, "info")

      // Use AI-enhanced validation if available
      if (this.aiClient && guardrailContext.files && guardrailContext.action) {
        this.log("Attempting AI-enhanced validation", "info")
        const aiValidation = await this.validateWithAI(guardrailContext)
        if (!aiValidation.safe) {
          this.log(`AI validation blocked operation: ${aiValidation.blockers.join(", ")}`, "warn")
          return {
            success: false,
            message: `🚫 ${aiValidation.blockers.join(". ")} ${aiValidation.recommendation}`,
          }
        }

        // Log warnings even if operation is safe
        if (aiValidation.warnings.length > 0) {
          this.log(`AI warnings: ${aiValidation.warnings.join(", ")}`, "warn")
        }
      } else {
        this.log("AI validation not available, using rule-based validation only", "info")
      }

      // Fallback to rule-based validation
      this.log("Running rule-based validation", "info")
      const ruleBasedValidation = await this.validateWithRules(guardrailContext)
      if (!ruleBasedValidation.success) {
        this.log(`Rule-based validation failed: ${ruleBasedValidation.message}`, "warn")
        return ruleBasedValidation
      }

      this.log("All guardrail checks passed", "info")
      // All checks passed
      return {
        success: true,
        message: "Operation approved by guardrails",
      }
    } catch (error) {
      const err = error as Error
      this.log(`Error during guardrail check: ${err.message}`, "error")
      return {
        success: false,
        message: "Guardrail validation failed due to an error. Operation blocked for safety.",
      }
    }
  }

  private async validateWithAI(context: GuardrailContext): Promise<{
    safe: boolean
    warnings: string[]
    blockers: string[]
    recommendation: string
  }> {
    try {
      const operation = `${context.action} ${context.files?.length || 0} files`
      const result = await this.aiClient!.validateSafetyAndCompliance(operation, context.files || [], context.message)

      // Check if this is an AI service failure disguised as a validation result
      if (result.blockers.includes("AI validation failed") && result.recommendation === "Please try again") {
        this.log("AI validation service failed, falling back to rule-based validation", "warn")
        return {
          safe: true, // Allow operation to proceed with rule-based validation
          warnings: ["AI validation unavailable - using rule-based checks"],
          blockers: [],
          recommendation: "Proceeding with rule-based validation",
        }
      }

      this.log(`AI validation: ${result.safe ? "SAFE" : "BLOCKED"} - ${result.recommendation}`)
      return result
    } catch (error) {
      const err = error as Error
      this.log(`AI validation failed: ${err.message}`, "warn")

      // Check for specific AI service errors
      if (err.message?.includes("429") || err.message?.includes("Too Many Requests") ||
          err.message?.includes("503") || err.message?.includes("Service Unavailable") ||
          err.message?.includes("quota") || err.message?.includes("overloaded")) {
        this.log("AI service unavailable due to rate limits or overload, falling back to rule-based validation", "warn")
        return {
          safe: true, // Allow operation to proceed with rule-based validation
          warnings: ["AI validation unavailable due to service limits"],
          blockers: [],
          recommendation: "Proceeding with rule-based validation",
        }
      }

      return {
        safe: true, // Default to safe if AI fails
        warnings: ["AI validation unavailable"],
        blockers: [],
        recommendation: "Proceeding with rule-based validation",
      }
    }
  }

  private async validateWithRules(context: GuardrailContext): Promise<AgentResponse> {
    // Check for dangerous operations
    const dangerousOperations = this.checkDangerousOperations(context)
    if (!dangerousOperations.success) {
      return dangerousOperations
    }

    // Validate file operations
    const fileValidation = this.validateFileOperations(context)
    if (!fileValidation.success) {
      return fileValidation
    }

    // Check for bulk operations
    const bulkValidation = this.validateBulkOperations(context)
    if (!bulkValidation.success) {
      return bulkValidation
    }

    return { success: true, message: "Rule-based validation passed" }
  }

  private checkDangerousOperations(context: GuardrailContext): AgentResponse {
    const dangerousPatterns = [
      /delete.*all/i,
      /remove.*everything/i,
      /clear.*drive/i,
      /wipe.*files/i,
      /delete.*\*/i, // Wildcard deletions
    ]

    for (const pattern of dangerousPatterns) {
      if (pattern.test(context.message)) {
        this.log(`Blocked dangerous operation: ${context.message}`, "warn")
        return {
          success: false,
          message:
            "I cannot perform bulk deletion operations for safety reasons. Please specify individual files or use more specific criteria.",
        }
      }
    }

    return { success: true, message: "No dangerous operations detected" }
  }

  private validateFileOperations(context: GuardrailContext): AgentResponse {
    // Check if deletion operation has files
    if (context.intent === "find_pdfs" && context.action === "delete") {
      if (!context.files || context.files.length === 0) {
        return {
          success: false,
          message: "No files found to delete. Operation cancelled for safety.",
        }
      }

      // Warn about large deletions
      if (context.files.length > this.maxFiles) {
        this.log(`Large deletion detected: ${context.files.length} files`, "warn")
        return {
          success: false,
          message: `You're trying to delete ${context.files.length} files at once. For safety, I can only delete up to ${this.maxFiles} files at a time. Please refine your search criteria.`,
        }
      }
    }

    return { success: true, message: "File operations validated" }
  }

  private validateBulkOperations(context: GuardrailContext): AgentResponse {
    // Check for system files or important directories
    if (context.files) {
      const systemFiles = context.files.filter((file) => this.isSystemOrImportantFile(file))

      if (systemFiles.length > 0) {
        this.log(`Blocked system file operation: ${systemFiles.map((f) => f.name).join(", ")}`, "warn")
        return {
          success: false,
          message:
            "I detected system or important files in the selection. I cannot delete these files for safety reasons.",
        }
      }
    }

    return { success: true, message: "Bulk operations validated" }
  }

  private isSystemOrImportantFile(file: DriveFile): boolean {
    const systemPatterns = [
      /^\./, // Hidden files
      /system/i,
      /config/i,
      /backup/i,
      /important/i,
      /critical/i,
      /\.(bak|sys|tmp|log)$/i, // System extensions
    ]

    return systemPatterns.some((pattern) => pattern.test(file.name))
  }

  // Dry run validation - preview what would happen
  public async validateDryRun(context: GuardrailContext): Promise<{
    safe: boolean
    warnings: string[]
    blockers: string[]
    aiInsights?: string
  }> {
    const warnings: string[] = []
    const blockers: string[] = []
    let aiInsights: string | undefined

    // Get AI insights if available
    if (this.aiClient && context.files && context.action) {
      try {
        const aiValidation = await this.validateWithAI(context)
        aiInsights = aiValidation.recommendation
        warnings.push(...aiValidation.warnings)
        blockers.push(...aiValidation.blockers)
      } catch (error) {
        const err = error as Error
        warnings.push(`AI validation unavailable: ${err.message}`)
      }
    }

    // Rule-based checks
    if (context.files && context.files.length > 5) {
      warnings.push(`Large operation: ${context.files.length} files affected`)
    }

    if (context.files) {
      const importantFiles = context.files.filter((f) => /important|critical|backup/i.test(f.name))
      if (importantFiles.length > 0) {
        warnings.push(`Important files detected: ${importantFiles.length}`)
      }
    }

    if (context.files) {
      const recentFiles = context.files.filter((f) => {
        const modifiedTime = new Date(f.modifiedTime)
        const hoursSinceModified = (Date.now() - modifiedTime.getTime()) / (1000 * 60 * 60)
        return hoursSinceModified < 1 // Less than 1 hour old
      })

      if (recentFiles.length > 0) {
        warnings.push(`Recently modified files: ${recentFiles.length}`)
      }
    }

    return {
      safe: blockers.length === 0,
      warnings,
      blockers,
      aiInsights,
    }
  }
}
