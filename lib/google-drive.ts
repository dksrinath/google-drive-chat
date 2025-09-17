import { google } from "googleapis"
import { OAuth2Client } from "google-auth-library"

interface CacheEntry<T> {
  data: T
  timestamp: number
  ttl: number
}

export interface DriveFile {
  id: string
  name: string
  type: string
  modifiedTime: string
  size?: string
  mimeType: string
  webViewLink?: string
}

export class GoogleDriveService {
  private drive: any
  private auth: OAuth2Client
  private cache: Map<string, CacheEntry<any>> = new Map()
  private readonly CACHE_TTL = 5 * 60 * 1000 // 5 minutes cache TTL

  constructor(accessToken: string, refreshToken?: string) {
    // Initialize with OAuth2 access token and refresh token
    this.auth = new OAuth2Client(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET,
      `${process.env.NEXTAUTH_URL}/api/auth/callback/google`
    )
    
    this.auth.setCredentials({
      access_token: accessToken,
      refresh_token: refreshToken,
    })

    this.drive = google.drive({ version: "v3", auth: this.auth })
  }

  private getCacheKey(method: string, params: any): string {
    return `${method}:${JSON.stringify(params)}`
  }

  private getFromCache<T>(key: string): T | null {
    const entry = this.cache.get(key)
    if (!entry) return null

    const now = Date.now()
    if (now - entry.timestamp > entry.ttl) {
      this.cache.delete(key)
      return null
    }

    return entry.data
  }

  private setCache<T>(key: string, data: T, ttl: number = this.CACHE_TTL): void {
    this.cache.set(key, {
      data,
      timestamp: Date.now(),
      ttl
    })
  }

  private clearExpiredCache(): void {
    const now = Date.now()
    for (const [key, entry] of this.cache.entries()) {
      if (now - entry.timestamp > entry.ttl) {
        this.cache.delete(key)
      }
    }
  }

  private async ensureValidToken(): Promise<void> {
    try {
      // Check if token is expired and refresh if needed
      const credentials = this.auth.credentials
      
      if (credentials.expiry_date && Date.now() >= credentials.expiry_date) {
        console.log("🔄 Access token expired, refreshing...")
        const newCredentials = await this.auth.refreshAccessToken()
        this.auth.setCredentials(newCredentials.credentials)
        console.log("✅ Access token refreshed successfully")
      }
    } catch (error) {
      console.error("❌ Failed to refresh access token:", error)
      throw new Error("Authentication failed. Please sign in again.")
    }
  }

  private formatFileSize(bytes: string): string {
    const size = Number.parseInt(bytes)
    if (size === 0) return "0 B"
    const k = 1024
    const sizes = ["B", "KB", "MB", "GB"]
    const i = Math.floor(Math.log(size) / Math.log(k))
    return Number.parseFloat((size / Math.pow(k, i)).toFixed(1)) + " " + sizes[i]
  }

  private getFileType(mimeType: string): string {
    const typeMap: { [key: string]: string } = {
      "application/pdf": "PDF",
      "application/vnd.ms-excel": "Excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel",
      "application/vnd.google-apps.spreadsheet": "Google Sheets",
      "application/vnd.google-apps.document": "Google Docs",
      "application/vnd.google-apps.presentation": "Google Slides",
      "application/msword": "Word",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
      "text/plain": "Text",
      "image/jpeg": "Image",
      "image/png": "Image",
      "image/gif": "Image",
    }
    return typeMap[mimeType] || "File"
  }

