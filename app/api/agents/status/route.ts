import { NextResponse } from "next/server"
import { getOrchestrator } from "@/lib/agents/orchestrator"

export async function GET() {
  try {
    const orchestrator = getOrchestrator()
    const status = orchestrator.getAgentStatus()

    return NextResponse.json(status)
  } catch (error) {
    console.error("Agent status error:", error)
    return NextResponse.json({ error: "Failed to get agent status" }, { status: 500 })
  }
}
