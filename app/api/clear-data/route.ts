import { type NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { handleAPIError, logError } from "@/lib/error-handler"

interface ClearDataRequest {
  confirmText: string
  includeSettings?: boolean
  includeMessages?: boolean
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user?.email) {
      return NextResponse.json(
        {
          error: "Authentication required. Please sign in to clear your data.",
          success: false,
        },
        { status: 401 },
      )
    }

    const { confirmText, includeSettings = true, includeMessages = true }: ClearDataRequest = await request.json()

    // Security check: require user to type confirmation text
    if (!confirmText || confirmText !== "CLEAR ALL DATA") {
      return NextResponse.json(
        {
          error: "Please type 'CLEAR ALL DATA' to confirm this irreversible action.",
          success: false,
        },
        { status: 400 },
      )
    }

    const userEmail = session.user.email
    const dataCleared = {
      messages: false,
      settings: false,
    }

    // Note: In a real application, you would clear data from your database
    // For this demo, we'll simulate the clearing process

    if (includeMessages) {
      try {
        // Simulate clearing user messages from database
        // In a real app: await db.messages.deleteMany({ userId: session.user.id })
        console.log(`🗑️ Clearing messages for user: ${userEmail}`)
        dataCleared.messages = true
      } catch (error) {
        console.error("Error clearing messages:", error)
        // Continue with settings if messages fail
      }
    }

    if (includeSettings) {
      try {
        // Simulate clearing user settings from database
        // In a real app: await db.settings.deleteMany({ userId: session.user.id })
        console.log(`⚙️ Clearing settings for user: ${userEmail}`)
        dataCleared.settings = true
      } catch (error) {
        console.error("Error clearing settings:", error)
        // Continue even if settings fail
      }
    }

    // Log the data clearing action for audit purposes
    console.log(`✅ Data cleared for user ${userEmail}:`, {
      messages: dataCleared.messages,
      settings: dataCleared.settings,
      timestamp: new Date().toISOString(),
    })

    const successMessage = []
    if (dataCleared.messages) successMessage.push("messages")
    if (dataCleared.settings) successMessage.push("settings")

    return NextResponse.json({
      message: `Successfully cleared your ${successMessage.join(" and ")}. Your account has been reset.`,
      success: true,
      dataCleared,
    })

  } catch (error: any) {
    logError(error, "Clear Data API")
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

// GET endpoint to check what data would be cleared (dry run)
export async function GET() {
  try {
    const session = await getServerSession(authOptions)

    if (!session || !session.user?.email) {
      return NextResponse.json(
        {
          error: "Authentication required.",
          success: false,
        },
        { status: 401 },
      )
    }

    // In a real application, you would query the database to see what data exists
    // For this demo, we'll return mock data
    const dataSummary = {
      messages: {
        count: 0, // Would be: await db.messages.count({ userId: session.user.id })
        oldest: null,
        newest: null,
      },
      settings: {
        hasCustomSettings: false, // Would check if user has custom settings
        themes: [],
        preferences: [],
      },
    }

    return NextResponse.json({
      message: "Data summary retrieved successfully",
      success: true,
      dataSummary,
    })

  } catch (error: any) {
    logError(error, "Clear Data GET")
    const errorInfo = handleAPIError(error)

    return NextResponse.json(
      {
        error: errorInfo.message,
        success: false,
      },
      { status: errorInfo.status || 500 },
    )
  }
}