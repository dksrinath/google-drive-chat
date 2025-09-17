"use client"

import { useState } from "react"
import { useSession } from "next-auth/react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Trash2, AlertTriangle, Shield, CheckCircle, XCircle } from "lucide-react"
import { toast } from "sonner"

interface DataSummary {
  messages: {
    count: number
    oldest: string | null
    newest: string | null
  }
  settings: {
    hasCustomSettings: boolean
    themes: string[]
    preferences: string[]
  }
}

export function DangerZone() {
  const { data: session } = useSession()
  const [isLoading, setIsLoading] = useState(false)
  const [confirmText, setConfirmText] = useState("")
  const [includeMessages, setIncludeMessages] = useState(true)
  const [includeSettings, setIncludeSettings] = useState(true)
  const [dataSummary, setDataSummary] = useState<DataSummary | null>(null)
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const [clearResult, setClearResult] = useState<{
    success: boolean
    message: string
    dataCleared?: { messages: boolean; settings: boolean }
  } | null>(null)

  const fetchDataSummary = async () => {
    try {
      const response = await fetch("/api/clear-data")
      const data = await response.json()

      if (data.success) {
        setDataSummary(data.dataSummary)
      } else {
        toast.error("Failed to load data summary")
      }
    } catch (error) {
      console.error("Error fetching data summary:", error)
      toast.error("Failed to load data summary")
    }
  }

  const handleClearData = async () => {
    if (!session) {
      toast.error("You must be signed in to clear data")
      return
    }

    if (confirmText !== "CLEAR ALL DATA") {
      toast.error("Please type 'CLEAR ALL DATA' to confirm")
      return
    }

    if (!includeMessages && !includeSettings) {
      toast.error("Please select at least one type of data to clear")
      return
    }

    setIsLoading(true)
    setClearResult(null)

    try {
      const response = await fetch("/api/clear-data", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          confirmText,
          includeMessages,
          includeSettings,
        }),
      })

      const data = await response.json()

      if (data.success) {
        setClearResult({
          success: true,
          message: data.message,
          dataCleared: data.dataCleared,
        })
        toast.success("Data cleared successfully")

        // Reset form
        setConfirmText("")
        setShowConfirmDialog(false)

        // Refresh data summary
        await fetchDataSummary()
      } else {
        setClearResult({
          success: false,
          message: data.error || "Failed to clear data",
        })
        toast.error(data.error || "Failed to clear data")
      }
    } catch (error) {
      console.error("Error clearing data:", error)
      setClearResult({
        success: false,
        message: "An error occurred while clearing data",
      })
      toast.error("An error occurred while clearing data")
    } finally {
      setIsLoading(false)
    }
  }

  const getDataSummaryText = () => {
    if (!dataSummary) return "Loading..."

    const parts = []
    if (includeMessages && dataSummary.messages.count > 0) {
      parts.push(`${dataSummary.messages.count} messages`)
    }
    if (includeSettings && dataSummary.settings.hasCustomSettings) {
      parts.push("custom settings and preferences")
    }

    return parts.length > 0 ? parts.join(" and ") : "no data"
  }

  if (!session) {
    return null
  }

  return (
    <Card className="border-destructive/50">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-destructive">
          <Trash2 className="h-5 w-5" />
          Danger Zone
        </CardTitle>
        <CardDescription>
          Irreversible actions that affect your account
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Data Summary */}
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label className="text-base">Data Summary</Label>
            <p className="text-sm text-muted-foreground">
              See what data will be affected before clearing
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchDataSummary}
            disabled={isLoading}
          >
            Load Summary
          </Button>
        </div>

        {dataSummary && (
          <Alert>
            <Shield className="h-4 w-4" />
            <AlertDescription>
              <div className="space-y-2">
                {includeMessages && (
                  <div>
                    <strong>Messages:</strong> {dataSummary.messages.count} total
                    {dataSummary.messages.oldest && dataSummary.messages.newest && (
                      <span className="text-sm text-muted-foreground ml-2">
                        (from {new Date(dataSummary.messages.oldest).toLocaleDateString()} to{" "}
                        {new Date(dataSummary.messages.newest).toLocaleDateString()})
                      </span>
                    )}
                  </div>
                )}
                {includeSettings && (
                  <div>
                    <strong>Settings:</strong>{" "}
                    {dataSummary.settings.hasCustomSettings
                      ? "Custom preferences and themes"
                      : "Default settings only"}
                  </div>
                )}
              </div>
            </AlertDescription>
          </Alert>
        )}

        {/* Clear Data Section */}
        <div className="space-y-4 pt-4 border-t">
          <div className="space-y-3">
            <Label className="text-base text-destructive">Clear All Data</Label>
            <p className="text-sm text-muted-foreground">
              Permanently delete all your messages and settings. This action cannot be undone.
            </p>
          </div>

          {/* Data Type Selection */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <Checkbox
                id="messages"
                checked={includeMessages}
                onCheckedChange={(checked) => setIncludeMessages(checked as boolean)}
              />
              <Label htmlFor="messages" className="text-sm">
                Clear all messages and conversation history
              </Label>
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox
                id="settings"
                checked={includeSettings}
                onCheckedChange={(checked) => setIncludeSettings(checked as boolean)}
              />
              <Label htmlFor="settings" className="text-sm">
                Clear all settings and preferences
              </Label>
            </div>
          </div>

          {/* Confirmation Dialog */}
          <AlertDialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
            <AlertDialogTrigger asChild>
              <Button
                variant="destructive"
                size="sm"
                disabled={!includeMessages && !includeSettings}
              >
                Clear Data
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2 text-destructive">
                  <AlertTriangle className="h-5 w-5" />
                  Confirm Data Deletion
                </AlertDialogTitle>
                <AlertDialogDescription asChild>
                  <div className="space-y-4">
                    <Alert variant="destructive">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription>
                        This will permanently delete {getDataSummaryText()}. This action cannot be undone.
                      </AlertDescription>
                    </Alert>

                    <div className="space-y-2">
                      <Label htmlFor="confirm-input" className="text-sm font-medium">
                        Type &quot;CLEAR ALL DATA&quot; to confirm:
                      </Label>
                      <Input
                        id="confirm-input"
                        value={confirmText}
                        onChange={(e) => setConfirmText(e.target.value)}
                        placeholder="&quot;CLEAR ALL DATA&quot;"
                        className="font-mono"
                      />
                    </div>
                  </div>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleClearData}
                  disabled={confirmText !== "CLEAR ALL DATA" || isLoading}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {isLoading ? "Clearing..." : "Yes, Clear All Data"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>

        {/* Result Display */}
        {clearResult && (
          <Alert variant={clearResult.success ? "default" : "destructive"}>
            {clearResult.success ? (
              <CheckCircle className="h-4 w-4" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
            <AlertDescription>
              <div className="space-y-1">
                <p className="font-medium">{clearResult.message}</p>
                {clearResult.dataCleared && (
                  <div className="text-sm text-muted-foreground">
                    Cleared: {[
                      clearResult.dataCleared.messages && "messages",
                      clearResult.dataCleared.settings && "settings",
                    ].filter(Boolean).join(", ")}
                  </div>
                )}
              </div>
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}