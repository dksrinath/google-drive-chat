import { NextAuthOptions } from "next-auth"
import GoogleProvider from "next-auth/providers/google"

// Only validate environment variables in production runtime
const isDev = process.env.NODE_ENV === 'development'
const isBuild = process.env.NODE_ENV === undefined || process.env.NEXT_PHASE === 'phase-production-build'

if (!isBuild && !isDev && (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET)) {
  throw new Error("Missing required Google OAuth environment variables")
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || 'dummy-client-id',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || 'dummy-client-secret',
      authorization: {
        params: {
          scope: [
            "openid",
            "email",
            "profile",
            "https://www.googleapis.com/auth/drive",
          ].join(" "),
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token
        token.refreshToken = account.refresh_token
      }
      return token
    },
    async session({ session, token }) {
      session.accessToken = token.accessToken as string
      session.refreshToken = token.refreshToken as string
      return session
    },
  },
  pages: {
    signIn: "/auth/signin",
    error: "/auth/error",
    signOut: "/", // Redirect to home page after logout
  },
  session: {
    strategy: "jwt",
  },
  secret: process.env.NEXTAUTH_SECRET || 'dummy-secret-for-build',
  events: {
    async signOut({ token, session }) {
      console.log("User signed out", { token: !!token, session: !!session })
    },
  },
}