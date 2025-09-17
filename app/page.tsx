"use client"

import { useSession, signOut } from "next-auth/react"
import { useState, useRef, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Loader2,
  CornerDownLeft,
  FileText,
  Trash2,
  Check,
  X,
  AlertTriangle,
  User,
  LogOut,
  Settings,
  MessageSquare,
  Moon,
  Sun,
  ArrowUp,
  ChevronRight,
} from "lucide-react"
import { useTheme } from "next-themes"
import Link from "next/link"

interface Message {
  id: string
  type: "user" | "assistant" | "system" | "error"
  content: string
  timestamp: Date
  files?: DriveFile[]
  actionCard?: ActionCard
}

interface DriveFile {
  id: string
  name: string
  type: string
  modifiedTime: string
  size?: string
}

interface ActionCard {
  id: string
  type: "delete" | "confirm"
  title: string
  description: string
  files?: DriveFile[]
  pending: boolean
}

function LoadingSkeleton() {
  return (
    <div className="flex justify-start">
      <Card className="max-w-[80%] bg-muted/60 dark:bg-muted/40 border-border">
        <CardContent className="p-4">
          <div className="flex items-center gap-2">
            <Skeleton className="h-4 w-4 rounded-full bg-muted-foreground/20" />
            <Skeleton className="h-4 w-32 bg-muted-foreground/20" />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function ChatInterface() {
  const { data: session } = useSession()
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "1",
      type: "system",
      content: `Welcome ${session?.user?.name || ""}! I can help you manage your Google Drive files. Try asking me to "list recent files", "delete PDFs added today", or "find finance spreadsheets".`,
      timestamp: new Date(),
    },
  ])
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  // Controlled dropdown state for avatar menu to ensure clicks always open/close it
  const [menuOpen, setMenuOpen] = useState(false)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const { theme, setTheme } = useTheme()

  const scrollToBottom = () => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector("[data-radix-scroll-area-viewport]")
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight
      }
    }
  }

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  const addMessage = (message: Omit<Message, "id" | "timestamp">) => {
    const newMessage: Message = {
      ...message,
      id: Date.now().toString(),
      timestamp: new Date(),
    }
    setMessages((prev) => [...prev, newMessage])
    return newMessage
  }

  const handleSendMessage = async () => {
    if (!input.trim() || isLoading) return

    addMessage({
      type: "user",
      content: input,
    })

    const originalInput = input
    setInput("")
    setIsLoading(true)

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: originalInput }),
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const data = await response.json()

      if (data.error) {
        throw new Error(data.error)
      }

      addMessage({
        type: "assistant",
        content: data.message,
        files: data.files,
        actionCard: data.actionCard,
      })
    } catch (error: any) {
      console.error("Chat error:", error)

      let errorMessage = "Sorry, I encountered an error. Please try again."
      
      if (error.message.includes("401")) {
        errorMessage = "Authentication expired. Please sign in again."
      } else if (error.message.includes("Failed to fetch")) {
        errorMessage = "Network connection lost. Please check your internet connection."
      }

      addMessage({
        type: "error",
        content: errorMessage,
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleConfirmAction = async (actionId: string, confirm: boolean) => {
    try {
      const response = await fetch("/api/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, confirm }),
      })

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const data = await response.json()

      addMessage({
        type: "assistant",
        content: data.message,
      })
    } catch (error: any) {
      console.error("Confirmation error:", error)

      addMessage({
        type: "error",
        content: "Failed to process confirmation. Please try again.",
      })
    }
  }

  const handleQuickAction = async (query: string) => {
    if (isLoading) return

    setInput(query)
    // Small delay to show the text before sending
    setTimeout(() => {
      handleSendMessage()
    }, 100)
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  const quickActions = [
    { label: "List recent files", query: "Show all files added to Drive over the last 3 months" },
    { label: "Delete today's PDFs", query: "Delete the PDFs added to Drive today" },
    { label: "Find finance spreadsheets", query: "Fetch Excel files related to finance" },
  ]

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card/80 backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="px-3 sm:px-6 py-3 sm:py-4">
          <div className="flex items-center justify-between max-w-7xl mx-auto">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <MessageSquare className="h-5 w-5 sm:h-6 sm:w-6 text-primary flex-shrink-0" />
                <h1 className="text-lg sm:text-xl font-semibold text-foreground truncate">Drive Assistant</h1>
              </div>
              <Badge variant="secondary" className="text-xs hidden sm:inline-flex bg-muted text-muted-foreground">
                AI Enhanced
              </Badge>
            </div>

            <div className="flex items-center gap-1 sm:gap-3 flex-shrink-0">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="rounded-full h-8 w-8 sm:h-9 sm:w-9"
              >
                <Sun className="h-3.5 w-3.5 sm:h-4 sm:w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
                <Moon className="absolute h-3.5 w-3.5 sm:h-4 sm:w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
              </Button>

              <DropdownMenu open={menuOpen} onOpenChange={(o) => { console.log('Dropdown onOpenChange ->', o); setMenuOpen(o) }}>
                <DropdownMenuTrigger
                  className="relative inline-flex items-center justify-center h-8 w-8 sm:h-9 sm:w-9 rounded-full hover:bg-accent"
                  aria-expanded={menuOpen}
                  aria-label="User menu"
                >
                  <Avatar className="h-7 w-7 sm:h-8 sm:w-8">
                    <AvatarImage src={session?.user?.image || ""} alt={session?.user?.name || ""} />
                    <AvatarFallback>
                      <User className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                    </AvatarFallback>
                  </Avatar>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  className="w-56 z-[9999] bg-popover border border-border shadow-lg"
                  align="end"
                  sideOffset={8}
                  onCloseAutoFocus={() => console.log('Dropdown closed')}
                  forceMount
                >
                  <div className="p-2">
                    <div className="flex items-center justify-start gap-2 p-2">
                      <div className="flex flex-col space-y-1 leading-none min-w-0">
                        {session?.user?.name && <p className="font-medium truncate text-sm">{session.user.name}</p>}
                        {session?.user?.email && (
                          <p className="w-[180px] sm:w-[200px] truncate text-xs text-muted-foreground">
                            {session.user.email}
                          </p>
                        )}
                      </div>
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild className="cursor-pointer">
                      <Link href="/settings" className="flex items-center w-full">
                        <Settings className="mr-2 h-4 w-4" />
                        <span className="truncate">Settings</span>
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="cursor-pointer text-red-600 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-950/20"
                      disabled={isLoggingOut}
                      onSelect={(event) => {
                        event.preventDefault()
                        console.log('Sign out clicked')
                        setIsLoggingOut(true)
                        signOut({ callbackUrl: "/" }).catch((error) => {
                          console.error("Logout error:", error)
                          window.location.href = "/"
                        }).finally(() => {
                          setIsLoggingOut(false)
                        })
                      }}
                    >
                      {isLoggingOut ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <LogOut className="mr-2 h-4 w-4" />
                      )}
                      <span className="truncate">{isLoggingOut ? "Signing out..." : "Sign out"}</span>
                    </DropdownMenuItem>
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </header>

      {/* Chat Messages */}
      <ScrollArea ref={scrollAreaRef} className="flex-1 px-3 sm:px-6 py-2">
        <div className="space-y-2 sm:space-y-3 max-w-4xl mx-auto">
          {messages.map((message) => (
            <div key={message.id} className={`flex ${message.type === "user" ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] sm:max-w-[80%] ${message.type === "user" ? "order-2" : "order-1"}`}>
                <Card
                  className={`transition-all duration-200 py-0 border ${
                    message.type === "user"
                      ? "bg-primary text-primary-foreground border-primary/20"
                      : message.type === "system"
                        ? "bg-muted/60 dark:bg-muted/40 border-muted"
                        : message.type === "error"
                          ? "bg-destructive/10 border-destructive/20 text-destructive"
                          : "bg-card border-border"
                  }`}
                >
                  <CardContent className="px-3 sm:px-4 py-2 sm:py-3">
                    {message.type === "error" && (
                      <div className="flex items-center gap-2 mb-2">
                        <AlertTriangle className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-destructive flex-shrink-0" />
                        <span className="text-xs sm:text-sm font-medium text-destructive">Error</span>
                      </div>
                    )}

                    <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>

                    {/* File List */}
                    {message.files && message.files.length > 0 && (
                      <div className="mt-3 sm:mt-4 space-y-2">
                        <p className="text-xs font-medium opacity-80">Files found:</p>
                        <div className="space-y-2">
                          {message.files.map((file) => (
                            <div
                              key={file.id}
                              onClick={() => window.open(`https://drive.google.com/file/d/${file.id}/view`, '_blank')}
                              className="group flex items-center gap-2 sm:gap-3 p-2 sm:p-3 bg-muted/30 dark:bg-muted/20 rounded-lg border border-border/50 hover:bg-muted/50 dark:hover:bg-muted/30 transition-all duration-200 cursor-pointer relative overflow-hidden"
                            >
                              <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0 group-hover:text-primary transition-colors duration-200" />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs sm:text-sm font-medium text-foreground truncate group-hover:text-primary transition-colors duration-200">{file.name}</p>
                                <p className="text-xs text-muted-foreground">
                                  {file.type} • Modified {new Date(file.modifiedTime).toLocaleDateString()}
                                </p>
                              </div>
                              {file.size && (
                                <Badge variant="secondary" className="text-xs flex-shrink-0 bg-muted text-muted-foreground group-hover:bg-primary/10 group-hover:text-primary transition-colors duration-200">
                                  {file.size}
                                </Badge>
                              )}
                              {/* Animated arrow */}
                              <div className="flex-shrink-0 opacity-0 group-hover:opacity-100 transition-all duration-200 transform translate-x-2 group-hover:translate-x-0">
                                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors duration-200" />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Action Card */}
                    {message.actionCard && (
                      <div className="mt-3 sm:mt-4 p-3 sm:p-4 bg-muted/30 dark:bg-muted/20 rounded-lg border border-border/50">
                        <div className="flex items-start gap-2 sm:gap-3 mb-3">
                          <Trash2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-destructive mt-0.5 flex-shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs sm:text-sm font-medium text-foreground">{message.actionCard.title}</p>
                            <p className="text-xs text-muted-foreground mt-1">{message.actionCard.description}</p>
                          </div>
                        </div>

                        {message.actionCard.files && (
                          <div className="mb-3 space-y-1">
                            {message.actionCard.files.map((file) => (
                              <div
                                key={file.id}
                                onClick={() => window.open(`https://drive.google.com/file/d/${file.id}/view`, '_blank')}
                                className="group flex items-center gap-2 pl-6 sm:pl-7 p-2 rounded-md hover:bg-muted/30 dark:hover:bg-muted/20 transition-all duration-200 cursor-pointer"
                              >
                                <FileText className="h-3 w-3 text-muted-foreground flex-shrink-0 group-hover:text-primary transition-colors duration-200" />
                                <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors duration-200 truncate">{file.name}</span>
                                <ChevronRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-all duration-200 transform translate-x-1 group-hover:translate-x-0 ml-auto flex-shrink-0" />
                              </div>
                            ))}
                          </div>
                        )}

                        {message.actionCard.pending && (
                          <div className="flex flex-col sm:flex-row gap-2 pl-6 sm:pl-7">
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => handleConfirmAction(message.actionCard!.id, true)}
                              className="text-xs h-8 flex-1 sm:flex-none"
                            >
                              <Check className="h-3 w-3 mr-1" />
                              Confirm Delete
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleConfirmAction(message.actionCard!.id, false)}
                              className="text-xs h-8 flex-1 sm:flex-none"
                            >
                              <X className="h-3 w-3 mr-1" />
                              Cancel
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="mt-2 text-[10px] text-muted-foreground border-t border-border/30 pt-1">
                      {message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          ))}

          {isLoading && <LoadingSkeleton />}
        </div>
      </ScrollArea>

      {/* Input Area */}
      <footer className="border-t border-border bg-card/80 backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="px-3 sm:px-6 py-3 sm:py-4">
          <div className="max-w-4xl mx-auto space-y-3 sm:space-y-4">
            {/* Quick Actions */}
            <div className="flex gap-1.5 sm:gap-2 flex-wrap justify-center sm:justify-start">
              {quickActions.map((action, index) => (
                <Button
                  key={index}
                  variant="outline"
                  size="sm"
                  onClick={() => handleQuickAction(action.query)}
                  disabled={isLoading}
                  className="text-xs h-8 px-2 sm:px-3 flex-1 sm:flex-none min-w-0 border-border hover:bg-accent hover:text-accent-foreground group"
                >
                  <span className="truncate">{action.label}</span>
                  <ArrowUp className="ml-1 h-3 w-3 transition-transform duration-200 group-hover:translate-y-[-2px] group-active:translate-y-[-1px]" />
                </Button>
              ))}
            </div>

            {/* Message Input */}
            <div className="flex gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="Ask me to list files, delete PDFs, find spreadsheets..."
                className="flex-1 text-sm sm:text-base h-10 sm:h-11"
                disabled={isLoading}
              />
              <Button
                onClick={handleSendMessage}
                disabled={!input.trim() || isLoading}
                size="icon"
                className="shrink-0 h-10 w-10 sm:h-11 sm:w-11"
              >
                {isLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CornerDownLeft className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default function HomePage() {
  const { data: session, status } = useSession()

  if (status === "loading") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading...</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted/20 dark:from-background dark:to-muted/10 px-4">
        <Card className="w-full max-w-lg bg-card border-border">
          <CardHeader className="text-center space-y-2">
            <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 dark:bg-primary/20 flex items-center justify-center">
              <MessageSquare className="h-8 w-8 text-primary" />
            </div>
            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">Google Drive Chat Assistant</CardTitle>
            <p className="text-muted-foreground">
              Manage your Google Drive files through natural conversation with AI agents
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-4 text-center">
              <div className="space-y-2">
                <FileText className="h-6 w-6 mx-auto text-primary" />
                <p className="text-xs text-muted-foreground">List Files</p>
              </div>
              <div className="space-y-2">
                <Trash2 className="h-6 w-6 mx-auto text-destructive" />
                <p className="text-xs text-muted-foreground">Delete Safely</p>
              </div>
              <div className="space-y-2">
                <MessageSquare className="h-6 w-6 mx-auto text-green-600 dark:text-green-400" />
                <p className="text-xs text-muted-foreground">Natural Chat</p>
              </div>
            </div>
            
            <Button asChild className="w-full h-12 text-base" size="lg">
              <Link href="/auth/signin">
                Get Started
              </Link>
            </Button>
            
            <div className="text-center space-y-2">
              <p className="text-center text-xs text-muted-foreground">
                Sign in with Google to access your Drive files securely
              </p>
              <p className="text-center text-xs text-muted-foreground">
                Already have an account? <Link href="/auth/signin" className="text-primary hover:underline">Sign in</Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return <ChatInterface />
}