  async listRecentFiles(timeValue: number = 3, timeUnit: string = 'months'): Promise<DriveFile[]> {
    const cacheKey = this.getCacheKey('listRecentFiles', { timeValue, timeUnit })
    const cached = this.getFromCache<DriveFile[]>(cacheKey)
    if (cached) {
      console.log(`📋 Using cached results for listRecentFiles (${timeValue} ${timeUnit})`)
      return cached
    }

    try {
      await this.ensureValidToken()

      // Calculate cutoff date based on time parameters
      const cutoffDate = new Date()
      switch (timeUnit.toLowerCase()) {
        case 'hours':
          cutoffDate.setHours(cutoffDate.getHours() - timeValue)
          break
        case 'days':
          cutoffDate.setDate(cutoffDate.getDate() - timeValue)
          break
        case 'weeks':
          cutoffDate.setDate(cutoffDate.getDate() - (timeValue * 7))
          break
        case 'months':
        default:
          cutoffDate.setMonth(cutoffDate.getMonth() - timeValue)
          break
      }

      // Format date as RFC 3339 for Google Drive API (without milliseconds)
      const formattedDate = cutoffDate.toISOString().replace(/\.\d{3}Z$/, 'Z')

      // Debug logging
      console.log(`🔍 Drive Query Debug:`)
      console.log(`   Current date: ${new Date().toISOString()}`)
      console.log(`   Cutoff date (last ${timeValue} ${timeUnit}): ${cutoffDate.toISOString()}`)
      console.log(`   Formatted date: ${formattedDate}`)
      console.log(`   Query: modifiedTime > '${formattedDate}' and trashed = false`)

      const response = await this.drive.files.list({
        q: `modifiedTime > '${formattedDate}' and trashed = false`,
        fields: "files(id,name,mimeType,modifiedTime,size)",
        orderBy: "modifiedTime desc",
        pageSize: 100,
      })

      console.log(`📊 Query Results: Found ${response.data.files.length} files`)

      // Log first few files for debugging
      if (response.data.files.length > 0) {
        console.log(`📄 Sample files:`)
        response.data.files.slice(0, 3).forEach((file: any, index: number) => {
          console.log(`   ${index + 1}. ${file.name} (${file.modifiedTime})`)
        })
      }

      const files = response.data.files.map((file: any) => ({
        id: file.id,
        name: file.name,
        type: this.getFileType(file.mimeType),
        modifiedTime: file.modifiedTime,
        size: file.size ? this.formatFileSize(file.size) : undefined,
        mimeType: file.mimeType,
      }))

      // Cache the results
      this.setCache(cacheKey, files)
      return files
    } catch (error) {
      console.error("Error listing recent files:", error)
      throw new Error("Failed to list recent files from Google Drive")
    }
  }

  async findPDFsAddedToday(): Promise<DriveFile[]> {
    const cacheKey = this.getCacheKey('findPDFsAddedToday', {})
    const cached = this.getFromCache<DriveFile[]>(cacheKey)
    if (cached) {
      console.log(`📋 Using cached results for findPDFsAddedToday`)
      return cached
    }

    try {
      const today = new Date()
      today.setHours(0, 0, 0, 0)

      const response = await this.drive.files.list({
        q: `mimeType='application/pdf' and modifiedTime > '${today.toISOString()}' and trashed = false`,
        fields: "files(id,name,mimeType,modifiedTime,size)",
        orderBy: "modifiedTime desc",
      })

      const files = response.data.files.map((file: any) => ({
        id: file.id,
        name: file.name,
        type: this.getFileType(file.mimeType),
        modifiedTime: file.modifiedTime,
        size: file.size ? this.formatFileSize(file.size) : undefined,
        mimeType: file.mimeType,
      }))

      // Cache the results
      this.setCache(cacheKey, files)
      return files
    } catch (error) {
      console.error("Error finding PDFs added today:", error)
      throw new Error("Failed to find PDFs added today")
    }
  }

  async findFinanceSpreadsheets(): Promise<DriveFile[]> {
    const cacheKey = this.getCacheKey('findFinanceSpreadsheets', {})
    const cached = this.getFromCache<DriveFile[]>(cacheKey)
    if (cached) {
      console.log(`📋 Using cached results for findFinanceSpreadsheets`)
      return cached
    }

    try {
      const financeKeywords = [
        "finance",
        "financial",
        "budget",
        "expense",
        "revenue",
        "profit",
        "loss",
        "p&l",
        "accounting",
        "invoice",
      ]
      const spreadsheetMimeTypes = [
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.google-apps.spreadsheet",
      ]

      // Search by filename containing finance keywords
      const nameQueries = financeKeywords.map((keyword) => `name contains '${keyword}'`).join(" or ")
      const mimeTypeQuery = spreadsheetMimeTypes.map((type) => `mimeType='${type}'`).join(" or ")

      const query = `(${nameQueries}) and (${mimeTypeQuery}) and trashed = false`

      const response = await this.drive.files.list({
        q: query,
        fields: "files(id,name,mimeType,modifiedTime,size)",
        orderBy: "modifiedTime desc",
        pageSize: 50,
      })

      const files = response.data.files.map((file: any) => ({
        id: file.id,
        name: file.name,
        type: this.getFileType(file.mimeType),
        modifiedTime: file.modifiedTime,
        size: file.size ? this.formatFileSize(file.size) : undefined,
        mimeType: file.mimeType,
      }))

      // Cache the results
      this.setCache(cacheKey, files)
      return files
    } catch (error) {
      console.error("Error finding finance spreadsheets:", error)
      throw new Error("Failed to find finance-related spreadsheets")
    }
  }

