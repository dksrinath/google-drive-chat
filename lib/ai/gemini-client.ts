import { GoogleGenerativeAI } from "@google/generative-ai"

interface RateLimitInfo {
  requestsToday: number
  lastReset: Date
  isRateLimited: boolean
}

export class GeminiClient {
  private client: GoogleGenerativeAI | null = null
  private model: string
  private rateLimitInfo: RateLimitInfo
  private responseCache: Map<string, { response: any; timestamp: number }> = new Map()
  private readonly DAILY_LIMIT = 35 // More conservative limit
  private readonly CACHE_DURATION = 1000 * 60 * 30 // 30 minutes cache
  private readonly RESPONSE_CACHE_DURATION = 1000 * 60 * 60 // 1 hour for responses

  constructor() {
    // Only initialize if we're in a runtime environment with API keys
    if (process.env.GEMINI_API_KEY && typeof window === 'undefined') {
      this.client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    }
    this.model = process.env.GEMINI_MODEL || "gemini-1.5-flash"
    
    // Initialize rate limiting
    this.rateLimitInfo = {
      requestsToday: 0,
      lastReset: new Date(),
      isRateLimited: false
    }
    
    // Reset counter daily
    this.setupDailyReset()
  }

  private setupDailyReset() {
    const now = new Date()
    const tomorrow = new Date(now)
    tomorrow.setDate(tomorrow.getDate() + 1)
    tomorrow.setHours(0, 0, 0, 0)
    
    const timeUntilReset = tomorrow.getTime() - now.getTime()
    setTimeout(() => {
      this.resetRateLimit()
      // Set up next daily reset
      setInterval(() => this.resetRateLimit(), 24 * 60 * 60 * 1000)
    }, timeUntilReset)
  }

  private resetRateLimit() {
    this.rateLimitInfo = {
      requestsToday: 0,
      lastReset: new Date(),
      isRateLimited: false
    }
    console.log("🔄 Gemini API rate limit reset")
  }

  private checkRateLimit(): boolean {
    // Check if we need to reset based on date
    const now = new Date()
    if (now.getDate() !== this.rateLimitInfo.lastReset.getDate()) {
      this.resetRateLimit()
    }
    
    return this.rateLimitInfo.requestsToday >= this.DAILY_LIMIT
  }

  private incrementRequestCount() {
    this.rateLimitInfo.requestsToday++
    if (this.rateLimitInfo.requestsToday >= this.DAILY_LIMIT) {
      this.rateLimitInfo.isRateLimited = true
      console.warn("⚠️ Gemini API rate limit reached, switching to fallback mode")
    }
  }

  private getResponseCacheKey(prompt: string): string {
    // Create a hash of the prompt for caching
    let hash = 0
    for (let i = 0; i < prompt.length; i++) {
      const char = prompt.charCodeAt(i)
      hash = ((hash << 5) - hash) + char
      hash = hash & hash // Convert to 32-bit integer
    }
    return `v2_${Math.abs(hash)}` // Added version prefix to force cache invalidation
  }

  private getCachedResponse(prompt: string): string | null {
    const cacheKey = this.getResponseCacheKey(prompt)
    const cached = this.responseCache.get(cacheKey)
    
    if (!cached) return null
    
    const now = Date.now()
    if (now - cached.timestamp > this.RESPONSE_CACHE_DURATION) {
      this.responseCache.delete(cacheKey)
      return null
    }
    
    console.log("💾 Using cached Gemini response")
    return cached.response
  }

  private setCachedResponse(prompt: string, response: string): void {
    const cacheKey = this.getResponseCacheKey(prompt)
    this.responseCache.set(cacheKey, {
      response,
      timestamp: Date.now()
    })
  }

  private clearExpiredResponseCache(): void {
    const now = Date.now()
    for (const [key, value] of this.responseCache.entries()) {
      if (now - value.timestamp > this.RESPONSE_CACHE_DURATION) {
        this.responseCache.delete(key)
      }
    }
  }

