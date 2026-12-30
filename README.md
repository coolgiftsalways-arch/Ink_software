# Ink Convention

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

`npm run dev` is test mode: no SMS is sent and the code is always 123456.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app in test mode |
| `npm test` | Checks logins, studio separation, quotes, the calendar, artist pages, Design Rooms and messages |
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

## The artist's page

`/book/<name>` is the artist's public website. They fill it in under **My page**.

- Photos are made smaller in the browser, which also removes the location a phone
  saves in them. At most 40 per artist, about 0.5 MB each. See "Photo storage" below.
- The round button in the corner opens the assistant. Clients can speak, type or tap.
  “Fill with AI” in the form asks every question there, and works without a key too.
  It shows everything, and sends only after the client says yes or taps Send. By itself,
  `web/src/assistant.ts` looks for words it knows and gives a fixed answer. Artists
  can add up to 6 questions. `web/src/voice.ts` listens and speaks with the browser's
  own speech service, so there is no account or cost. It needs https (or localhost).
- On the live site, `server/share.ts` adds the artist's name and photo to the page
  for WhatsApp previews and Google. `npm run dev` does not do this.

## The Design Room

Every request has a private room, where the client and the artist chat and see the
design on a photo of the client's own skin. The server part is `server/routes/room.ts`,
the page is `web/src/pages/Room.tsx` with its parts in `web/src/room/`.

- The client opens it with a private link (`/room/...`), without an account. On a new
  phone they also type the last 4 digits of their number. After 5 wrong tries the room
  locks until the artist unlocks it.
- To come back, clients open **My chats** (`/my-chats`), which lists their rooms with all
  artists. The list is only in their browser (`web/src/room/saved.ts`), so there is no
  login, and artists can't see each other. Opening a link adds that room to the list.
- Links are signed with `APP_SECRET`. **Changing `APP_SECRET` breaks all links already
  sent.**
- Photos are private: only the two of them can open one. The artist can delete every
  photo except designs, and clients can delete their own. At most 10 photos from the client and 60 from the artist
  in each room, about 0.4 MB each, stored like the other photos.
- Messages and approvals (`room_posts`) can't be changed or deleted by the app.
- When a client approves a design with a price, the enquiry moves to **Quoted** and
  comes up under **Follow up**, ready to book a date.
- Placing a design is done in the browser (`web/src/room/OnSkin.tsx`). It costs nothing.
- One photo holds up to 6 designs and texts (`more` in `RoomDesign`). Text is drawn as a
  picture first (`web/src/room/Lettering.tsx`), so it is tattooed like any other design.
- Zoom is in `web/src/room/zoom.ts`. Colours the artist mixes are saved as `#rrggbb`.
- **Real size:** the artist draws a line over something with a known size, like a wrist or a
  bank card (`web/src/room/Measure.tsx`). The design then keeps `photoCm`, the real width of
  the whole photo, and shows its size in cm. White paper around a drawing is cut off first.
- **Try it live** (`web/src/room/Live.tsx`, called **Show on client’s arm** for the artist) shows the design on the skin in the camera.
  `track.ts` follows the spot from picture to picture, `live.ts` draws the ink, and
  `live.worker.ts` does the slow part. The video never leaves the device. Only a photo that
  somebody sends to the chat is saved. Browsers open the camera only on `https` or `localhost`.
- How ink looks in skin is in `web/src/room/ink.ts`, and the shading styles are in
  `web/src/room/look.ts`. The numbers for black, grey and colour were measured on a photo
  of a real tattoo.
- **Inbox** (`web/src/pages/Inbox.tsx`) lists all these chats. It is the same chat as in
  the room. WhatsApp messages don't appear there.
- Deleting an enquiry also deletes its Design Room, with the chat and photos.
- Clients are not told automatically about new messages yet. The artist taps **Tell
  them on WhatsApp**.
- Mention the body photos in your privacy policy.

### The deposit

The artist adds a UPI ID in **Settings**. After a client approves a design, the room
shows a UPI code with the amount in it. The artist can also ask by hand.

- The money goes from the client's UPI app straight to the artist. The app never touches
  it and **can't see whether it arrived**: the artist checks it and taps **Yes, it arrived**.