  async deleteFiles(fileIds: string[]): Promise<{ success: string[]; failed: string[]; errors: { fileId: string; error: string }[] }> {
    const results: { success: string[]; failed: string[]; errors: { fileId: string; error: string }[] } = {
      success: [],
      failed: [],
      errors: []
    }

    for (const fileId of fileIds) {
      try {
        await this.drive.files.delete({ fileId })
        results.success.push(fileId)
        console.log(`✅ Successfully deleted file: ${fileId}`)
      } catch (error: any) {
        console.error(`❌ Error deleting file ${fileId}:`, error.message)

        // Handle different types of errors
        let errorMessage = "Unknown error occurred"

        if (error.code === 404 || error.status === 404) {
          errorMessage = "File not found (may have been already deleted)"
          console.log(`ℹ️  File ${fileId} not found - may have been already deleted or moved`)
        } else if (error.code === 403 || error.status === 403) {
          errorMessage = "Permission denied"
        } else if (error.code === 429 || error.status === 429) {
          errorMessage = "Rate limited - too many requests"
        } else if (error.code === 500 || error.status === 500) {
          errorMessage = "Google Drive server error"
        } else if (error.message) {
          errorMessage = error.message
        }

        results.failed.push(fileId)
        results.errors.push({
          fileId,
          error: errorMessage
        })
      }
    }

    // Summary logging
    console.log(`🗑️  Deletion Summary:`)
    console.log(`   ✅ Successful: ${results.success.length}`)
    console.log(`   ❌ Failed: ${results.failed.length}`)

    if (results.errors.length > 0) {
      console.log(`   Error details:`)
      results.errors.forEach((err, index) => {
        console.log(`     ${index + 1}. ${err.fileId}: ${err.error}`)
      })
    }

    return results
  }

  async getFileMetadata(fileId: string): Promise<any> {
    const cacheKey = this.getCacheKey('getFileMetadata', { fileId })
    const cached = this.getFromCache<any>(cacheKey)
    if (cached) {
      console.log(`📋 Using cached metadata for file: ${fileId}`)
      return cached
    }

    try {
      const response = await this.drive.files.get({
        fileId,
        fields: "id,name,mimeType,modifiedTime,size,parents,webViewLink",
      })

      // Cache the metadata
      this.setCache(cacheKey, response.data)
      return response.data
    } catch (error) {
      console.error(`Error getting file metadata for ${fileId}:`, error)
      throw new Error("Failed to get file metadata")
    }
  }

  async getDocumentSharingInfo(fileId: string): Promise<{
    isPublic: boolean;
    canExport: boolean;
    sharingSettings: any;
  }> {
    try {
      const response = await this.drive.files.get({
        fileId,
        fields: "id,name,shared,owners,permissions,capabilities",
      })

      const file = response.data
      const canExport = file.capabilities?.canExport || false
      const isPublic = file.shared && file.permissions?.some((p: any) => p.type === 'anyone' && p.role === 'reader')

      return {
        isPublic,
        canExport,
        sharingSettings: {
          shared: file.shared,
          owners: file.owners,
          permissions: file.permissions,
          capabilities: file.capabilities
        }
      }
    } catch (error) {
      console.error(`Error getting sharing info for ${fileId}:`, error)
      return {
        isPublic: false,
        canExport: false,
        sharingSettings: null
      }
    }
  }

