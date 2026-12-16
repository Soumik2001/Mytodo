# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

The official NestJS agent skills are installed with `npx @nestjs/skills add --agent all`, which also updates them: the mistakes agents make in Nest apps, with recipes checked on the released packages. An agent loads a skill when a task matches it.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

A route handler can return a web `Response`, a `ReadableStream` or an async generator, and Nest streams it as it's produced (https://docs.nestjs.com/http/streaming-responses.md).

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.

In this project, `src/main.ts` creates the app and listens on `PORT` (4000 by default), `src/app.module.ts` is the root module that registers the controllers. Unit tests sit beside the code as `*.spec.ts` and the e2e test is in `test/`; Vitest runs them (`npm test`, `npm run test:e2e`).

When a task says how to test, follow it. When it says nothing, cover the behaviour you change with focused tests rather than adding broad e2e suites.

## This project

- Data lives in WampServer MySQL (database `mytodo`), reached through `src/db.ts` with the `mysql2` driver and plain SQL. There is no ORM. The schema is `db/schema.sql`; `npm run db:setup` creates the tables and loads starting data (`-- --reset` drops them first). It is also the migration script: every later change to the structure is an idempotent step in `db/setup.mjs`, safe to re-run on a database with data.
- Every table must say `ENGINE=InnoDB`. WampServer's MySQL defaults to MyISAM, which silently ignores foreign keys; `db/setup.mjs` converts such a database and adds the keys listed in its `FOREIGN_KEYS`. Add any new foreign key to that list too.
- Sign-in is a session cookie checked by the global `AuthGuard` in `src/auth/auth.guard.ts`. Every route needs a signed-in user unless it is marked `@Public()`.
- `@nestjs/observe` was removed from the scaffold: this is an internal app and nothing should be sent to an outside service.
- Live updates go through `src/realtime.gateway.ts` (Socket.IO on the same port). A socket is authenticated once, when it connects; the global `AuthGuard` skips non-HTTP contexts for that reason. Controllers call `toTeam()` / `toUser()` after a write, and `TeamService` does so for activity and notifications.
- Uploads: `POST /files` (multer, random name on disk in `UPLOAD_DIR`, size capped by `MAX_UPLOAD_MB`) returns a file id, which is then attached to a message, a task or a profile photo. `GET /files/:id` serves it to team members only, inline for images, video, audio and PDF and as a download for everything else. The browser calls both directly (CORS in `src/main.ts`), not through the web app's proxy, which fails on large bodies.
- Notifications: `TeamService.notify(userId, kind, text, href)` first checks the user's saved choices (`src/notify-prefs.ts`, column `users.notify_prefs`), then stores the row and delivers it over the socket if the user is connected, or as a Web Push (`src/push.service.ts`, VAPID keys in `.env`) if not. Chat messages follow the same rule in `FeedController.send`.
- Account security is in `src/auth/security.controller.ts`: changing email or password and turning two-factor off all require the current password. Two-factor is TOTP (`src/auth/totp.ts`, no library, tested against RFC 6238); sign-in answers `{ twoFactor: true }` without a cookie until a valid code or one-time recovery code is sent. Forgotten passwords use one-time links (`password_resets`): a manager creates one from `POST /members/:id/reset-link`, or `npm run reset-link -- email` on the host. There is no email sending.
- Teams: a user can be in several teams, with a role in each. The team a browser is looking at is saved on its session (`sessions.team_id`, `POST /team/switch`); `findSessionUser` resolves it, so `user.teamId` and `user.role` are always for that team. Removing someone sets `team_members.removed_at` (the row stays so old tasks and messages keep a name); every membership query must filter `removed_at IS NULL`, or use `TeamService.activeMember`.
- Stages: each team defines its own board columns (`team_stages`, `src/stages.ts`, `GET`/`PUT /team/stages`). Code never tests a stage by name, only by its `kind` (todo, active, review, done, hold). `memberMayMove` holds what a member may do with their own task.
- Tasks (`src/tasks.controller.ts`): `find()` is the one access check, so a member gets 404 for a task that is not theirs. Managers and admins can edit and delete; the assigned member can move it, comment and attach files, and remove only the files they added.
- Roles (`team_members.role`): admin, manager, member. `canManage(user)` in `src/auth/auth.guard.ts` is true for admin and manager. A member is limited to their own tasks everywhere: `GET /tasks`, moving a task, the activity feed, and files attached to tasks (`FilesService.find`). Only an admin can grant or remove the admin role, and nobody can change their own role.
- Chat replies and mentions: `messages.reply_to_id` quotes an earlier message in the same conversation (checked in `FeedController.send`). In the team chat, `@Full Name` mentions a member; `src/mentions.ts` works out who from the text, the ids are stored in `messages.mentions`, and a mentioned person is notified even with team chat notifications off.
- Editing and deleting chat messages (`PATCH`/`DELETE /messages/:id`): only the sender can. Deleting empties the row and sets `deleted_at` rather than removing it, and removes the attached file from disk.
- Clients (`src/clients.controller.ts`, table `clients`): each team keeps a list that managers add to and delete from. `tasks.client` stores the name as text, so deleting a client does not change existing tasks.
- Deleting a team (`DELETE /team`, managers and admins): the body repeats the team's name, the caller must be in another team, and rows are deleted in dependency order with the team's files removed from disk.
- Archive: a stage of kind `archived` starts a countdown (`tasks.archived_at`, set when a task enters it and cleared when it leaves). `src/archive.service.ts` deletes such tasks, with comments, history and files, `ARCHIVE_DAYS` (15) later; it runs at start-up and hourly.
- Attachments page: `GET /files` lists the files attached to tasks the user can see. Documents are fetched by the browser and rendered there (docx-preview, read-excel-file), so the API still serves them as downloads.
- The API listens on port 4000 (`PORT` in `.env`). The web app in `apps/web` proxies `/api/*` to it.