- Every step is a post in the room (`room_posts`), so none can be changed later.
- The page is `web/src/room/Deposit.tsx`, the server part is in `server/routes/room.ts`.

## Real AI for the assistant

With `ANTHROPIC_API_KEY` in `.env`, Claude answers what clients type or say.
Buttons and planning keep their fixed answers, which are free. If the AI is not
available, clients get a fixed answer. The code is in `server/ai.ts`.

1. Make an account on https://platform.claude.com and buy a small amount of credit.
   Leave automatic top-up off: the credit is then the most you can spend.
2. Create a key under **API keys** and put it after `ANTHROPIC_API_KEY=`.
3. Run `npm run db:setup`, then start the app. It prints `AI assistant: on`.

- At most 50 questions a day for each artist (`MAX_PER_DAY`), and 30 an hour from
  one visitor.
- `AI_MODEL` chooses the model. Try your own questions again after changing it.
- The AI only gets the question, the conversation so far and what is public on the
  artist's page. It never sees requests or phone numbers, unless a client types one
  in a question. Names and numbers given for the form are not sent to it. Mention this in your privacy policy.

## Automatic messages

Each message is a row in `messages`. Its job waits in the database (pg-boss,
schema `pgboss`), so nothing is lost when the server restarts. The code is in
`server/automations.ts`.

- Sent between 9 am and 8 pm, Indian time. Never sent twice.
- If we can't tell whether WhatsApp got a message, it is not sent again.
- At most 100 messages a day per studio.
- `npm run dev` never messages clients. It only sends to the numbers in
  `WHATSAPP_TEST_NUMBERS`.

**Connect WhatsApp (Interakt)**

1. Create seven templates in Interakt: category *Utility*, language *English*
   (code `en`). WhatsApp may move the follow-up to *Marketing*, which costs more.

   | Setting in `.env` | Text |
   | --- | --- |
   | `TEMPLATE_REQUEST_RECEIVED` | Hi {{1}}, your tattoo request reached {{2}}. They will reply to you on WhatsApp with a price and a date. Reply STOP to stop these messages. |
   | `TEMPLATE_ARTIST_ALERT` | New tattoo request from {{1}}: {{2}}. Budget: {{3}}. Open Ink Convention to reply. |
   | `TEMPLATE_QUOTE_FOLLOW_UP` | Hi {{1}}, {{2}} sent you a quote of {{3}} for your tattoo. Would you like to go ahead? Please message them on WhatsApp: {{4}}. Reply STOP to stop these messages. |
   | `TEMPLATE_BOOKING_CONFIRMED` | Hi {{1}}, your tattoo at {{2}} is booked for {{3}} at {{4}}. Address: {{5}}. To change it, please message them on WhatsApp: {{6}}. Reply STOP to stop these messages. |
   | `TEMPLATE_BOOKING_REMINDER` | Hi {{1}}, a reminder of your tattoo at {{2}} on {{3}} at {{4}}. Address: {{5}}. If you can’t make it, please message them on WhatsApp: {{6}}. Reply STOP to stop these messages. |
   | `TEMPLATE_AFTERCARE` | Hi {{1}}, thank you for getting your tattoo at {{2}}. Here is how to take care of it: {{3}} . Questions? Please message them on WhatsApp: {{4}}. Reply STOP to stop these messages. |
   | `TEMPLATE_REVIEW_REQUEST` | Hi {{1}}, how is your tattoo from {{2}} healing? If you are happy with it, a short review helps them a lot: {{3}} . Reply STOP to stop these messages. |

2. After approval, put each template's code name after its setting, and the API
   key after `INTERAKT_API_KEY`.
3. For STOP: in Interakt, set the webhook address to
   `https://your-domain/api/webhooks/interakt` with a secret key, and put the same
   key after `INTERAKT_WEBHOOK_SECRET`. Do this before messaging real clients, then
   reply STOP from your own phone and check that the next message is not sent.

## The plan: 15 days free, then ₹499 a month or ₹4,990 a year