  async tryAlternativeDocumentAccess(fileId: string, webViewLink: string): Promise<string> {
    try {
      // For public documents that can't be exported, provide helpful guidance
      const sharingInfo = await this.getDocumentSharingInfo(fileId)

      if (sharingInfo.isPublic) {
        return `Since this is a publicly accessible document, here are your options to read its content:

**Option 1: View in Browser**
1. Click this link: ${webViewLink}
2. Select all text (Ctrl+A / Cmd+A)
3. Copy and paste the content here for analysis

**Option 2: Download as PDF**
1. Click the link above
2. Click "File" → "Download" → "PDF Document"
3. Upload the PDF to an AI tool for analysis

**Option 3: Share with AI Assistant**
1. Open the document
2. Click "Share" button
3. Add my email as an editor
4. Then I can read the content directly

**Why this restriction exists:** Google Drive blocks programmatic export of Google Docs content for security reasons, even for public documents.`
      }

      return `This document has restricted access. Please ask the owner to share it with you or grant editing permissions.`
    } catch (error) {
      console.error(`Error in alternative access for ${fileId}:`, error)
      return `Unable to determine alternative access methods. Please try viewing the document directly.`
    }
  }

  async searchFilesByName(searchTerm: string): Promise<DriveFile[]> {
    const cacheKey = this.getCacheKey('searchFilesByName', { searchTerm })
    const cached = this.getFromCache<DriveFile[]>(cacheKey)
    if (cached) {
      console.log(`📋 Using cached results for searchFilesByName: "${searchTerm}"`)
      return cached
    }

    try {
      console.log(`🔍 Searching for files containing: "${searchTerm}"`)

      // Try multiple search approaches for better results
      let allFiles: DriveFile[] = []

      // Approach 1: Exact phrase match
      try {
        const exactResponse = await this.drive.files.list({
          q: `name contains '${searchTerm}' and trashed = false`,
          fields: "files(id,name,mimeType,modifiedTime,size,webViewLink)",
          orderBy: "modifiedTime desc",
          pageSize: 20,
        })
        allFiles = exactResponse.data.files.map((file: any) => ({
          id: file.id,
          name: file.name,
          type: this.getFileType(file.mimeType),
          modifiedTime: file.modifiedTime,
          size: file.size ? this.formatFileSize(file.size) : undefined,
          mimeType: file.mimeType,
          webViewLink: file.webViewLink,
        }))
        console.log(`🔍 Exact search found ${allFiles.length} files`)
      } catch (exactError: any) {
        console.log(`🔍 Exact search failed: ${exactError?.message || 'Unknown error'}`)
      }

      // Approach 2: If exact search didn't find much, try partial word matches
      if (allFiles.length === 0 && searchTerm.length > 5) {
        const words = searchTerm.split(/\s+/).filter(word => word.length > 2)
        console.log(`🔍 Trying partial word matches for: ${words.join(', ')}`)

        // Run word searches in parallel
        const wordPromises = words.slice(0, 3).map(async (word) => {
          try {
            const wordResponse = await this.drive.files.list({
              q: `name contains '${word}' and trashed = false`,
              fields: "files(id,name,mimeType,modifiedTime,size,webViewLink)",
              orderBy: "modifiedTime desc",
              pageSize: 10,
            })

            const wordFiles = wordResponse.data.files.map((file: any) => ({
              id: file.id,
              name: file.name,
              type: this.getFileType(file.mimeType),
              modifiedTime: file.modifiedTime,
              size: file.size ? this.formatFileSize(file.size) : undefined,
              mimeType: file.mimeType,
              webViewLink: file.webViewLink,
            }))

            console.log(`🔍 Word "${word}" found ${wordFiles.length} additional files`)
            return wordFiles
          } catch (wordError: any) {
            console.log(`🔍 Word search failed for "${word}": ${wordError?.message || 'Unknown error'}`)
            return []
          }
        })

        const wordResults = await Promise.all(wordPromises)

        // Combine results and deduplicate
        for (const wordFiles of wordResults) {
          for (const file of wordFiles) {
            if (!allFiles.some(existing => existing.id === file.id)) {
              allFiles.push(file)
            }
          }
        }
      }

      // Sort by relevance (files with more matching words first)
      allFiles.sort((a, b) => {
        const aMatches = searchTerm.toLowerCase().split(/\s+/).filter(word =>
          a.name.toLowerCase().includes(word)
        ).length
        const bMatches = searchTerm.toLowerCase().split(/\s+/).filter(word =>
          b.name.toLowerCase().includes(word)
        ).length
        return bMatches - aMatches
      })

      console.log(`🔍 Total unique files found: ${allFiles.length}`)

      // Cache the results
      this.setCache(cacheKey, allFiles)
      return allFiles
    } catch (error) {
      console.error("Error searching files by name:", error)
      throw new Error("Failed to search files by name")
    }
  }

