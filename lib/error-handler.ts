export class APIError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
  ) {
    super(message)
    this.name = "APIError"
  }
}

export class DriveError extends Error {
  constructor(
    message: string,
    public operation: string,
    public fileCount?: number,
  ) {
    super(message)
    this.name = "DriveError"
  }
}

export class ValidationError extends Error {
  constructor(
    message: string,
    public field: string,
    public value?: any,
  ) {
    super(message)
    this.name = "ValidationError"
  }
}

export function handleAPIError(error: any): {
  message: string
  status: number
  retryable: boolean
} {
  console.error("API Error:", error)

  // Network errors
  if (error.message?.includes("fetch") || error.code === "NETWORK_ERROR") {
    return {
      message: "Network connection failed. Please check your internet connection.",
      status: 0,
      retryable: true,
    }
  }

  // Google Drive API errors
  if (error.message?.includes("Drive API")) {
    return {
      message: "Google Drive service is temporarily unavailable. Please try again later.",
      status: 503,
      retryable: true,
    }
  }

  // Authentication errors
  if (error.status === 401 || error.message?.includes("authentication")) {
    return {
      message: "Authentication failed. Please check your Google Drive credentials.",
      status: 401,
      retryable: false,
    }
  }

  // Permission errors
  if (error.status === 403 || error.message?.includes("permission")) {
    return {
      message: "Permission denied. Please check your Google Drive access permissions.",
      status: 403,
      retryable: false,
    }
  }

  // Rate limiting
  if (error.status === 429) {
    return {
      message: "Too many requests. Please wait a moment before trying again.",
      status: 429,
      retryable: true,
    }
  }

  // Server errors
  if (error.status >= 500) {
    return {
      message: "Server error occurred. Please try again later.",
      status: error.status,
      retryable: true,
    }
  }

  // Default error
  return {
    message: error.message || "An unexpected error occurred. Please try again.",
    status: error.status || 500,
    retryable: true,
  }
}

export function logError(error: any, context: string) {
  const timestamp = new Date().toISOString()
  const errorInfo = {
    timestamp,
    context,
    message: error.message,
    stack: error.stack,
    name: error.name,
    status: error.status,
    code: error.code,
  }

  console.error(`[${timestamp}] ${context}:`, errorInfo)

  // In production, you might want to send this to an error tracking service
  // like Sentry, LogRocket, or similar
}
