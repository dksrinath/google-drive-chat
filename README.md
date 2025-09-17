# Google Drive Chat Assistant

## Overview
A modern, production-ready Google Drive chat application. This application features OAuth 2.0 authentication, Google Gemini AI integration, and a clean, professional UI.

## Features

## Key Features
- Secure OAuth Authentication: Login with Google using OAuth 2.0
- Multi-Agent AI System: Specialized agents for retrieval, actions, and safety guardrails
- OAuth 2.0 Authentication: Secure Google Login with proper token management
- Modern UI/UX: Clean, responsive design with dark/light mode support
- Google Gemini AI: Advanced intent recognition and natural language processing
- Safety First: Confirmation dialogs and bulk operation limits
- Modern UI/UX: Clean, minimalist design with dark/light mode support
- Real-time Chat: Streaming responses with loading states and animations
- Multi-Agent Architecture: Sophisticated AI agents for different functionalities
- Fully Responsive: Works perfectly on mobile, tablet, and desktop
- Production Ready: Optimized for Vercel deployment with proper error handling

### Core Capabilities

## Quick Start

1. List Recent Files: "Show all files added to Drive over the last 3 months"
2. Delete PDFs Safely: "Delete the PDFs added to Drive today" (with confirmation)
3. Find Finance Files: "Fetch Excel files related to finance"

## Tech Stack

- Frontend: Next.js 14, TypeScript, Tailwind CSS, shadcn/ui
- Authentication: NextAuth.js with Google OAuth 2.0
- AI: Google Gemini Pro API
- Google Drive: Google Drive API v3
- Styling: Tailwind CSS with dark/light theme support
- Icons: Lucide React

## Prerequisites

- Node.js 18+ and pnpm
- Google Cloud Console project with OAuth 2.0 credentials
- Google Gemini API key

## Quick Start

### 1. Prerequisites

- Node.js 18+ and pnpm
- Google Cloud Console account
- Google AI Studio account (for Gemini API)

### 2. Google Cloud Setup