  async exportDocumentContent(fileId: string): Promise<string> {
    try {
      // Get file metadata first to determine the MIME type
      const metadata = await this.getFileMetadata(fileId)
      const mimeType = metadata.mimeType
      const fileName = metadata.name

      console.log(`📄 Exporting document ${fileId} (${fileName}) with MIME type: ${mimeType}`)

      // Handle different Google Drive document types
      if (mimeType === 'application/vnd.google-apps.document') {
        // Google Docs - export as plain text
        console.log(`📄 Attempting to export Google Doc as plain text`)
        const response = await this.drive.files.export({
          fileId,
          mimeType: 'text/plain'
        })
        return response.data as string
      } else if (mimeType === 'application/vnd.google-apps.spreadsheet') {
        // Google Sheets - export as CSV
        console.log(`📄 Attempting to export Google Sheet as CSV`)
        const response = await this.drive.files.export({
          fileId,
          mimeType: 'text/csv'
        })
        return response.data as string
      } else if (mimeType === 'application/pdf') {
        // PDF files - provide helpful guidance since we can't extract text directly
        console.log(`📄 PDF file detected - providing user guidance instead of text extraction`)
        const webViewLink = metadata.webViewLink || `https://drive.google.com/file/d/${fileId}/view`
        const pdfGuidance = `This is a PDF document named "${fileName}". While I can't directly extract the text content from PDFs due to Google Drive API limitations, here are several ways you can access and work with this document:

**Option 1: View Online**
Click this link to view the PDF directly in your browser:
${webViewLink}

**Option 2: Download and Read Locally**
1. Click the link above
2. Click the "Download" button in Google Drive
3. Open the downloaded PDF with any PDF reader (Adobe Acrobat, browser, etc.)

**Option 3: Extract Text Using Online Tools**
1. Download the PDF
2. Use online PDF-to-text converters like:
   - SmallPDF (smallpdf.com)
   - ILovePDF (ilovepdf.com)
   - PDF24 (pdf24.org)

**Option 4: Use AI-Powered PDF Readers**
1. Download the PDF
2. Upload to ChatGPT, Claude, or other AI tools that can read PDFs
3. Ask them to summarize or explain the content

**Document Information:**
• **File**: ${fileName}
• **Size**: ${this.formatFileSize(metadata.size)}
• **Modified**: ${new Date(metadata.modifiedTime).toLocaleDateString()}

Would you like me to help you find other documents, or would you prefer to work with this PDF using one of the methods above?`
        
        return pdfGuidance
      } else if (mimeType.startsWith('text/')) {
        // Plain text files - download directly
        console.log(`📄 Attempting to download plain text file`)
        const response = await this.drive.files.get({
          fileId,
          alt: 'media'
        })
        return response.data as string
      } else if (mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
                 mimeType === 'application/msword') {
        // Word documents - we can't directly extract text
        console.log(`📄 Word document detected - cannot extract text content directly`)
        const webViewLink = metadata.webViewLink || `https://drive.google.com/file/d/${fileId}/view`
        return `This is a Word document named "${fileName}". To read the content, please download and open it manually using Microsoft Word or a compatible reader like Google Docs or LibreOffice.

**Document link**: ${webViewLink}

**Document Information:**
• **File**: ${fileName}
• **Size**: ${this.formatFileSize(metadata.size)}
• **Modified**: ${new Date(metadata.modifiedTime).toLocaleDateString()}`
      } else if (mimeType === 'application/vnd.ms-excel' || 
                 mimeType === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
        // Excel files - we can't directly extract content
        console.log(`📄 Excel file detected - cannot extract content directly`)
        const webViewLink = metadata.webViewLink || `https://drive.google.com/file/d/${fileId}/view`
        return `This is an Excel spreadsheet named "${fileName}". To view the content, please download and open it manually using Microsoft Excel or a compatible reader like Google Sheets or LibreOffice Calc.

**Document link**: ${webViewLink}

**Document Information:**
• **File**: ${fileName}
• **Size**: ${this.formatFileSize(metadata.size)}
• **Modified**: ${new Date(metadata.modifiedTime).toLocaleDateString()}`
      } else {
        // Other file types
        console.log(`📄 Unsupported file type: ${mimeType} for file: ${fileName}`)
        const webViewLink = metadata.webViewLink || `https://drive.google.com/file/d/${fileId}/view`
        return `This file named "${fileName}" has an unsupported format (${mimeType}) for content extraction. 

**Supported formats for content reading:**
• Google Docs (.gdoc)
• Google Sheets (.gsheet) 
• Plain text files (.txt)
• Some other text-based formats

**For this file type, you can:**
1. View it online: ${webViewLink}
2. Download it and open with appropriate software
3. Ask me to help you find other documents

**Document Information:**
• **File**: ${fileName}
• **Type**: ${this.getFileType(mimeType)}
• **Size**: ${this.formatFileSize(metadata.size)}
• **Modified**: ${new Date(metadata.modifiedTime).toLocaleDateString()}`
      }
    } catch (error: any) {
      console.error(`Error exporting document content for ${fileId}:`, error)

      // Handle specific error cases with more detailed information
      if (error.code === 403 || error.status === 403) {
        const errorMessage = error?.message || error?.response?.data?.error?.message || 'Unknown error'
        console.log(`📄 403 Error details: ${errorMessage}`)

        if (errorMessage.includes('cannot be exported by the user') || errorMessage.includes('export')) {
          return `Access denied: This Google Doc cannot be exported programmatically. This might be because:\n\n• The document owner has disabled content export\n• The document has restricted sharing settings\n• Google has blocked programmatic access to this file\n\nHowever, you can still view the document directly by using the document link provided above.\n\nIf you need to read the content, you can:\n1. Copy the text manually from the document\n2. Ask the document owner to enable export permissions\n3. Download the document as PDF from Google Drive`
        }

        return `Access denied: You don't have permission to read this document's content. This might be because:\n\n• The document is not shared with your Google account\n• You need to sign out and sign back in to grant additional permissions\n• The document owner has restricted access\n\nTry signing out and signing back in, or ask the document owner to share it with you.`
      } else if (error.code === 404 || error.status === 404) {
        return `Document not found: The document may have been deleted or moved.`
      } else {
        return `Error reading document: ${error?.message || 'Unknown error occurred'}`
      }
    }
  }