  private ensureClient(): GoogleGenerativeAI {
    if (!this.client) {
      if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY environment variable is required")
      }
      this.client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    }
    return this.client
  }

  async generateResponse(prompt: string, skipCache: boolean = false): Promise<string> {
    // Check response cache first (unless skipping cache)
    if (!skipCache) {
      const cachedResponse = this.getCachedResponse(prompt)
      if (cachedResponse) {
        return cachedResponse
      }
    }

    // Check rate limit BEFORE making API call
    if (this.checkRateLimit()) {
      console.warn("⚠️ Gemini API rate limit exceeded - using fallback response")
      throw new Error("RATE_LIMIT_EXCEEDED")
    }

    try {
      const client = this.ensureClient()
      const model = client.getGenerativeModel({ model: this.model })
      const result = await model.generateContent(prompt)
      const response = await result.response
      const responseText = response.text()
      
      // Cache the response
      this.setCachedResponse(prompt, responseText)
      
      // Increment request count on successful call
      this.incrementRequestCount()
      
      return responseText
    } catch (error: any) {
      console.error("Gemini API error:", error)
      
      // Handle different types of API errors
      if (error.message?.includes("429") || error.message?.includes("Too Many Requests") || 
          error.message?.includes("quota") || error.message?.includes("RATE_LIMIT_EXCEEDED")) {
        this.rateLimitInfo.isRateLimited = true
        console.warn("🚫 Gemini API quota exceeded - switching to fallback mode")
        throw new Error("RATE_LIMIT_EXCEEDED")
      }
      
      // Handle service unavailable
      if (error.message?.includes("503") || error.message?.includes("Service Unavailable")) {
        console.warn("🚫 Gemini API service unavailable")
        throw new Error("SERVICE_UNAVAILABLE")
      }
      
      // Handle other API errors
      throw new Error(`AI generation failed: ${error.message}`)
    }
  }

  async generateStreamingResponse(prompt: string): Promise<ReadableStream<Uint8Array>> {
    // Check rate limit BEFORE making API call
    if (this.checkRateLimit()) {
      throw new Error("RATE_LIMIT_EXCEEDED")
    }

    try {
      const client = this.ensureClient()
      const model = client.getGenerativeModel({ model: this.model })
      const result = await model.generateContentStream(prompt)

      // Increment request count on successful call
      this.incrementRequestCount()

      // Create a readable stream from the streaming result
      const stream = new ReadableStream({
        async start(controller) {
          try {
            for await (const chunk of result.stream) {
              const chunkText = chunk.text()
              if (chunkText) {
                controller.enqueue(new TextEncoder().encode(chunkText))
              }
            }
            controller.close()
          } catch (error) {
            controller.error(error)
          }
        }
      })

      return stream
    } catch (error: any) {
      console.error("Gemini streaming error:", error)
      
      // Handle different types of API errors
      if (error.message?.includes("429") || error.message?.includes("Too Many Requests") || 
          error.message?.includes("quota") || error.message?.includes("RATE_LIMIT_EXCEEDED")) {
        this.rateLimitInfo.isRateLimited = true
        throw new Error("RATE_LIMIT_EXCEEDED")
      }
      
      // Handle service unavailable
      if (error.message?.includes("503") || error.message?.includes("Service Unavailable")) {
        throw new Error("SERVICE_UNAVAILABLE")
      }
      
      throw new Error(`AI streaming failed: ${error.message}`)
    }
  }

  async parseIntent(userMessage: string): Promise<{
    intent: string
    confidence: number
    parameters: Record<string, any>
    reasoning: string
  }> {
    const prompt = `You are an intent classification system for a Google Drive file management assistant.

Analyze the user's message and classify it into one of these intents:
- "list_recent": User wants to see recent files (last few months, weeks, or days)
- "find_pdfs": User wants to delete PDF files, usually from today or recent
- "find_finance": User wants to find finance, budget, accounting, or Excel files
- "explain_document": User wants to understand or get information about a specific document
- "unknown": Message doesn't match any specific intent

Return a JSON object with:
- intent: The classified intent
- confidence: Confidence score (0-1)
- parameters: Any extracted parameters (timeframe, file types, etc.)
- reasoning: Brief explanation of your classification

Examples:
- "Show me recent files" → list_recent
- "Show all files added to Drive over the last 3 months" → list_recent
- "List files from this week" → list_recent
- "What files do I have?" → list_recent
- "Delete PDFs added today" → find_pdfs
- "Remove PDF files" → find_pdfs
- "Find my budget spreadsheets" → find_finance
- "Fetch Excel files related to finance" → find_finance
- "Show accounting documents" → find_finance
- "Get financial spreadsheets" → find_finance
- "Explain the document Project Report.pdf" → explain_document
- "What does this file contain?" → explain_document
- "Summarize the budget spreadsheet" → explain_document
- "Tell me about this document" → explain_document

User message: "${userMessage}"

Return only the JSON object, no additional text.`

    try {
      const response = await this.generateResponse(prompt, true) // Skip cache for intent parsing
      
      // Clean the response to ensure it's valid JSON
      const cleanedResponse = response.trim()
        .replace(/```json\s*/g, '') // Remove markdown code blocks
        .replace(/```\s*/g, '')     // Remove any remaining code blocks
        .replace(/^[^{]*/, '')      // Remove any text before the first {
        .replace(/[^}]*$/, '')      // Remove any text after the last }
        .trim()
      
      console.log(`🤖 Raw AI response: "${response}"`)
      console.log(`🤖 Cleaned response: "${cleanedResponse}"`)
      
      const result = JSON.parse(cleanedResponse)
      console.log(`🤖 Parsed result:`, result)

      // Validate the result has required fields
      if (!result.intent || typeof result.confidence !== 'number') {
        throw new Error('Invalid AI response structure')
      }

      return {
        intent: result.intent,
        confidence: result.confidence,
        parameters: result.parameters || {},
        reasoning: result.reasoning || 'AI classification',
      }
    } catch (error: any) {
      console.error(`❌ AI parseIntent failed: ${error.message}`)
      
      // Fallback to pattern matching (simplified version)
      console.log(`🔄 Using simplified fallback pattern matching...`)
      
      const lowerMessage = userMessage.toLowerCase()
      
      // Simple pattern matching for common cases
      if (lowerMessage.includes('explain') && (lowerMessage.includes('document') || lowerMessage.includes('file'))) {
        return {
          intent: "explain_document",
          confidence: 0.9,
          parameters: {},
          reasoning: "Pattern match: explain + document/file"
        }
      } else if (lowerMessage.includes('delete') && lowerMessage.includes('pdf')) {
        return {
          intent: "find_pdfs",
          confidence: 0.8,
          parameters: {},
          reasoning: "Pattern match: delete + pdf"
        }
      } else if (lowerMessage.includes('finance') || lowerMessage.includes('budget') || lowerMessage.includes('accounting')) {
        return {
          intent: "find_finance",
          confidence: 0.7,
          parameters: {},
          reasoning: "Pattern match: finance keywords"
        }
      } else if (lowerMessage.includes('recent') || lowerMessage.includes('list') || lowerMessage.includes('show')) {
        return {
          intent: "list_recent",
          confidence: 0.6,
          parameters: {},
          reasoning: "Pattern match: recent/list/show"
        }
      }
      
      return {
        intent: "unknown",
        confidence: 0.5,
        parameters: {},
        reasoning: "No pattern match found",
      }
    }
  }

  async generateChatResponse(context: {
    userMessage: string
    intent: string
    files?: any[]
    action?: string
    error?: string
    documentContent?: string
  }): Promise<string> {
    const filesCount = context.files?.length || 0
    const hasFiles = filesCount > 0
    const hasDocumentContent = context.documentContent && context.documentContent.length > 0

    const prompt = `You are a helpful Google Drive assistant. Generate natural, conversational responses.

Context:
- User message: "${context.userMessage}"
- Detected intent: ${context.intent}
- Files found: ${filesCount} ${hasFiles ? '(YES - files are available)' : '(NO - no files found)'}
- Document content available: ${hasDocumentContent ? 'YES' : 'NO'}
- Action: ${context.action || "none"}
- Error: ${context.error || "none"}

${hasFiles ? `IMPORTANT: The user asked to list files and ${filesCount} files WERE found. Do NOT say you couldn't find files.` : ''}

    ${hasDocumentContent && context.documentContent ? `DOCUMENT CONTENT: "${context.documentContent.substring(0, 2000)}${context.documentContent.length > 2000 ? '...' : ''}"` : ''}Guidelines:
- Be concise but informative
- Use professional, friendly language
- Include relevant details about files when available
- For document explanations, analyze the provided content and give helpful insights
- For errors, be empathetic and suggest solutions
- No emojis, use clear text only
- If document content is available, provide meaningful analysis and summary
- If files were found, acknowledge that and provide helpful information

${context.intent === 'explain_document' && hasDocumentContent ? 
  'SPECIAL: This is a document explanation request. Analyze the document content and provide a helpful summary or explanation of what the document contains.' : ''}

Generate a helpful response for this context:`

    return await this.generateResponse(prompt)
  }

  async validateSafetyAndCompliance(
    operation: string,
    files: any[],
    userMessage: string,
  ): Promise<{
    safe: boolean
    warnings: string[]
    blockers: string[]
    recommendation: string
  }> {
    const prompt = `You are a safety and compliance validator for file operations.

Analyze the requested operation and determine if it's safe to proceed.

Consider:
- Bulk operations (>10 files)
- System or important files
- Destructive operations
- User intent clarity

Operation: ${operation}
Files: ${JSON.stringify(files.map((f) => ({ name: f.name, type: f.type })))}
User message: "${userMessage}"

Return JSON with:
- safe: boolean (true if operation should proceed)
- warnings: array of warning messages
- blockers: array of blocking issues
- recommendation: what the user should do

Be conservative - err on the side of caution.
Return only the JSON object, no additional text.`

    try {
      const response = await this.generateResponse(prompt)
      return JSON.parse(response)
    } catch (error: any) {
      // Check for service-related errors and re-throw them
      if (error.message?.includes("429") || error.message?.includes("Too Many Requests") ||
          error.message?.includes("503") || error.message?.includes("Service Unavailable") ||
          error.message?.includes("quota") || error.message?.includes("overloaded")) {
        throw error // Re-throw service errors so guardrail can handle them properly
      }

      // For other errors, return a safe default
      return {
        safe: false,
        warnings: [],
        blockers: ["AI validation failed"],
        recommendation: "Please try again",
      }
    }
  }

  async enhanceFileSearch(
    query: string,
    files: any[],
  ): Promise<{
    relevantFiles: any[]
    reasoning: string
    suggestions: string[]
  }> {
    const prompt = `You are a file relevance analyzer. Given a search query and list of files, determine which files are most relevant.

For finance-related queries, look for:
- Filenames containing: finance, financial, budget, expense, revenue, profit, loss, p&l, accounting, invoice, tax, excel, spreadsheet, cost, money, payment
- File types: Excel (.xlsx, .xls), Google Sheets, CSV, PDF with financial content
- Patterns: quarterly, monthly, annual reports, Q1/Q2/Q3/Q4, fiscal year

For recent file queries, prioritize:
- Files modified in the specified timeframe
- Sort by modification date (newest first)
- Consider file creation date as secondary

Query: "${query}"
Files: ${JSON.stringify(files.map((f) => ({ id: f.id, name: f.name, type: f.type })))}

Return JSON with:
- relevantFiles: array of file IDs that match the query
- reasoning: explanation of matching logic
- suggestions: array of alternative search terms

Return only the JSON object, no additional text.`

    try {
      const response = await this.generateResponse(prompt)
      const result = JSON.parse(response)
      return {
        relevantFiles: files.filter((f) => result.relevantFiles.includes(f.id)),
        reasoning: result.reasoning,
        suggestions: result.suggestions || [],
      }
    } catch (error) {
      return {
        relevantFiles: files,
        reasoning: "Failed to parse AI analysis",
        suggestions: [],
      }
    }
  }

  getQuotaStatus(): { 
    requestsToday: number; 
    dailyLimit: number; 
    isRateLimited: boolean;
    resetTime: Date;
  } {
    return {
      requestsToday: this.rateLimitInfo.requestsToday,
      dailyLimit: this.DAILY_LIMIT,
      isRateLimited: this.rateLimitInfo.isRateLimited,
      resetTime: new Date(this.rateLimitInfo.lastReset.getTime() + 24 * 60 * 60 * 1000)
    }
  }

  isAvailable(): boolean {
    return !this.checkRateLimit() && !!this.client
  }
}

// Singleton instance
let geminiClient: GeminiClient | null = null

export function getGeminiClient(): GeminiClient {
  if (!geminiClient) {
    geminiClient = new GeminiClient()
  }
  return geminiClient
}