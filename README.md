# Mytodo

Team task management for small teams: tasks on a board whose stages each team defines, a review
workflow, comments and attachments on tasks, several teams with roles (admin, manager, member),
live chat with file sharing, notifications and push.

- `apps/web`: the web app (Next.js, Tailwind, shadcn/ui)
- `apps/api`: the API (NestJS, MySQL, Socket.IO)

## Running it locally

You need Node.js 22 or newer and a MySQL 8 server (WampServer works).

1. Create an empty MySQL database called `mytodo`.
2. In `apps/api`, copy `.env.example` to `.env`, fill in the database settings and choose a
   `SEED_PASSWORD`. For push notifications, also generate VAPID keys as the file explains.
3. Install and set up:

   ```
   npm install --prefix apps/api
   npm install --prefix apps/web
   npm run db:setup --prefix apps/api
   ```

4. Start both, each in its own terminal:

   ```
   npm run start:dev --prefix apps/api
   npm run dev --prefix apps/web
   ```

5. Open http://localhost:3000 and sign in as `sara@northfield.example` with your `SEED_PASSWORD`.

## Useful commands

- `npm run db:setup --prefix apps/api` also upgrades an existing database after you pull new code, without touching its data.
- `npm run db:setup --prefix apps/api -- --reset` wipes the database back to the sample data.
- `npm run reset-link --prefix apps/api -- someone@example.com` prints a one-time link to set a new password.
- `npm test --prefix apps/api` runs the API tests.