1. Create a Google Cloud Project:
   - Go to [Google Cloud Console](https://console.cloud.google.com/)
   - Create a new project or select existing one

2. Enable APIs:
   - Enable Google Drive API
   - Enable Google+ API (for OAuth)

3. Create OAuth 2.0 Credentials:
   - Navigate to APIs & Services > Credentials
   - Click "Create Credentials" > "OAuth 2.0 Client IDs"
   - Application type: Web application
   - Authorized redirect URIs: `http://localhost:3000/api/auth/callback/google`
   - Note down the Client ID and Client Secret

### 3. Get Gemini API Key

1. Visit [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Create a new API key
3. Copy the key for environment setup

### 5. Environment Configuration

Edit `.env.local` with your credentials:

```env
# Google OAuth 2.0 Credentials
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret

# NextAuth Configuration
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=your-nextauth-secret-key

# Google Gemini AI API
GEMINI_API_KEY=your-gemini-api-key

# Optional: Gemini Model
GEMINI_MODEL=gemini-pro
```

**Generate NextAuth Secret**:
```bash
openssl rand -base64 32
```

### 6. Run Development Server

```bash
pnpm dev
```

Visit [http://localhost:3000](http://localhost:3000) to see the application.

## Configuration

### Google Drive Permissions

The application requests these Google Drive scopes:
- `https://www.googleapis.com/auth/drive.metadata.readonly` - Read file metadata
- `https://www.googleapis.com/auth/drive` - Full access (for file operations)

### AI Model Configuration

You can customize the Gemini model in your environment:

```env
GEMINI_MODEL=gemini-pro        # Default
GEMINI_MODEL=gemini-pro-vision # For image analysis (future feature)
```

## Deployment

### Vercel (Recommended)

1. Push to GitHub
2. Connect to Vercel
3. Set Environment Variables in Vercel dashboard
4. Update OAuth Redirect to your production domain
5. Deploy

### Manual Deployment

```bash
# Build the application
pnpm build

# Start production server
pnpm start
```

### Environment Variables for Production

```env
GOOGLE_CLIENT_ID=your-production-client-id
GOOGLE_CLIENT_SECRET=your-production-client-secret
NEXTAUTH_URL=https://your-domain.vercel.app
NEXTAUTH_SECRET=your-production-secret
GEMINI_API_KEY=your-gemini-api-key
```

### Multi-Agent System

1. Retrieval Agent (`RetrievalAgent`)
   - Parses user intent using Gemini AI
   - Searches Google Drive using appropriate filters
   - Fallback pattern matching when AI is unavailable

2. Action Agent (`ActionAgent`)
   - Handles file operations (delete, move, etc.)
   - Manages confirmation workflows
   - Executes approved actions safely

3. Guardrail Agent (`GuardrailAgent`)
   - AI-powered safety validation
   - Rule-based operation limits
   - Prevents dangerous bulk operations

4. Orchestrator (`AgentOrchestrator`)
   - Coordinates agent interactions
   - Manages request flow and context
   - Handles authentication and session state

### AI Integration

Google Gemini Usage:
- Intent Parsing: Understands user requests ("delete PDFs" → delete_pdfs intent)
- Safety Validation: Analyzes operations for potential risks
- Response Generation: Creates natural, helpful responses
- File Relevance: Enhances search results with semantic understanding

Example Prompt Templates:
```javascript
// Intent Classification
"Classify intent: 'Delete PDFs added today' → {intent: 'delete_pdfs', confidence: 0.95}"

// Safety Validation
"Analyze operation: delete 15 files. Safe? Provide warnings and recommendations."

// Response Generation
"Generate friendly response for: Found 3 finance spreadsheets in user's Drive."
```



## API Reference

### Core Endpoints

#### `POST /api/chat`
Process user messages and return agent responses.

**Request**:
```json
{
  "message": "Delete the PDFs added to Drive today",
  "sessionId": "optional-session-id"
}
```

**Response**:
```json
{
  "message": "I found 3 PDF files added today...",
  "files": [...],
  "actionCard": {
    "id": "delete_123",
    "type": "delete",
    "title": "Confirm Deletion",
    "description": "This will permanently delete 3 PDF files",
    "files": [...],
    "pending": true
  },
  "success": true,
  "aiEnabled": true
}
```

#### `POST /api/confirm`
Handle action confirmations.

**Request**:
```json
{
  "actionId": "delete_123",
  "confirm": true,
  "fileIds": ["file1", "file2"]
}
```

#### `GET /api/health`
Health check endpoint.

**Response**:
```json
{
  "status": "OK",
  "timestamp": "2024-01-01T00:00:00.000Z",
  "service": "Google Drive Chat Assistant"
}
```

### Authentication Flow

1. User clicks "Sign in with Google"
2. Redirect to Google OAuth consent screen
3. User grants Drive permissions
4. Callback to `/api/auth/callback/google`
5. Session created with access token
6. Token used for subsequent Drive API calls

## UI/UX Features

### Design System

- Color Palette: Slate/Zinc primary with blue accents
- Typography: GeistSans with clear hierarchy
- Components: shadcn/ui for consistent, accessible components
- Animations: Smooth transitions with Tailwind CSS and Framer Motion
- Themes: Auto-switching dark/light modes

### Responsive Design

- Mobile: Optimized chat interface with touch-friendly buttons
- Tablet: Balanced layout with collapsible sidebars
- Desktop: Full-featured experience with keyboard shortcuts

### Accessibility

- Screen Readers: Proper ARIA labels and semantic HTML
- Keyboard Navigation: Full keyboard support
- Color Contrast: WCAG 2.1 AA compliant
- Focus Management: Clear focus indicators

## Security

### Authentication Security

- OAuth 2.0: Industry-standard authentication
- HTTPS Only: All production traffic encrypted
- CSRF Protection: Built-in NextAuth protections
- Session Management: Secure JWT tokens

### Data Privacy

- No Persistent Storage: File data never stored locally
- Minimal Permissions: Only necessary Drive scopes requested
- Audit Logging: All file operations logged
- User Consent: Clear permission explanations

### API Security

- Rate Limiting: Prevents API abuse
- Input Validation: All inputs sanitized
- Error Handling: No sensitive data in error messages
- CORS Configuration: Restricted origins

## Testing

### Manual Testing Checklist

- [ ] OAuth login flow works correctly
- [ ] All three core user stories function
- [ ] Confirmation dialogs prevent accidental deletions
- [ ] Error handling displays user-friendly messages
- [ ] Responsive design works on all devices
- [ ] Dark/light theme switching

### Test Data Setup

Create test files in your Google Drive:
- Some PDF files (for deletion testing)
- Excel files with "finance", "budget" in names
- Various files from different time periods

## Troubleshooting

### Common Issues

"Authentication required" error:
- Check OAuth credentials are correct
- Verify redirect URLs match exactly
- Ensure Drive API is enabled

"AI generation failed" error:
- Verify Gemini API key is valid
- Check API quotas in Google AI Studio
- Ensure network connectivity

"Permission denied" on Drive operations:
- Confirm user granted Drive permissions
- Check OAuth scope configuration
- Verify file sharing permissions

### Debug Mode

Set `NODE_ENV=development` for detailed logging:

```bash
NODE_ENV=development pnpm dev
```

## Performance

### Optimization Features

- Code Splitting: Automatic route-based splitting
- Image Optimization: Next.js Image component
- Bundle Analysis: Built-in analyzer
- Caching: API response caching where appropriate

### Monitoring

- Error Tracking: Comprehensive error boundaries
- User Experience: Loading states and feedback

## Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Development Guidelines

- Follow TypeScript strict mode
- Use shadcn/ui components when possible
- Maintain test coverage
- Update documentation for new features

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Loom Demo Script

5-Minute Video Structure:

1. Problem & Approach (30s)
   - Multi-agent system for Google Drive management
   - OAuth security + Gemini AI integration

2. Live Demo (2min)
   - Sign in with Google
   - List recent files
   - Delete PDFs with confirmation
   - Find finance spreadsheets

3. Code Walkthrough (1min)
   - Agent architecture (orchestrator → agents)
   - API routes with authentication
   - Modern UI components

4. Tech Stack & Services (45s)
   - NextAuth for OAuth 2.0
   - Google Drive API integration
   - Gemini AI for intelligent responses
   - Local development setup

5. AI Usage Examples (45s)
   - Show Gemini prompt templates
   - Intent parsing examples
   - Safety validation in action

## Links

- [Google Cloud Console](https://console.cloud.google.com/)
- [Google AI Studio](https://makersuite.google.com/)
- [NextAuth.js Documentation](https://next-auth.js.org/)
- [shadcn/ui Components](https://ui.shadcn.com/)

---