- It starts when you save your Razorpay keys in the admin panel, under Payments. The secret is
  encrypted with `APP_SECRET`, so add the keys again after changing that. The host's settings
  `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` work too, if the panel has none. Without keys
  everything is free. Keys that start with `rzp_test_` never move real money.
- Artists choose a month or a year, and pay once or automatically. The server asks
  Razorpay itself whether the money arrived (`server/plan.ts`).
- After choosing a plan, artists see our own window with a QR code of a Razorpay link and the
  button "Pay with Razorpay". The payment is on Razorpay's page, and ours sees by itself when
  the money arrived.
- Automatic payment uses Razorpay Subscriptions (UPI AutoPay or a card). Turn on
  Subscriptions in the Razorpay dashboard first, otherwise artists are asked to pay once.
  The live site asks Razorpay every hour what was paid (`server/autopay.ts`). Blocking an
  artist, or removing the keys, stops their automatic payments.
- Artists get a reminder 3 days before, 1 day before and when it ended, on devices with
  alerts on, and the first two on WhatsApp if `TEMPLATE_PLAN_REMINDER` is set
  (`server/billing.ts`). Submit this text in Interakt, like the others below "Connect
  WhatsApp":
  `Hi {{1}}, a reminder: your Ink Convention plan ends on {{2}}. You can continue for {{3}} a month under Billing: {{4}} . If you already paid, you can ignore this.`
- Every payment has a PDF receipt (`server/receipt.ts`). It is not a GST tax invoice.
- When a plan ends, the artist's page stays online. They can read everything, chat,
  answer deposits and delete, but not make quotes, designs or bookings until they pay.
- The prices and the number of days are at the top of `server/plan.ts`. The legal pages
  (`web/src/cover/Legal.tsx`) and the sign-up page mention them too.

## Find an artist

`/artists` lets clients search by city, style and name. It shows artists with at least one
photo of their work who are not blocked. Artists can leave it under **Settings**.

## For search engines and AI agents

The server draws the public pages, so they can be read without JavaScript. `web/src/draw.tsx`
does it with the same code as the browser.

| Address | What it is |
| --- | --- |
| `/robots.txt`, `/sitemap.xml` | All public pages, and every artist in the search. `ai-train=no` asks AI companies not to train on the artists' work |
| `/llms.txt` | What the site is, for AI agents |
| `/about.md`, `/book/{artist}.md` | Any public page as Markdown. The header `Accept: text/markdown` does the same |
| `/mcp` | An MCP server without a login: search artists and read their pages. It can't change anything |
| `/.well-known/mcp/server-card.json` | The card of that server |

- Address, phone and email are in `server/company.ts`. Add your Instagram and other pages to `PROFILES` there.
- A new page of the website goes into `SITE_PAGES` (public) or `APP_PAGES` (behind a login).
  Other addresses answer 404. A test checks this.

## Admin

In the admin panel the owner changes the prices, free days, website texts and photos, contact
details, the message at the top, sign-up, themes, and the keys of Interakt, Claude and MSG91.
It's kept in the table `owner_settings` (`server/settings.ts`), keys encrypted with
`APP_SECRET`. Whatever is empty there comes from the host's settings. A new `ADMIN_EMAIL` or
`ADMIN_PASSWORD` at the host always beats the login saved in the panel.

`/admin` shows artists, trials, payments, reviews and which settings are missing. It
opens with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from the host's settings (at least 12
characters, change them there), and stays open for 12 hours. Artists whose number is in
`ADMIN_PHONES` can open it with their own login. You can block an account (it is
logged out and its page goes offline, nothing is deleted), give free days, and hide a
review. It never shows an artist's clients.

## The account menu and the dark theme

The round button at the top right has the plan, account information, security, alerts, the
theme and log out. An artist changes the password with the old one, which logs out all other
devices. The theme (light, dark, or like the device) is kept on the device and only colours
the dashboard and the admin panel, never a client's pages. All colours are named at the top of
`web/src/style.css`: use those names in new styles, so that both themes work.

## Alerts

Artists turn them on under **Settings**, on each device. No account is needed: the
browser's own service delivers them (`web/public/sw.js`, `server/alerts.ts`). On an
iPhone the site first has to be added to the Home Screen. The keys come from
`APP_SECRET`, so changing it turns all alerts off. The phone apps don't show alerts
yet: that needs an Expo account and a Firebase project.

