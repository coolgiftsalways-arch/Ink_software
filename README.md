# Ink Studio

Booking and client software for tattoo artists.
React, Express and PostgreSQL (Supabase), all in TypeScript.

## Set up on your computer

You need Node.js 22.12 or newer.

1. `npm install`
2. Copy `.env.example` to `.env`.
3. In Supabase, click **Connect**, copy the **Session pooler** address and paste
   it after `DATABASE_ADMIN_URL=`. Replace `[YOUR-PASSWORD]` with your password.
4. In Supabase's database settings, download the certificate under **SSL
   Configuration**. Save it as `database/supabase-ca.crt`.
5. `npm run db:setup` creates the tables and fills in the rest of `.env`.
6. `npm run dev`, then open http://localhost:3000.

`npm run dev` is test mode: no SMS is sent and the OTP is always 123456.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app in test mode |
| `npm test` | Checks logins, studio separation and the booking form |
| `npm run check` | Finds type mistakes |
| `npm run build` | Prepares the live version |
| `npm start` | Runs the live version |
| `npm run db:generate` | After editing `database/schema.ts`: writes the change |
| `npm run db:setup` | Applies new changes to the database |

## How studios are kept apart

- The server takes the studio from the login, never from the browser.
- All studio data goes through `withStudio()` in `server/db.ts`.
- The database hides other studios' rows by itself (row-level security). The app
  logs in as `ink_app`, a user that cannot switch this off.

**A new table with client data** needs a `studio_id`, and its own grant and
`own_studio` policy like the ones in `database/migrations/0001_security.sql`.
Run `npx drizzle-kit generate --custom --name <name>` to add them. `npm test`
fails if a table has no row-level security.

## Going live

1. Create a separate Supabase project for real clients, in Mumbai, on a paid plan
   with daily backups.
2. Run `npm run db:setup` once with that project's address in `.env`. Empty
   `DATABASE_URL` first, so it gets its own login.
3. On the host, set `DATABASE_URL`, `APP_SECRET`, `MSG91_AUTH_KEY`,
   `MSG91_WIDGET_ID` and `MSG91_WIDGET_TOKEN`. Do **not** put
   `DATABASE_ADMIN_URL` there.
4. Build with `npm install && npm run build`. Start with `npm start`.
5. `https://your-domain/api/health` should show `{"ok":true}`.
