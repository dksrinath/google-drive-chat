import { type NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { createDriveService } from "@/lib/google-drive"
import { getOrchestrator } from "@/lib/agents/orchestrator"
import { handleAPIError, logError } from "@/lib/error-handler"

interface ConfirmRequest {
  actionId: string
  confirm: boolean
  fileIds?: string[]
  sessionId?: string
}

interface ConfirmResponse {
  message: string
  success: boolean
  agentFlow?: string[] // For debugging
  error?: string
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    
    if (!session || !session.accessToken) {
      return NextResponse.json(
        {
          error: "Authentication required. Please sign in with Google to complete this action.",
          success: false,
        },
        { status: 401 },
      )
    }

    const { actionId, confirm, fileIds, sessionId }: ConfirmRequest = await request.json()

    if (!actionId || typeof actionId !== "string") {
      return NextResponse.json(
        {
          error: "ActionId is required and must be a string",
          success: false,
        },
        { status: 400 },
      )
    }

    if (typeof confirm !== "boolean") {
      return NextResponse.json(
        {
          error: "Confirm must be a boolean value",
          success: false,
        },
        { status: 400 },
      )
    }

    let response: ConfirmResponse

    if (confirm) {
      if (actionId.startsWith("delete_")) {
        try {
          const driveService = createDriveService(session.accessToken, session.refreshToken)

          // Get file IDs from the action or request
          let filesToDelete: string[] = []

          if (fileIds && Array.isArray(fileIds) && fileIds.length > 0) {
            filesToDelete = fileIds.filter((id) => typeof id === "string" && id.length > 0)
          } else {
            // Fallback: get PDFs added today
            const pdfFiles = await driveService.findPDFsAddedToday()
            filesToDelete = pdfFiles.map((f: any) => f.id)
          }

          if (filesToDelete.length === 0) {
            response = {
              message: "No files found to delete.",
              success: false,
            }
          } else {
            if (filesToDelete.length > 10) {
              response = {
                message: "Cannot delete more than 10 files at once for safety reasons.",
                success: false,
              }
            } else {
              const deleteResults = await driveService.deleteFiles(filesToDelete)

              if (deleteResults.success.length > 0) {
                const successCount = deleteResults.success.length
                const failedCount = deleteResults.failed.length

                let message = `Successfully deleted ${successCount} file${successCount > 1 ? "s" : ""} from your Google Drive.`

                if (failedCount > 0) {
                  message += ` However, ${failedCount} file${failedCount > 1 ? "s" : ""} could not be deleted.`

                  // Add specific error details for better user feedback
                  if (deleteResults.errors && deleteResults.errors.length > 0) {
                    const errorSummary = deleteResults.errors.map(err => err.error).join("; ")
                    message += ` Details: ${errorSummary}`
                  }
                }

                response = {
                  message,
                  success: true,
                }
              } else {
                // All deletions failed
                let errorMessage = "Failed to delete any files."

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

                response = {
                  message: errorMessage,
                  success: false,
                }
              }
            }
          }
        } catch (error: any) {
          logError(error, "Delete operation")
          const errorInfo = handleAPIError(error)
          response = {
            message: `Error deleting files: ${errorInfo.message}`,
            success: false,
            error: errorInfo.message,
          }
        }
      } else {
        const orchestrator = getOrchestrator()
        const result = await orchestrator.processConfirmation(actionId, confirm, sessionId, session.accessToken, session.refreshToken)

        response = {
          message: result.message,
          success: result.success,
          agentFlow: result.agentFlow, // For debugging
        }
      }
    } else {
      response = {
        message: "Action cancelled. No files were deleted.",
        success: true, // Cancellation is a successful operation
      }
    }

    return NextResponse.json(response)
  } catch (error: any) {
    logError(error, "Confirm API")
    const errorInfo = handleAPIError(error)

    return NextResponse.json(
      {
        error: errorInfo.message,
        success: false,
        retryable: errorInfo.retryable,
      },
      { status: errorInfo.status || 500 },
    )
  }
}
