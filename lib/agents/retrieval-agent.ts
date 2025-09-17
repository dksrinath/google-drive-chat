import { BaseAgent, type AgentContext, type AgentResponse } from "./base-agent"
import { createDriveService, type DriveFile } from "@/lib/google-drive"
import { getGeminiClient } from "@/lib/ai/gemini-client"

export interface RetrievalResult {
  intent: "list_recent" | "find_pdfs" | "delete_pdfs" | "find_finance" | "explain_document" | "unknown"
  files?: DriveFile[]
  parameters?: Record<string, any>
}

export interface RetrievalContext extends AgentContext {
  accessToken?: string
  refreshToken?: string
}

export class RetrievalAgent extends BaseAgent {
  private aiClient: ReturnType<typeof getGeminiClient> | null = null

  constructor() {
    super("RetrievalAgent")

    // Initialize AI client if available
    try {
      if (process.env.GEMINI_API_KEY) {
        this.aiClient = getGeminiClient()
      }
    } catch (error) {
      this.log("AI client not available, using fallback intent parsing", "warn")
    }
  }

  async process(context: AgentContext): Promise<AgentResponse> {
    try {
      const retrievalContext = context as RetrievalContext
      
      if (!retrievalContext.accessToken) {
        return {
          success: false,
          message: "Authentication required. Please sign in with Google to access your Drive files.",
        }
      }

      this.log(`Processing query: "${context.message}"`)

      // Use AI for intent parsing if available, otherwise fallback to pattern matching
      let intent: {
        intent: RetrievalResult["intent"]
        confidence: number
        parameters: Record<string, any>
        reasoning: string
      }

      if (this.aiClient) {
        try {
          console.log(`🤖 Trying AI intent parsing for: "${context.message}"`)
          intent = await this.parseIntentWithAI(context.message)
          console.log(`🤖 AI intent result: ${intent.intent} (confidence: ${intent.confidence})`)
        } catch (aiError: any) {
          console.log(`🤖 AI intent parsing failed with error: ${aiError.message}`)
          
          // Check if it's a rate limit error
          if (aiError.message?.includes("RATE_LIMIT_EXCEEDED")) {
            console.log(`🤖 Rate limit exceeded, using pattern matching fallback immediately`)
            intent = this.parseIntentFallback(context.message)
            console.log(`🔄 Rate-limited fallback result: ${intent.intent} (confidence: ${intent.confidence})`)
          } else {
            console.log(`🔄 Falling back to pattern matching...`)
            intent = this.parseIntentFallback(context.message)
            console.log(`🔄 Fallback intent result: ${intent.intent} (confidence: ${intent.confidence})`)
          }
        }
      } else {
        console.log(`🤖 No AI client available, using pattern matching`)
        intent = this.parseIntentFallback(context.message)
      }

      this.log(`Detected intent: ${intent.intent} (confidence: ${intent.confidence})`)

      let files: DriveFile[] = []
      let message = ""

      const driveService = createDriveService(retrievalContext.accessToken, retrievalContext.refreshToken)

      switch (intent.intent) {
        case "list_recent":
          console.log(`📂 Listing recent files for user: ${context.message}`)
          
          // Extract time parameters from intent
          const timeValue = intent.parameters?.timeValue || 3
          const timeUnit = intent.parameters?.timeUnit || 'months'
          
          console.log(`📂 Using time period: ${timeValue} ${timeUnit}`)
          files = await driveService.listRecentFiles(timeValue, timeUnit)
          console.log(`📂 Found ${files.length} files in last ${timeValue} ${timeUnit}`)

          // Always provide a meaningful response, even if AI fails
          if (files.length > 0) {
            message = `I found ${files.length} files in your Google Drive from the last ${timeValue} ${timeUnit}. Here are some recent ones:\n\n${files.slice(0, 5).map((file, index) => `${index + 1}. ${file.name} (${file.type})`).join('\n')}${files.length > 5 ? `\n\n...and ${files.length - 5} more files.` : ''}`
          } else {
            message = `I looked for files added to your Google Drive in the last ${timeValue} ${timeUnit}, but didn't find any. If you're sure you added files during that time, you might want to double-check your search parameters or try searching again later.`
          }

          console.log(`🤖 AI Response context:`, {
            userMessage: context.message,
            intent: intent.intent,
            filesCount: files.length,
            hasFiles: files.length > 0,
            sampleFiles: files.slice(0, 2).map(f => f.name)
          })

          // Only try AI if we have files and AI is available
          if (this.aiClient && files.length > 0) {
            try {
              const aiMessage = await this.aiClient.generateChatResponse({
                userMessage: context.message,
                intent: intent.intent,
                files,
              })
              if (aiMessage && !aiMessage.includes("couldn't find") && !aiMessage.includes("didn't find")) {
                message = aiMessage
              }
            } catch (aiError: any) {
              console.log(`🤖 AI enhancement failed: ${aiError.message}`)
              // Keep the fallback message
            }
          }
          break

        case "find_pdfs":
        case "delete_pdfs":
          files = await driveService.findPDFsAddedToday()
          if (files.length === 0) {
            // Try AI response with fallback for rate limits
            if (this.aiClient) {
              try {
                message = await this.aiClient.generateChatResponse({
                  userMessage: context.message,
                  intent: intent.intent,
                  files: [],
                })
              } catch (aiError: any) {
                console.log(`🤖 AI response failed for find_pdfs (no files): ${aiError.message}`)
                message = "No PDF files were added to your Google Drive today. If you're looking to delete PDFs from a different time period, try asking me to 'show recent files' first."
              }
            } else {
              message = "No PDF files were added to your Google Drive today"
            }
          } else {
            // Try AI response with fallback for rate limits
            if (this.aiClient) {
              try {
                message = await this.aiClient.generateChatResponse({
                  userMessage: context.message,
                  intent: intent.intent,
                  files,
                  action: "delete_confirmation",
                })
              } catch (aiError: any) {
                console.log(`🤖 AI response failed for find_pdfs (with files): ${aiError.message}`)
                message = `I found ${files.length} PDF file${files.length > 1 ? "s" : ""} added to your Google Drive today. Would you like me to help you delete ${files.length > 1 ? "these files" : "this file"}?\n\n${files.map((file, index) => `${index + 1}. ${file.name}`).join('\n')}`
              }
            } else {
              message = `Found ${files.length} PDF file${files.length > 1 ? "s" : ""} added today`
            }

            // Pass to Action Agent for deletion confirmation
            return {
              success: true,
              message,
              data: { files, intent: intent.intent },
              nextAgent: "ActionAgent",
              requiresConfirmation: true,
            }
          }
          break

        case "find_finance":
          const allFinanceFiles = await driveService.findFinanceSpreadsheets()

          // Use AI to enhance file relevance if available
          if (this.aiClient && allFinanceFiles.length > 0) {
            try {
              const enhancedSearch = await this.aiClient.enhanceFileSearch(context.message, allFinanceFiles)
              files = enhancedSearch.relevantFiles
              this.log(`AI enhanced search: ${files.length}/${allFinanceFiles.length} files deemed relevant`)
            } catch (aiError: any) {
              console.log(`🤖 AI enhancement failed for find_finance: ${aiError.message}`)
              files = allFinanceFiles // Use all files as fallback
            }
          } else {
            files = allFinanceFiles
          }

          // Try AI response with fallback for rate limits
          if (this.aiClient) {
            try {
              message = await this.aiClient.generateChatResponse({
                userMessage: context.message,
                intent: intent.intent,
                files,
              })
            } catch (aiError: any) {
              console.log(`🤖 AI response failed for find_finance: ${aiError.message}`)
              message = files.length > 0
                ? `I found ${files.length} finance-related spreadsheet${files.length > 1 ? "s" : ""} in your Google Drive. Here are some of them:\n\n${files.slice(0, 3).map((file, index) => `${index + 1}. ${file.name}`).join('\n')}${files.length > 3 ? `\n\n...and ${files.length - 3} more files.` : ''}`
                : "No finance-related spreadsheets found in your Google Drive. Try searching for files with terms like 'budget', 'expense', 'invoice', or 'accounting'."
            }
          } else {
            message = files.length > 0
              ? `Found ${files.length} finance-related spreadsheet${files.length > 1 ? "s" : ""} in your Google Drive`
              : "No finance-related spreadsheets found in your Google Drive"
          }
          break

        case "explain_document":
          console.log(`📄 Handling document explanation request: "${context.message}"`)

          // Check if user is asking about quota/API status
          const userQuery = context.message.toLowerCase()
          if (userQuery.includes('quota') || userQuery.includes('limit') || 
              userQuery.includes('api') || userQuery.includes('status') ||
              userQuery.includes('usage')) {
            if (this.aiClient) {
              const quotaStatus = this.aiClient.getQuotaStatus()
              const resetTime = quotaStatus.resetTime.toLocaleTimeString()
              const availability = this.aiClient.isAvailable() ? 'Available' : 'Limited'
              
              message = `🤖 **AI Service Status:**

**Current Usage:** ${quotaStatus.requestsToday}/${quotaStatus.dailyLimit} requests used today
**Service Status:** ${availability}
**Rate Limited:** ${quotaStatus.isRateLimited ? 'Yes' : 'No'}
**Reset Time:** ${resetTime} tomorrow

**Available Features:**
${!quotaStatus.isRateLimited ? '✅ Document explanation and analysis\n✅ Intent recognition\n✅ Smart file search' : '❌ AI-powered features (quota exceeded)\n✅ Basic file operations\n✅ Document search and listing'}

${quotaStatus.isRateLimited ? '\nThe AI service will be fully available again after the daily reset.' : ''}`
              return {
                success: true,
                message,
                data: { intent: intent.intent },
              }
            }
          }
          const documentName = this.extractDocumentName(context.message)
          console.log(`📄 Extracted document name: "${documentName}"`)

          if (documentName) {
            // Try multiple search strategies
            let files: DriveFile[] = []
            let searchStrategies = [
              // Exact match first
              documentName,
              // Partial match - take first few words
              documentName.split(' ').slice(0, 3).join(' '),
              // Remove common prefixes/suffixes
              documentName.replace(/^(a\s+|the\s+|document\s+|file\s+)/i, '').replace(/(\s+document|\s+file)$/i, ''),
            ]

            // Remove duplicates
            searchStrategies = [...new Set(searchStrategies)]

            console.log(`📄 Search strategies:`, searchStrategies)

            for (const searchTerm of searchStrategies) {
              if (searchTerm.length < 3) continue // Skip very short terms

              try {
                console.log(`📄 Searching for: "${searchTerm}"`)
                const searchResults = await driveService.searchFilesByName(searchTerm)
                console.log(`📄 Found ${searchResults.length} files for "${searchTerm}"`)

                if (searchResults.length > 0) {
                  files = searchResults
                  console.log(`📄 Using results from search term: "${searchTerm}"`)
                  break // Use the first successful search
                }
              } catch (searchError: any) {
                console.log(`📄 Search failed for "${searchTerm}": ${searchError?.message || 'Unknown error'}`)
                // Continue to next search strategy
              }
            }

            if (files.length > 0) {
              const file = files[0] // Take the first/best match
              const webViewLink = file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`

              console.log(`📄 Processing file: ${file.name} (${file.type})`)

              // Try to read the document content
              console.log(`📄 Attempting to read document content for: ${file.name}`)
              const documentSummary = await driveService.getDocumentSummary(file.id, 3000)

              if (documentSummary.canRead && documentSummary.content) {
                // We have content! Try to get AI explanation
                console.log(`📄 Successfully read document content (${documentSummary.content.length} characters)`)

                if (this.aiClient) {
                  try {
                    const aiExplanation = await this.aiClient.generateChatResponse({
                      userMessage: context.message,
                      intent: intent.intent,
                      files: [file],
                      documentContent: documentSummary.content,
                    })

                    if (aiExplanation && !aiExplanation.includes("couldn't find") && !aiExplanation.includes("didn't find")) {
                      message = aiExplanation
                    } else {
                      // Fallback to basic content summary
                      message = `I found and read the document "${file.name}". Here's a summary of its content:\n\n${documentSummary.summary}\n\n**Full document**: ${webViewLink}`
                    }
                  } catch (aiError: any) {
                    console.log(`🤖 AI explanation failed: ${aiError.message}`)
                    
                    // Provide specific feedback for rate limiting
                    if (aiError.message?.includes("RATE_LIMIT_EXCEEDED")) {
                      const quotaStatus = this.aiClient.getQuotaStatus()
                      const resetTime = quotaStatus.resetTime.toLocaleTimeString()
                      message = `I found the document "${file.name}", but I've reached my daily AI usage limit (${quotaStatus.requestsToday}/${quotaStatus.dailyLimit} requests used today). 

Here's what I can tell you about the document:
• **File type**: ${file.type}
• **Last modified**: ${new Date(file.modifiedTime).toLocaleDateString()}
• **Size**: ${file.size || 'Unknown'}

**Document link**: ${webViewLink}

The AI service will reset at ${resetTime} tomorrow. In the meantime, you can:
1. View the document directly using the link above
2. Ask me about other files in your Drive
3. Try basic file operations like listing recent files`
                    } else if (aiError.message?.includes("SERVICE_UNAVAILABLE")) {
                      message = `I found the document "${file.name}", but the AI service is temporarily unavailable.

Here's basic information about your document:
• **File type**: ${file.type}
• **Last modified**: ${new Date(file.modifiedTime).toLocaleDateString()}

**Document link**: ${webViewLink}

You can still view the document directly, and the AI service should be back online soon.`
                    } else {
                      // Fallback to basic content summary for other errors
                      message = `I found and read the document "${file.name}". Here's a summary of its content:\n\n${documentSummary.summary}\n\n**Full document**: ${webViewLink}`
                    }
                  }
                } else {
                  // No AI available, provide basic content summary
                  message = `I found and read the document "${file.name}". Here's a summary of its content:\n\n${documentSummary.summary}\n\n**Full document**: ${webViewLink}`
                }
              } else {
                // Can't read content, check sharing info and provide better guidance
                console.log(`📄 Cannot read document content: ${documentSummary.content}`)

                const sharingInfo = await driveService.getDocumentSharingInfo(file.id)
                console.log(`📄 Document sharing info:`, sharingInfo)

                if (sharingInfo.isPublic && !sharingInfo.canExport) {
                  const alternativeAccess = await driveService.tryAlternativeDocumentAccess(file.id, webViewLink)
                  message = `I found the document "${file.name}", but it cannot be exported programmatically even though it's publicly accessible. This is a Google Drive restriction.\n\n${alternativeAccess}`
                } else {
                  message = `I found a document that might match your query: "${file.name}"\n\n${documentSummary.content}\n\n**Document link**: ${webViewLink}`
                }
              }
            } else {
              // No files found with any search strategy
              message = `I couldn't find a document matching "${documentName}" in your Google Drive. Here are some suggestions:\n\n1. **Check the spelling**: Make sure the document name is correct\n2. **Try partial search**: Use just part of the name, like "Placement KIT"\n3. **Search by date**: Mention when you think the document was created\n4. **Browse recent files**: Ask me to "show recent files" to see what's available\n\nIf you can provide more details about the document, I'll do my best to help you find it.`
            }
          } else {
            message = `I'd be happy to help you with document explanation! To provide the best assistance, please include the document name or some identifying information. For example:\n\n• "Explain the document 'Project Report.pdf'"\n• "What does 'Meeting Notes.docx' contain?"\n• "Summarize the 'Budget Spreadsheet.xlsx'"\n\nIf you tell me the document name, I can help you locate it and provide guidance on how to access its contents.`
          }
          break

        default:
          console.log(`🤔 Unknown intent for: "${context.message}"`)

          // Try to provide helpful suggestions even for unknown intents
          const lowerMessage = context.message.toLowerCase()
          
          // More aggressive detection of document-related queries
          const isDocumentQuery = lowerMessage.includes('explain') || 
                                 lowerMessage.includes('.pdf') || 
                                 lowerMessage.includes('.xlsx') || 
                                 lowerMessage.includes('.doc') ||
                                 (lowerMessage.includes('document') && lowerMessage.includes('file'))
          
          if (isDocumentQuery || lowerMessage.includes('file') || lowerMessage.includes('drive') || lowerMessage.includes('show') || lowerMessage.includes('list')) {
            console.log(`📂 Detected ${isDocumentQuery ? 'document' : 'file'}-related query, trying to help...`)
            
            // If it looks like a document explanation query, try to extract and process it
            if (isDocumentQuery && !lowerMessage.includes('document')) {
              console.log(`📄 Detected document explanation query without 'document' keyword, processing as explain_document`)
              
              // Force the intent to explain_document for queries that start with "explain"
              const forcedIntent = {
                intent: "explain_document" as const,
                confidence: 0.9,
                parameters: {},
                reasoning: "Forced document explanation intent for 'explain' queries"
              }
              
              // Re-process with the forced intent
              console.log(`🔄 Re-processing with forced intent: ${forcedIntent.intent}`)
              
              // Extract document name and process
              const documentName = this.extractDocumentName(context.message)
              console.log(`📄 Extracted document name: "${documentName}"`)
              
              if (documentName) {
                // Try multiple search strategies
                let files: DriveFile[] = []
                let searchStrategies = [
                  // Exact match first
                  documentName,
                  // Partial match - take first few words
                  documentName.split(' ').slice(0, 3).join(' '),
                  // Remove common prefixes/suffixes
                  documentName.replace(/^(a\s+|the\s+|document\s+|file\s+)/i, '').replace(/(\s+document|\s+file)$/i, ''),
                ]

                // Remove duplicates
                searchStrategies = [...new Set(searchStrategies)]

                console.log(`📄 Search strategies:`, searchStrategies)

                for (const searchTerm of searchStrategies) {
                  if (searchTerm.length < 3) continue // Skip very short terms

                  try {
                    console.log(`📄 Searching for: "${searchTerm}"`)
                    const searchResults = await driveService.searchFilesByName(searchTerm)
                    console.log(`📄 Found ${searchResults.length} files for "${searchTerm}"`)

                    if (searchResults.length > 0) {
                      files = searchResults
                      console.log(`📄 Using results from search term: "${searchTerm}"`)
                      break // Use the first successful search
                    }
                  } catch (searchError: any) {
                    console.log(`📄 Search failed for "${searchTerm}": ${searchError?.message || 'Unknown error'}`)
                    // Continue to next search strategy
                  }
                }

                if (files.length > 0) {
                  const file = files[0] // Take the first/best match
                  const webViewLink = file.webViewLink || `https://drive.google.com/file/d/${file.id}/view`

                  console.log(`📄 Processing file: ${file.name} (${file.type})`)

                  // Try to read the document content
                  console.log(`📄 Attempting to read document content for: ${file.name}`)
                  const documentSummary = await driveService.getDocumentSummary(file.id, 3000)

                  if (documentSummary.canRead && documentSummary.content) {
                    // We have content! Try to get AI explanation
                    console.log(`📄 Successfully read document content (${documentSummary.content.length} characters)`)

                    if (this.aiClient) {
                      try {
                        const aiExplanation = await this.aiClient.generateChatResponse({
                          userMessage: context.message,
                          intent: "explain_document",
                          files: [file],
                          documentContent: documentSummary.content,
                        })

                        if (aiExplanation && !aiExplanation.includes("couldn't find") && !aiExplanation.includes("didn't find")) {
                          message = aiExplanation
                        } else {
                          // Fallback to basic content summary
                          message = `I found and read the document "${file.name}". Here's a summary of its content:\n\n${documentSummary.summary}\n\n**Full document**: ${webViewLink}`
                        }
                      } catch (aiError: any) {
                        console.log(`🤖 AI explanation failed: ${aiError.message}`)
                        
                        // Provide specific feedback for rate limiting
                        if (aiError.message?.includes("RATE_LIMIT_EXCEEDED")) {
                          const quotaStatus = this.aiClient.getQuotaStatus()
                          const resetTime = quotaStatus.resetTime.toLocaleTimeString()
                          message = `I found the document "${file.name}", but I've reached my daily AI usage limit (${quotaStatus.requestsToday}/${quotaStatus.dailyLimit} requests used today). 

Here's what I can tell you about the document:
• **File type**: ${file.type}
• **Last modified**: ${new Date(file.modifiedTime).toLocaleDateString()}
• **Size**: ${file.size || 'Unknown'}

**Document link**: ${webViewLink}

The AI service will reset at ${resetTime} tomorrow. In the meantime, you can:
1. View the document directly using the link above
2. Ask me about other files in your Drive
3. Try basic file operations like listing recent files`
                        } else if (aiError.message?.includes("SERVICE_UNAVAILABLE")) {
                          message = `I found the document "${file.name}", but the AI service is temporarily unavailable.

Here's basic information about your document:
• **File type**: ${file.type}
• **Last modified**: ${new Date(file.modifiedTime).toLocaleDateString()}

**Document link**: ${webViewLink}

You can still view the document directly, and the AI service should be back online soon.`
                        } else {
                          // Fallback to basic content summary for other errors
                          message = `I found and read the document "${file.name}". Here's a summary of its content:\n\n${documentSummary.summary}\n\n**Full document**: ${webViewLink}`
                        }
                      }
                    } else {
                      // No AI available, provide basic content summary
                      message = `I found and read the document "${file.name}". Here's a summary of its content:\n\n${documentSummary.summary}\n\n**Full document**: ${webViewLink}`
                    }
                  } else {
                    // Can't read content, provide guidance
                    console.log(`📄 Cannot read document content: ${documentSummary.content}`)
                    message = `I found a document that might match your query: "${file.name}"\n\n${documentSummary.content}\n\n**Document link**: ${webViewLink}`
                  }
                } else {
                  // No files found
                  message = `I couldn't find a document matching "${documentName}" in your Google Drive. Here are some suggestions:\n\n1. **Check the spelling**: Make sure the document name is correct\n2. **Try partial search**: Use just part of the name, like "Placement KIT"\n3. **Search by date**: Mention when you think the document was created\n4. **Browse recent files**: Ask me to "show recent files" to see what's available\n\nIf you can provide more details about the document, I'll do my best to help you find it.`
                }
                
                return {
                  success: true,
                  message,
                  data: { files: files.length > 0 ? files : undefined, intent: "explain_document" },
                }
              }
            }
            
            // Original fallback logic for non-document queries
            try {
              files = await driveService.listRecentFiles(1, 'months') // Try last month as fallback
              console.log(`📂 Found ${files.length} files in last month as fallback`)

              if (files.length > 0) {
                message = `I understand you're asking about files. I found ${files.length} files from the last month in your Google Drive. Here are some recent ones:\n\n${files.slice(0, 3).map((file, index) => `${index + 1}. ${file.name} (${file.type})`).join('\n')}\n\nIf this isn't what you were looking for, try asking me to "show recent files" or "find finance spreadsheets".`
                return {
                  success: true,
                  message,
                  data: { files: files.slice(0, 10), intent: "list_recent" },
                }
              }
            } catch (driveError: any) {
              console.log(`📂 Drive fallback failed: ${driveError?.message || 'Unknown error'}`)
            }
          }

          // Try AI response with fallback for rate limits
          if (this.aiClient) {
            try {
              message = await this.aiClient.generateChatResponse({
                userMessage: context.message,
                intent: "unknown",
              })
            } catch (aiError: any) {
              console.log(`🤖 AI response failed for unknown intent: ${aiError.message}`)
              message = "I can help you with:\n• Listing recent files\n• Deleting PDFs added today\n• Finding finance-related spreadsheets\n• Explaining documents (if you provide the name)\n\nTry asking me something like 'show recent files', 'delete today's PDFs', or 'explain the document [name]'."
            }
          } else {
            message = "I can help you with:\n• Listing recent files\n• Deleting PDFs added today\n• Finding finance-related spreadsheets\n• Explaining documents (if you provide the name)\n\nTry asking me something like 'show recent files', 'delete today's PDFs', or 'explain the document [name]'."
          }
          break
      }

      return {
        success: true,
        message,
        data: { files: files.length > 0 ? files : undefined, intent: intent.intent },
      }
    } catch (error: any) {
      this.log(`Error during retrieval: ${error.message}`, "error")

      // Provide helpful fallback responses based on the error type
      let errorMessage = ""

      if (error.message?.includes("AI generation failed") || error.message?.includes("503") || error.message?.includes("Service Unavailable")) {
        // AI service is down - provide helpful fallback without trying AI again
        errorMessage = "I'm currently experiencing issues with my AI service, but I can still help you with basic Google Drive operations:\n\n• **Show recent files**: Ask me to 'show recent files' to see files from the last few months\n• **Find PDFs**: Ask me to 'delete today's PDFs' if you want to manage PDF files\n• **Find spreadsheets**: Ask me to 'find finance spreadsheets' for financial documents\n• **Explain documents**: Tell me 'explain the document [name]' and I'll help you locate it\n\nThe AI service should be back online soon. In the meantime, try one of these basic commands!"
      } else if (error.message?.includes("429") || error.message?.includes("Too Many Requests") || error.message?.includes("quota")) {
        // Rate limit exceeded - provide helpful fallback
        errorMessage = "I've reached my AI usage limit for today, but I can still help you with basic Google Drive operations:\n\n• **Show recent files**: Ask me to 'show recent files' to see files from the last few months\n• **Find PDFs**: Ask me to 'delete today's PDFs' if you want to manage PDF files\n• **Find spreadsheets**: Ask me to 'find finance spreadsheets' for financial documents\n• **Explain documents**: Tell me 'explain the document [name]' and I'll help you locate it\n\nThe AI service will reset tomorrow. In the meantime, try one of these basic commands!"
      } else if (error.message?.includes("Authentication") || error.message?.includes("access") || error.message?.includes("token")) {
        // Authentication issue
        errorMessage = "It looks like there's an authentication issue with your Google Drive access. Please try signing out and signing back in to refresh your access token."
      } else if (error.message?.includes("network") || error.message?.includes("connection")) {
        // Network issue
        errorMessage = "I'm having trouble connecting to Google Drive. Please check your internet connection and try again."
      } else {
        // Try AI for other errors, but with fallback
        try {
          if (this.aiClient) {
            errorMessage = await this.aiClient.generateChatResponse({
              userMessage: context.message,
              intent: "unknown",
              error: error.message,
            })
          } else {
            errorMessage = `I encountered an error while searching your Google Drive: ${error.message}. Please try again or contact support if the issue persists.`
          }
        } catch (aiError: any) {
          // AI failed even for error response - use simple fallback
          errorMessage = `I encountered an error while searching your Google Drive: ${error.message}. Please try again or contact support if the issue persists.`
        }
      }

      return {
        success: false,
        message: errorMessage,
      }
    }
  }

  private async parseIntentWithAI(message: string): Promise<{
    intent: RetrievalResult["intent"]
    confidence: number
    parameters: Record<string, any>
    reasoning: string
  }> {
    try {
      console.log(`🤖 Calling AI parseIntent for: "${message}"`)
      const result = await this.aiClient!.parseIntent(message)
      console.log(`🤖 AI parseIntent returned:`, result)

      // If AI returns "unknown" with low confidence, try pattern matching fallback
      if (result.intent === "unknown" && result.confidence < 0.7) {
        console.log(`🤖 AI returned unknown with low confidence (${result.confidence}), trying pattern matching fallback...`)
        const fallbackResult = this.parseIntentFallback(message)
        console.log(`🔄 Pattern matching fallback result:`, fallbackResult)

        // Use pattern matching result if it has higher confidence
        if (fallbackResult.confidence > result.confidence) {
          console.log(`🔄 Using pattern matching result (higher confidence: ${fallbackResult.confidence} vs ${result.confidence})`)
          return fallbackResult
        }
      }

      return {
        intent: result.intent as RetrievalResult["intent"],
        confidence: result.confidence,
        parameters: result.parameters,
        reasoning: result.reasoning,
      }
    } catch (error: any) {
      console.log(`❌ AI parseIntent failed: ${error.message}`)
      
      // If it's a rate limit error, throw it so the caller can handle it
      if (error.message?.includes("RATE_LIMIT_EXCEEDED")) {
        throw error
      }
      
      console.log(`🔄 Calling fallback pattern matching...`)
      const fallbackResult = this.parseIntentFallback(message)
      console.log(`🔄 Fallback result:`, fallbackResult)
      return fallbackResult
    }
  }

  private parseIntentFallback(message: string): {
    intent: RetrievalResult["intent"]
    confidence: number
    parameters: Record<string, any>
    reasoning: string
  } {
    const lowerMessage = message.toLowerCase()

    console.log(`🔍 Pattern matching for: "${lowerMessage}"`)

    // Extract time period from the message
    const timeParameters = this.extractTimePeriod(message)

    // Intent patterns - enhanced to handle more variations
    const patterns = {
      explain_document: [
        /explain.*document/i,           // "explain the document"
        /what.*document/i,              // "what is the document"
        /summarize.*document/i,         // "summarize the document"
        /describe.*document/i,          // "describe the document"
        /tell.*about.*document/i,       // "tell me about the document"
        /^explain\s+/i,                 // "explain [anything]" - NEW: matches "explain" at start
        /explain.*\.pdf/i,              // "explain [name].pdf" - NEW: PDF files
        /explain.*\.xlsx?/i,            // "explain [name].xls/xlsx" - NEW: Excel files
        /explain.*\.docx?/i,            // "explain [name].doc/docx" - NEW: Word files
      ],
      list_recent: [/list.*recent/i, /show.*files/i, /recent.*files/i, /files.*last.*months?/i, /what.*files/i, /files.*last.*hours?/i, /files.*last.*days?/i, /files.*last.*weeks?/i],
      find_pdfs: [/delete.*pdf/i, /remove.*pdf/i, /pdf.*today/i, /today.*pdf/i],
      find_finance: [/finance/i, /financial/i, /budget/i, /spreadsheet/i, /excel/i, /accounting/i, /invoice/i],
    }

    // Check each intent pattern
    for (const [intent, regexList] of Object.entries(patterns)) {
      for (const regex of regexList) {
        console.log(`   Testing ${intent} pattern: ${regex.source} -> ${regex.test(lowerMessage)}`)
        if (regex.test(lowerMessage)) {
          console.log(`   ✅ Matched ${intent} with pattern: ${regex.source}`)
          return {
            intent: intent as RetrievalResult["intent"],
            confidence: 0.8,
            parameters: timeParameters,
            reasoning: `Pattern match: ${regex.source}`,
          }
        }
      }
    }

    console.log(`   ❌ No pattern match found`)
    return {
      intent: "unknown",
      confidence: 0.5,
      parameters: timeParameters,
      reasoning: "No pattern match found",
    }
  }

  private extractTimePeriod(message: string): Record<string, any> {
    const lowerMessage = message.toLowerCase()
    const parameters: Record<string, any> = {}

    // Extract time periods
    const timePatterns = [
      // Hours
      { pattern: /(\d+)\s*hours?/i, unit: 'hours', multiplier: 1 },
      { pattern: /last\s+(\d+)\s*hours?/i, unit: 'hours', multiplier: 1 },
      { pattern: /(\d+)\s*hrs?/i, unit: 'hours', multiplier: 1 },

      // Days
      { pattern: /(\d+)\s*days?/i, unit: 'days', multiplier: 1 },
      { pattern: /last\s+(\d+)\s*days?/i, unit: 'days', multiplier: 1 },

      // Weeks
      { pattern: /(\d+)\s*weeks?/i, unit: 'weeks', multiplier: 1 },
      { pattern: /last\s+(\d+)\s*weeks?/i, unit: 'weeks', multiplier: 1 },

      // Months
      { pattern: /(\d+)\s*months?/i, unit: 'months', multiplier: 1 },
      { pattern: /last\s+(\d+)\s*months?/i, unit: 'months', multiplier: 1 },

      // Special cases
      { pattern: /today/i, unit: 'hours', multiplier: 24 }, // Today = last 24 hours
      { pattern: /yesterday/i, unit: 'hours', multiplier: 48 }, // Yesterday = last 48 hours
      { pattern: /this\s*week/i, unit: 'days', multiplier: 7 },
      { pattern: /this\s*month/i, unit: 'days', multiplier: 30 },
    ]

    for (const { pattern, unit, multiplier } of timePatterns) {
      const match = lowerMessage.match(pattern)
      if (match && match[1]) {
        const value = parseInt(match[1]) * multiplier
        parameters.timeValue = value
        parameters.timeUnit = unit
        console.log(`⏰ Extracted time period: ${value} ${unit}`)
        break
      } else if (!match && multiplier > 1) {
        // Handle special cases without numbers (like "today", "this week")
        const specialMatch = lowerMessage.match(new RegExp(pattern.source.replace(/(\(\d+\))/, '')))
        if (specialMatch) {
          parameters.timeValue = multiplier
          parameters.timeUnit = unit
          console.log(`⏰ Extracted special time period: ${multiplier} ${unit}`)
          break
        }
      }
    }

    // Default to 3 months if no time period found
    if (!parameters.timeValue) {
      parameters.timeValue = 3
      parameters.timeUnit = 'months'
      console.log(`⏰ Using default time period: 3 months`)
    }

    return parameters
  }

  private extractDocumentName(message: string): string | null {
    console.log(`📄 Extracting document name from: "${message}"`)

    // Try to extract document name from various patterns
    const patterns = [
      /explain.*document\s+["']([^"']+)["']/i,  // "explain the document 'name'"
      /explain.*document\s+(.+)$/i,              // "explain the document [anything until end]"
      /explain.*documents?\s+(.+)$/i,            // "explain documents [anything]"
      /explain\s+["']([^"']+)["']/i,             // "explain 'name'" - NEW: direct after explain
      /explain\s+(.+)$/i,                        // "explain [anything until end]" - NEW: direct after explain
      /explain.*["']([^"']+)["']/i,              // "explain 'name'"
      /explain.*(.+)$/i,                         // "explain [anything until end]" - BROADER MATCH
      /document\s+["']([^"']+)["']/i,            // "document 'name'"
      /what.*document\s+["']([^"']+)["']/i,      // "what is the document 'name'"
      /what.*document\s+(.+)$/i,                 // "what is the document [anything until end]"
      /summarize.*document\s+["']([^"']+)["']/i, // "summarize the document 'name'"
      /summarize.*document\s+(.+)$/i,            // "summarize the document [anything until end]"
      /describe.*document\s+(.+)$/i,             // "describe the document [anything until end]"
      /tell.*about.*document\s+(.+)$/i,          // "tell me about the document [anything]"
    ]

    for (const pattern of patterns) {
      const match = message.match(pattern)
      if (match && match[1]) {
        const extracted = match[1].trim()
        // Skip generic terms and very short matches
        if (!extracted.match(/^(the\s+)?document$/i) && extracted.length > 2) {
          console.log(`📄 Pattern match found: "${pattern.source}" -> "${extracted}"`)
          return extracted
        }
      }
    }

    // If no specific pattern matches, try to extract from the entire message
    // Remove common words and keep potential file names
    const cleaned = message
      .replace(/explain|document|the|what|summarize|describe|tell|about|documents?/gi, '')
      .trim()

    console.log(`📄 After cleaning: "${cleaned}"`)

    // Look for potential file names (contain letters, numbers, spaces, hyphens, underscores, dots)
    const fileNameMatch = cleaned.match(/[\w\s\-\._]+/)
    if (fileNameMatch && fileNameMatch[0].trim().length > 2) {
      const extracted = fileNameMatch[0].trim()
      console.log(`📄 Fallback extraction: "${extracted}"`)
      return extracted
    }

    console.log(`📄 No document name extracted`)
    return null
  }
}
