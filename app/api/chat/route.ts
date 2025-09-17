import { type NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { getOrchestrator } from "@/lib/agents/orchestrator"
import { handleAPIError, logError } from "@/lib/error-handler"

interface ChatRequest {
  message: string
  sessionId?: string
}

interface DriveFile {
  id: string
  name: string
  type: string
  modifiedTime: string
  size?: string
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    
    if (!session || !session.accessToken) {
      return NextResponse.json(
        {
          error: "Authentication required. Please sign in with Google to access your Drive files.",
          success: false,
          aiEnabled: !!process.env.GEMINI_API_KEY,
        },
        { status: 401 },
      )
    }

    const { message, sessionId }: ChatRequest = await request.json()

    if (!message || typeof message !== "string") {
      return NextResponse.json(
        {
          error: "Message is required and must be a string",
          success: false,
          aiEnabled: !!process.env.GEMINI_API_KEY,
        },
        { status: 400 },
      )
    }

    if (message.length > 1000) {
      return NextResponse.json(
        {
          error: "Message is too long. Please keep it under 1000 characters.",
          success: false,
          aiEnabled: !!process.env.GEMINI_API_KEY,
        },
        { status: 400 },
      )
    }

    const orchestrator = getOrchestrator()
    const result = await orchestrator.processMessage(message, sessionId, session.accessToken, session.refreshToken)

    return NextResponse.json({
      message: result.message,
      files: result.files,
      actionCard: result.actionCard,
      agentFlow: result.agentFlow, // For debugging
      success: result.success,
      aiEnabled: !!process.env.GEMINI_API_KEY,
    })
  } catch (error: any) {
    logError(error, "Chat API")
    const errorInfo = handleAPIError(error)

    return NextResponse.json(
      {
        error: errorInfo.message,
        success: false,
        aiEnabled: !!process.env.GEMINI_API_KEY,
        retryable: errorInfo.retryable,
      },
      { status: errorInfo.status || 500 },
    )
  }
}
