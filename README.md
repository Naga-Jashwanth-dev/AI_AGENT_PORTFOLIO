# INFINITY CODERS AI

A Next.js portfolio and AI workspace. Account identities and sessions are handled by Neon Auth; account profiles, chat conversations, messages, and generated portfolios are stored in PostgreSQL. Portfolio records keep a durable slug, which is used with the active site domain to form the share URL.

## Run on another host

1. Install the pinned dependencies with `pnpm install` and start the app with `pnpm dev` (or deploy this project to Vercel).
2. Configure the environment variables from `.env.example` in the host's secure environment settings. Never commit a real `.env` file, database URL, auth secret, or provider token.
3. Connect the same Neon database and Neon Auth project to keep using the existing accounts and records. Apply `database/schema.sql` only when preparing a fresh database; it creates the app-owned tables and indexes without deleting existing data. Neon Auth's `neon_auth` tables are managed by Neon Auth and are not created by this script.
4. Connect the same Blob store for portfolio photos and configure a Groq API key for AI features. Configure the optional Twilio values only if the SMS webhook feature is used.
5. Add each new deployment's exact origin to the Neon Auth trusted origins before testing sign-in. The production domain is used to build portfolio URLs; the saved slug remains the same when the host changes.

## Data and ZIP portability

A source-code ZIP contains the application code, not the live Neon records, Blob files, authentication credentials, or the v0 chat that produced the code. To see the existing accounts, chats, profiles, and portfolio history on another deployment, configure that deployment to use the same Neon Auth project, database, and Blob store. A different database is a separate data set; the schema script creates empty tables and does not copy accounts or history. Do not copy password hashes, session tokens, or provider secrets into a ZIP. Neon Auth remains responsible for credentials and sessions.

The app does not automatically delete account profiles, chats, or portfolios. Daily encrypted database and Blob snapshots are stored in Vercel Blob without an app-level age-based expiry. Storage quotas, provider retention settings, and account availability still apply, so this is not an absolute guarantee of permanent storage; keep an encrypted export in a separate location for disaster recovery. Use the same Neon project and Blob store when changing deployments, or restore an encrypted workspace backup into the destination database.

## Privacy behavior

A newly generated portfolio is published by default and accessible to anyone with its share URL in a browser. Its owner can make it private or republish it from the signed-in workspace; only published portfolios are served at their share URLs. Extracted resume text remains in the account's database record and is not rendered on the public portfolio page. The uploaded resume file itself is not retained. Chat attachments are processed for the current request; chat history stores the message and attachment name, not the original attachment file.
