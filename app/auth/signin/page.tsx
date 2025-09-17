"use client"

import { signIn, getProviders } from "next-auth/react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Chrome, MessageSquare } from "lucide-react"
import { useEffect, useState } from "react"

export default function SignIn() {
  const [providers, setProviders] = useState<any>(null)

  useEffect(() => {
    ;(async () => {
      const res = await getProviders()
      setProviders(res)
    })()
  }, [])

  return (
  <div className="min-h-screen flex items-center justify-center bg-black px-3 sm:px-4">
      <Card className="w-full max-w-sm sm:max-w-md">
        <CardHeader className="space-y-2 text-center px-4 sm:px-6">
          <div className="mx-auto w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <MessageSquare className="h-6 w-6 sm:h-8 sm:w-8 text-primary" />
          </div>
          <CardTitle className="text-xl sm:text-2xl font-bold tracking-tight">Welcome to Google Drive Chat</CardTitle>
          <CardDescription className="text-sm sm:text-base text-slate-600 dark:text-slate-400">
            Sign in with your Google account to manage your Drive files through natural conversation
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 px-4 sm:px-6">
          {providers?.google && (
            <Button
              variant="outline"
              size="lg"
              className="w-full flex items-center gap-3 h-11 sm:h-12"
              onClick={() => signIn("google", { callbackUrl: "/" })}
            >
              <Chrome className="h-4 w-4 sm:h-5 sm:w-5" />
              <span className="text-sm sm:text-base">Continue with Google</span>
            </Button>
          )}

          <div className="text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            <p>By signing in, you grant access to:</p>
            <ul className="mt-2 space-y-1 text-xs">
              <li>View your Drive file metadata</li>
              <li>Delete files with your permission</li>
              <li>Search and organize your content</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}