  async getDocumentSummary(fileId: string, maxLength: number = 2000): Promise<{
    content: string;
    summary: string;
    canRead: boolean;
  }> {
    try {
      console.log(`📄 Getting document summary for file: ${fileId}`)
      
      // First get file metadata to understand the file type
      const metadata = await this.getFileMetadata(fileId)
      console.log(`📄 File metadata:`, {
        name: metadata.name,
        mimeType: metadata.mimeType,
        size: metadata.size
      })
      
      const content = await this.exportDocumentContent(fileId)

      // Check if we got actual content or just an error message
      const canRead = !content.includes('cannot extract') &&
                     !content.includes('not supported') &&
                     !content.includes('Access denied') &&
                     !content.includes('Document not found') &&
                     !content.includes('error reading')

      let summary = content
      if (canRead && content.length > maxLength) {
        summary = content.substring(0, maxLength) + '...'
      }

      console.log(`📄 Document summary result: canRead=${canRead}, contentLength=${content.length}`)

      return {
        content,
        summary,
        canRead
      }
    } catch (error: any) {
      console.error(`Error getting document summary for ${fileId}:`, error)
      return {
        content: `Error reading document: ${error?.message || 'Unknown error'}`,
        summary: 'Unable to read document content',
        canRead: false
      }
    }
  }
}

// Factory function instead of singleton since we need access token
export function createDriveService(accessToken: string, refreshToken?: string): GoogleDriveService {
  return new GoogleDriveService(accessToken, refreshToken)
}
