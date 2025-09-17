import { BaseAgent, type AgentContext, type AgentResponse } from "./base-agent"
import { createDriveService, type DriveFile } from "@/lib/google-drive"

export interface ActionContext extends AgentContext {
  action: "delete_files" | "confirm_action" | "cancel_action"
  files?: DriveFile[]
  actionId?: string
  confirmed?: boolean
  accessToken?: string
  refreshToken?: string
}

export class ActionAgent extends BaseAgent {
  private pendingActions = new Map<string, { files: DriveFile[]; type: string }>()

  constructor() {
    super("ActionAgent")
  }

  async process(context: AgentContext): Promise<AgentResponse> {
    try {
      const actionContext = context as ActionContext

      switch (actionContext.action) {
        case "delete_files":
          return await this.handleDeleteFiles(actionContext)

        case "confirm_action":
          return await this.handleConfirmAction(actionContext)

        case "cancel_action":
          return await this.handleCancelAction(actionContext)

        default:
          return {
            success: false,
            message: "Unknown action requested",
          }
      }
    } catch (error: any) {
      this.log(`Error during action processing: ${error.message}`, "error")
      return {
        success: false,
        message: `I encountered an error while processing the action: ${error.message}`,
      }
    }
  }

  private async handleDeleteFiles(context: ActionContext): Promise<AgentResponse> {
    if (!context.files || context.files.length === 0) {
      return {
        success: false,
        message: "No files specified for deletion",
      }
    }

    // Create action ID and store pending action
    const actionId = `delete_${Date.now()}`
    this.pendingActions.set(actionId, {
      files: context.files,
      type: "delete",
    })

    this.log(`Created pending delete action: ${actionId} for ${context.files.length} files`)

    return {
      success: true,
      message: `I found ${context.files.length} PDF file${context.files.length > 1 ? "s" : ""} added today. Please confirm if you want to delete ${context.files.length > 1 ? "them" : "it"}:`,
      data: {
        actionCard: {
          id: actionId,
          type: "delete",
          title: "Confirm Deletion",
          description: `This will permanently delete ${context.files.length} PDF file${context.files.length > 1 ? "s" : ""} from your Google Drive.`,
          files: context.files,
          pending: true,
        },
      },
      requiresConfirmation: true,
      actionId,
    }
  }

  private async handleConfirmAction(context: ActionContext): Promise<AgentResponse> {
    if (!context.actionId) {
      return {
        success: false,
        message: "No action ID provided for confirmation",
      }
    }

    if (!context.accessToken) {
      return {
        success: false,
        message: "Authentication required to complete this action",
      }
    }

    const pendingAction = this.pendingActions.get(context.actionId)
    if (!pendingAction) {
      return {
        success: false,
        message: "Action not found or has expired",
      }
    }

    if (context.confirmed) {
      // Execute the deletion
      const driveService = createDriveService(context.accessToken, context.refreshToken)
      const fileIds = pendingAction.files.map((f) => f.id)

      this.log(`Executing deletion of ${fileIds.length} files`)

      const deleteResults = await driveService.deleteFiles(fileIds)

      // Clean up pending action
      this.pendingActions.delete(context.actionId)

      if (deleteResults.success.length > 0) {
        const successCount = deleteResults.success.length
        const failedCount = deleteResults.failed.length

        let message = `✅ Successfully deleted ${successCount} file${successCount > 1 ? "s" : ""} from your Google Drive.`

        if (failedCount > 0) {
          message += ` However, ${failedCount} file${failedCount > 1 ? "s" : ""} could not be deleted.`

          // Add specific error details for better user feedback
          if (deleteResults.errors && deleteResults.errors.length > 0) {
            const errorSummary = deleteResults.errors.map(err => err.error).join("; ")
            message += ` Details: ${errorSummary}`
          }
        }

        return {
          success: true,
          message,
        }
      } else {
        // All deletions failed
        let errorMessage = "❌ Failed to delete any files."

        if (deleteResults.errors && deleteResults.errors.length > 0) {
          const primaryError = deleteResults.errors[0].error
          if (primaryError.includes("not found")) {
            errorMessage += " The files may have already been deleted or moved."
          } else if (primaryError.includes("Permission")) {
            errorMessage += " Please check your Google Drive permissions."
          } else {
            errorMessage += ` Error: ${primaryError}`
          }
        } else {
          errorMessage += " Please check your Google Drive permissions and try again."
        }

        return {
          success: false,
          message: errorMessage,
        }
      }
    } else {
      // User cancelled
      this.pendingActions.delete(context.actionId)
      return {
        success: true,
        message: "❌ Action cancelled. No files were deleted.",
      }
    }
  }

  private async handleCancelAction(context: ActionContext): Promise<AgentResponse> {
    if (context.actionId) {
      this.pendingActions.delete(context.actionId)
    }

    return {
      success: true,
      message: "❌ Action cancelled. No files were deleted.",
    }
  }

  // Public method to get pending action details
  public getPendingAction(actionId: string) {
    return this.pendingActions.get(actionId)
  }
}