## Consent, aftercare and reviews

- After a booking, the Design Room shows the consent form. The client answers the health
  questions and signs with a finger. The artist opens it from the enquiry or under
  **Clients**, and can print it. A signed form can't be changed, and stays until the
  client is deleted.
- The standard texts are in `server/consent.ts`. Let a lawyer check them.
- After **Tattoo done** the room shows the aftercare, and the client can write one review.

## Photo storage

- With `PHOTO_FOLDER`, photos are kept on the host's disk instead of in the database.
  It has to be outside the app's folder, because an update can empty that one.
- Photos are first saved in the database. A few minutes later they move to the folder,
  but only after the folder has survived one update of the site. `/admin`, **Setup**, shows this.
- **Back up this folder.** The database backup does not have these photos.
- The code is in `server/files.ts`.

## The phone apps

`mobile/` holds two Android and iPhone apps, made with Expo and React Native.
Both use this backend. **Only the artist app is published.** Customers come through the
artist's link and use the website, which does more than the customer app. Its code is
kept for later.

| App | For | In a browser | On a phone |
| --- | --- | --- | --- |
| Ink Convention Pro | Tattoo artists | `npm run artist:web` | `npm run artist` |
| Ink Convention | Customers | `npm run customer:web` | `npm run customer` |

1. Start the backend: `npm run dev`.
2. In a second terminal: `cd mobile`, then `npm install`.
3. Run one of the commands above. For a phone, scan the QR code with Expo Go on
   Android. The phone and the computer need the same Wi-Fi. Expo Go on an iPhone
   needs a paid Apple Developer account.

Artists log in with the same mobile number and password as on the website.

| Where | What |
| --- | --- |
| `mobile/app.config.ts` | The name and settings of each app |
| `mobile/src/app/(artist)` | The tabs for artists: Today, Enquiries, Inbox, Calendar, My page |
| `mobile/src/app/(customer)` | The tabs for customers: Artists, Try a tattoo |
| `mobile/src/app/enquiry`, `chat`, `design` | One client: details, chat, a new design |
| `mobile/src/artist` | Forms and pictures for the artist's screens |
| `mobile/src/Movable.tsx` | The tattoo that fingers move, resize and turn |
| `mobile/src/session.tsx` | Keeps the login token encrypted on the phone |

`npm run artist:live` and `npm run customer:live` use the live site instead of your
computer. Be careful: everything there is real.

**Android file.** GitHub builds the artist app after a change in `mobile/`, or by hand
under **Actions, Android app, Run workflow**. Open the finished run and download it
at the bottom. It uses the live site. It is for testing: Google Play needs a file
signed with your own key.

The app logs in with a token instead of a cookie. The artist list shows every studio
with a photo on its page. Before going live, let artists choose whether they
want to be in it.

## Going live

1. Create a separate Supabase project for real clients, in Mumbai, on a paid plan
   with daily backups.
2. Run `npm run db:setup` once with that project's address in `.env`. Empty
   `DATABASE_URL` first, so it gets its own login.
3. On the host, make a Node.js app from this repository. One app serves the website
   and the API on one domain:

   | Setting | Value |
   | --- | --- |
   | Framework | Express, or "Other" |
   | Root folder | `./` |
   | Node version | 22.12 or newer |
   | Build command | `npm install && npm run build` |
   | Start command | `npm start` |
   | Startup file | `server.js` |

4. Set `DATABASE_URL`, `APP_SECRET`, `MSG91_AUTH_KEY`, `MSG91_WIDGET_ID` and
   `MSG91_WIDGET_TOKEN` there, and the Interakt settings.
   Then `RAZORPAY_…`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `PHOTO_FOLDER` (see `.env.example`). Do **not** set
   `DATABASE_ADMIN_URL`. Without `MAIL_USER` and `MAIL_PASSWORD` or the MSG91 settings nobody can
   sign up or reset a password. The host sets `PORT` itself.
5. The host must keep the app running all day, or messages go out late.
6. `https://your-domain/api/health` should show `{"ok":true}`.
