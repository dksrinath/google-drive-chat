"use client"

import { Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { AlertTriangle, Home } from "lucide-react"
import Link from "next/link"

function AuthErrorContent() {
  const searchParams = useSearchParams()
  const error = searchParams.get("error")

  const getErrorMessage = (error: string | null) => {
    switch (error) {
      case "Configuration":
        return "There is a problem with the server configuration."
      case "AccessDenied":
        return "You denied access to your Google account."
      case "Verification":
        return "The verification token has expired or has already been used."
      default:
        return "An unexpected error occurred during sign in."
    }
  }

  return (
  <div className="min-h-screen flex items-center justify-center bg-black px-3 sm:px-4">
      <Card className="w-full max-w-sm sm:max-w-md">
        <CardHeader className="space-y-2 text-center px-4 sm:px-6">
          <div className="mx-auto w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-red-100 dark:bg-red-900 flex items-center justify-center">
            <AlertTriangle className="h-6 w-6 sm:h-8 sm:w-8 text-red-600 dark:text-red-400" />
          </div>
          <CardTitle className="text-xl sm:text-2xl font-semibold">Authentication Error</CardTitle>
          <CardDescription className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
            Something went wrong during sign in
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 px-4 sm:px-6">
          <Alert variant="destructive">
            <AlertDescription className="text-sm sm:text-base">{getErrorMessage(error)}</AlertDescription>
          </Alert>

          <div className="flex flex-col space-y-2">
            <Button asChild variant="default" className="w-full h-11 sm:h-12">
              <Link href="/auth/signin">Try Again</Link>
            </Button>
            <Button asChild variant="outline" className="w-full h-11 sm:h-12">
              <Link href="/">
                <Home className="h-4 w-4 sm:h-5 sm:w-5 mr-2" />
                <span className="text-sm sm:text-base">Go Home</span>
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export default function AuthError() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <AuthErrorContent />
    </Suspense>
  )
}