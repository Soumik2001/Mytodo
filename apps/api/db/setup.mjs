// Creates the tables and, if the database is empty, loads the starting team and tasks.
//   npm run db:setup            create tables, seed only when there are no users
//   npm run db:setup -- --reset drop every Mytodo table first, then create and seed
import { randomBytes, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2/promise';

process.loadEnvFile(join(import.meta.dirname, '..', '.env'));
const env = process.env;
if (!env.SEED_PASSWORD) throw new Error('Set SEED_PASSWORD in apps/api/.env first.');

const db = await mysql.createConnection({
  host: env.DB_HOST,
  port: Number(env.DB_PORT),
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  multipleStatements: true,
});

const tables = [
  'task_comments', 'clients', 'team_stages', 'chat_reads', 'password_resets', 'push_subscriptions', 'task_files', 'files', 'notifications', 'messages', 'activity', 'task_status_history',
  'tasks', 'team_members', 'teams', 'sessions', 'users',
];
if (process.argv.includes('--reset')) {
  // users and files reference each other, so the checks are off while dropping.
  await db.query(`SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS ${tables.join(', ')}; SET FOREIGN_KEY_CHECKS = 1`);
  console.log('Dropped existing tables. Files already in the uploads folder are not deleted.');
}

const [[hadClients]] = await db.query("SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'clients'");
await db.query(readFileSync(join(import.meta.dirname, 'schema.sql'), 'utf8'));
// The client list was added later. The first time, it starts with the client names already on tasks.
if (!hadClients.n) {
  const [seeded] = await db.query("INSERT IGNORE INTO clients (team_id, name) SELECT DISTINCT team_id, client FROM tasks WHERE client <> ''");
  if (seeded.affectedRows) console.log(`Started the client list with ${seeded.affectedRows} names taken from existing tasks.`);
}
// Columns added after the first version. Safe to run on a database that already has data.
async function addColumnIfMissing(table, column, definition) {
  const [found] = await db.query(
    'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
    [table, column],
  );
  if (found.length === 0) {
    await db.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    console.log(`Added ${table}.${column}.`);
    return true;
  }
  return false;
}
await addColumnIfMissing('messages', 'file_id', 'INT UNSIGNED NULL, ADD FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE SET NULL');
await addColumnIfMissing('users', 'notify_prefs', 'JSON NULL');
// A chat message can quote an earlier one, and can mention people (a JSON list of user ids).
await addColumnIfMissing('messages', 'reply_to_id', 'INT UNSIGNED NULL');
await addColumnIfMissing('messages', 'mentions', 'JSON NULL');
// Set when the sender edits or deletes a message. A deleted message keeps its row, emptied.
await addColumnIfMissing('messages', 'edited_at', 'DATETIME NULL');
await addColumnIfMissing('messages', 'deleted_at', 'DATETIME NULL');
// Which task an activity line is about, so a member's feed can be limited to their own tasks.
await addColumnIfMissing('activity', 'task_id', 'INT UNSIGNED NULL');
// The admin role was added later. On an existing database, the person who created each team becomes its admin.
const [[roleColumn]] = await db.query(
  "SELECT COLUMN_TYPE AS type FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'team_members' AND column_name = 'role'",
);
if (!roleColumn.type.includes('admin')) {
  await db.query("ALTER TABLE team_members MODIFY role ENUM('admin', 'manager', 'member') NOT NULL DEFAULT 'member'");
  await db.query("UPDATE team_members tm JOIN teams t ON t.id = tm.team_id AND t.created_by = tm.user_id SET tm.role = 'admin'");
  console.log('Added the admin role; each team creator is now its admin.');
}
// Messages up to this id count as read for the user. It is set to the newest message when the
// column is first added, so unread counts start from zero instead of counting all old messages.
if (await addColumnIfMissing('users', 'chat_read_floor', 'INT UNSIGNED NOT NULL DEFAULT 0')) {
  await db.query('UPDATE users SET chat_read_floor = (SELECT COALESCE(MAX(id), 0) FROM messages)');
}
// Two-factor sign-in: the authenticator secret, a secret waiting to be confirmed, the last
// 30-second step a code was accepted for (so a code cannot be used twice), and hashed recovery codes.
await addColumnIfMissing('users', 'totp_secret', 'VARCHAR(64) NULL');
await addColumnIfMissing('users', 'totp_pending', 'VARCHAR(64) NULL');
await addColumnIfMissing('users', 'totp_last_step', 'BIGINT NULL');
await addColumnIfMissing('users', 'recovery_codes', 'JSON NULL');
await addColumnIfMissing('tasks', 'description', 'TEXT NULL');
// Set for someone still on the default password a manager's invite gave them: they must choose their own first.
await addColumnIfMissing('users', 'must_change_password', 'TINYINT(1) NOT NULL DEFAULT 0');
await addColumnIfMissing('sessions', 'team_id', 'INT UNSIGNED NULL');
await addColumnIfMissing('team_members', 'removed_at', 'DATETIME NULL');

// The stages every new team starts with. Keep in step with DEFAULT_STAGES in src/stages.ts.
// [name, colour, kind, the status this stage replaces in a database from before custom stages]
const DEFAULT_STAGES = [
  ['Work Assigned', 'slate', 'todo', 'assigned'],
  ['In Progress', 'sky', 'active', 'progress'],
  ['In Review', 'violet', 'review', 'review'],
  ['Submitted to Client', 'teal', 'hold', 'submitted'],
  ['Revision', 'orange', 'active', 'revision'],
  ['On Hold', 'zinc', 'hold', 'hold'],
  ['Completed', 'emerald', 'done', 'completed'],
  ['Archived', 'rose', 'archived', 'archived'],
];
/** Gives a team the default stages and returns their ids by old status name. */
async function createDefaultStages(teamId) {
  const byStatus = {};
  for (const [i, [name, color, kind, status]] of DEFAULT_STAGES.entries()) {
    const [r] = await db.query('INSERT INTO team_stages (team_id, name, color, kind, position) VALUES (?, ?, ?, ?, ?)', [
      teamId, name, color, kind, i,
    ]);
    byStatus[status] = r.insertId;
  }
  return byStatus;
}

// Stages used to be a fixed list stored in tasks.status. On such a database, each team gets the
// default stages and every task moves to the stage that matches its old status.
const [oldStatus] = await db.query(
  "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'tasks' AND column_name = 'status'",
);
if (oldStatus.length > 0) {
  await addColumnIfMissing('tasks', 'stage_id', 'INT UNSIGNED NULL');
  const [teams] = await db.query('SELECT id FROM teams');
  for (const { id } of teams) {
    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM team_stages WHERE team_id = ?', [id]);
    const byStatus = n > 0 ? null : await createDefaultStages(id);
    if (byStatus) {
      for (const [status, stageId] of Object.entries(byStatus)) {
        await db.query('UPDATE tasks SET stage_id = ? WHERE team_id = ? AND status = ?', [stageId, id, status]);
      }
    }
  }
  const [[{ left }]] = await db.query('SELECT COUNT(*) AS `left` FROM tasks WHERE stage_id IS NULL');
  if (left > 0) throw new Error(`${left} tasks could not be given a stage; nothing was removed. Check them and run again.`);
  await db.query('ALTER TABLE tasks DROP INDEX idx_tasks_board, DROP COLUMN status, MODIFY stage_id INT UNSIGNED NOT NULL, ADD FOREIGN KEY (stage_id) REFERENCES team_stages(id), ADD INDEX idx_tasks_board (team_id, stage_id)');
  console.log('Moved every task from the fixed status list to its team\'s own stages.');
}

// Every team's client list has the default client, "Internal" (DEFAULT_CLIENT in src/stages.ts),
// which cannot be removed. Any team without it gets it here.
{
  const [added] = await db.query("INSERT IGNORE INTO clients (team_id, name) SELECT id, 'Internal' FROM teams");
  if (added.affectedRows) console.log(`Added the default client "Internal" to ${added.affectedRows} teams.`);
}

// The archive was added later, together with a new order for the last stages. A team that has no
// archive stage yet gets one at the end, and if its board is still exactly the old default one,
// its stages are put in the new default order. A board the team has changed is left as it is.
await db.query("ALTER TABLE team_stages MODIFY kind ENUM('todo', 'active', 'review', 'done', 'hold', 'archived') NOT NULL");
await addColumnIfMissing('tasks', 'archived_at', 'DATETIME NULL');
// A task can be due at a time of day, and can carry web links (a JSON list of addresses).
await addColumnIfMissing('tasks', 'due_time', 'TIME NULL');
await addColumnIfMissing('tasks', 'links', 'JSON NULL');
{
  const OLD_ORDER = ['Work Assigned', 'In Progress', 'In Review', 'Revision', 'Completed', 'Submitted to Client', 'On Hold'];
  const [teams] = await db.query(
    `SELECT t.id, t.name FROM teams t
      WHERE EXISTS (SELECT 1 FROM team_stages s WHERE s.team_id = t.id)
        AND NOT EXISTS (SELECT 1 FROM team_stages s WHERE s.team_id = t.id AND s.kind = 'archived')`,
  );
  for (const team of teams) {
    const [stages] = await db.query('SELECT id, name FROM team_stages WHERE team_id = ? ORDER BY position, id', [team.id]);
    if (stages.map((s) => s.name).join('|') === OLD_ORDER.join('|')) {
      const wanted = DEFAULT_STAGES.filter(([, , kind]) => kind !== 'archived');
      for (const [position, [name, , kind]] of wanted.entries()) {
        await db.query('UPDATE team_stages SET position = ?, kind = ? WHERE team_id = ? AND name = ?', [position, kind, team.id, name]);
      }
      console.log(`${team.name}: board stages put in the new order.`);
    }
    await db.query("INSERT INTO team_stages (team_id, name, color, kind, position) VALUES (?, 'Archived', 'rose', 'archived', ?)", [team.id, stages.length]);
    console.log(`${team.name}: added the Archived stage.`);
  }
}

// Read positions in chat used to be keyed by "team" or a user id. With several teams they are
// keyed by team as well: "t<team id>:team" or "t<team id>:<user id>".
await db.query(
  `UPDATE chat_reads r
      JOIN (SELECT user_id, MIN(team_id) AS team_id FROM team_members GROUP BY user_id) m ON m.user_id = r.user_id
      SET r.chat_key = CONCAT('t', m.team_id, ':', r.chat_key)
    WHERE r.chat_key NOT LIKE 't%:%'`,
);
await db.query('ALTER TABLE chat_reads MODIFY chat_key VARCHAR(40) NOT NULL');

await addColumnIfMissing('users', 'avatar_file_id', 'INT UNSIGNED NULL, ADD FOREIGN KEY (avatar_file_id) REFERENCES files(id) ON DELETE SET NULL');

// Every foreign key the app relies on: [table, column, referenced table, what happens on delete].
// They are (re)checked here because a database first created on a MyISAM default has none of them.
const FOREIGN_KEYS = [
  ['sessions', 'user_id', 'users', 'CASCADE'],
  ['clients', 'team_id', 'teams', 'CASCADE'],
  ['messages', 'reply_to_id', 'messages', 'SET NULL'],
  ['teams', 'created_by', 'users', 'RESTRICT'],
  ['team_members', 'team_id', 'teams', 'CASCADE'],
  ['team_members', 'user_id', 'users', 'CASCADE'],
  ['team_stages', 'team_id', 'teams', 'CASCADE'],
  ['tasks', 'team_id', 'teams', 'CASCADE'],
  ['tasks', 'assignee_id', 'users', 'RESTRICT'],
  ['tasks', 'created_by', 'users', 'RESTRICT'],
  ['tasks', 'stage_id', 'team_stages', 'RESTRICT'],
  ['task_status_history', 'task_id', 'tasks', 'CASCADE'],
  ['task_status_history', 'changed_by', 'users', 'RESTRICT'],
  ['task_comments', 'task_id', 'tasks', 'CASCADE'],
  ['task_comments', 'user_id', 'users', 'RESTRICT'],
  ['activity', 'team_id', 'teams', 'CASCADE'],
  ['activity', 'user_id', 'users', 'RESTRICT'],
  ['files', 'team_id', 'teams', 'CASCADE'],
  ['files', 'uploader_id', 'users', 'RESTRICT'],
  ['task_files', 'task_id', 'tasks', 'CASCADE'],
  ['task_files', 'file_id', 'files', 'CASCADE'],
  ['messages', 'team_id', 'teams', 'CASCADE'],
  ['messages', 'sender_id', 'users', 'RESTRICT'],
  ['messages', 'recipient_id', 'users', 'RESTRICT'],
  ['messages', 'file_id', 'files', 'SET NULL'],
  ['notifications', 'user_id', 'users', 'CASCADE'],
  ['push_subscriptions', 'user_id', 'users', 'CASCADE'],
  ['password_resets', 'user_id', 'users', 'CASCADE'],
  ['chat_reads', 'user_id', 'users', 'CASCADE'],
  ['users', 'avatar_file_id', 'files', 'SET NULL'],
];
const [notInnodb] = await db.query(
  "SELECT TABLE_NAME AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND ENGINE <> 'InnoDB'",
);
for (const { name } of notInnodb) await db.query(`ALTER TABLE ${name} ENGINE = InnoDB`);
if (notInnodb.length) console.log(`Converted ${notInnodb.length} tables to InnoDB so foreign keys are enforced.`);

const [existingKeys] = await db.query(
  'SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.key_column_usage WHERE table_schema = DATABASE() AND referenced_table_name IS NOT NULL',
);
const missing = FOREIGN_KEYS.filter(([t, c]) => !existingKeys.some((k) => k.t === t && k.c === c));
if (missing.length) {
  // Rows left pointing at something that no longer exists would stop a key being added. Do what
  // the key would have done at the time: delete the row (CASCADE) or clear the column (SET NULL).
  // Three passes, because removing one orphan can orphan the rows that hung off it.
  for (let pass = 0; pass < 3; pass++) {
    for (const [table, column, parent, onDelete] of missing) {
      const orphan = `FROM ${table} c LEFT JOIN ${parent} p ON p.id = c.${column} WHERE c.${column} IS NOT NULL AND p.id IS NULL`;
      if (onDelete === 'CASCADE') {
        const [r] = await db.query(`DELETE c ${orphan}`);
        if (r.affectedRows) console.log(`Removed ${r.affectedRows} leftover rows from ${table} (their ${parent} row was gone).`);
      } else if (onDelete === 'SET NULL') {
        await db.query(`UPDATE ${table} c LEFT JOIN ${parent} p ON p.id = c.${column} SET c.${column} = NULL WHERE c.${column} IS NOT NULL AND p.id IS NULL`);
      } else {
        const [[{ n }]] = await db.query(`SELECT COUNT(*) AS n ${orphan}`);
        if (n > 0) throw new Error(`${n} rows in ${table} have a ${column} that matches no ${parent} row. Fix them, then run this again.`);
      }
    }
  }
  for (const [table, column, parent, onDelete] of missing) {
    await db.query(`ALTER TABLE ${table} ADD FOREIGN KEY (${column}) REFERENCES ${parent}(id) ON DELETE ${onDelete}`);
  }
  console.log(`Added ${missing.length} foreign keys.`);
}
console.log('Tables are in place.');

const [[{ users }]] = await db.query('SELECT COUNT(*) AS users FROM users');
if (users > 0) {
  console.log('Users already exist, so no starting data was loaded.');
  await db.end();
  process.exit(0);
}

// Same format as src/auth/password.ts: "salt:hash", both hex.
function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 64).toString('hex')}`;
}

// [name, job title, minutes since last seen]
const people = [
  ['Sara Lindqvist', 'Manager', 0],
  ['Priya Nair', 'Designer', 1],
  ['Daniel Okafor', 'Developer', 1],
  ['Mei Tanaka', 'Designer', 1],
  ['Lucas Ferreira', 'Copywriter', 40],
  ['Aisha Rahman', 'Photo editor', 1],
  ['Tomás Herrera', 'Developer', 180],
  ['Hannah Schmidt', 'Account manager', 1],
  ['Kwame Mensah', 'Video editor', 1500],
];
const hash = hashPassword(env.SEED_PASSWORD);
const ids = [];
for (const [name, title, minutes] of people) {
  const first = name.split(' ')[0].toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  const [r] = await db.query(
    `INSERT INTO users (name, email, password_hash, job_title, last_seen_at)
     VALUES (?, ?, ?, ?, NOW() - INTERVAL ? MINUTE)`,
    [name, `${first}@northfield.example`, hash, title, minutes],
  );
  ids.push(r.insertId);
}
const [sara, ...members] = ids;

const [team] = await db.query('INSERT INTO teams (name, created_by) VALUES (?, ?)', ['Design studio', sara]);
const teamId = team.insertId;
await db.query('INSERT INTO team_members (team_id, user_id, role) VALUES ?', [
  ids.map((id) => [teamId, id, id === sara ? 'admin' : 'member']),
]);

const stageOf = await createDefaultStages(teamId);

// [title, client, status, priority, member index, due in days, hours in review]
const tasks = [
  ['Brand guidelines PDF, final export', 'Lumen Optics', 'progress', 'urgent', 0, -5],
  ['Social media templates, set of 6', 'Corner Bakery', 'progress', 'high', 0, 4],
  ['Menu board redesign', 'Corner Bakery', 'assigned', 'high', 0, 8],
  ['Trade show banner artwork', 'Northgate Gym', 'revision', 'urgent', 0, 6],
  ['Business card reprint files', 'Harbour Dental', 'assigned', 'medium', 0, 10],
  ['Packaging label variants', 'Oakline Furniture', 'progress', 'high', 0, 12],
  ['Icon refresh for web app', 'Internal', 'hold', 'low', 0, 20],
  ['Checkout page bug on Safari', 'Oakline Furniture', 'progress', 'urgent', 1, 0],
  ['Invoice template fix', 'Internal', 'review', 'medium', 1, 3, 24],
  ['Booking form validation', 'Harbour Dental', 'progress', 'high', 1, 5],
  ['Site speed audit fixes', 'Northgate Gym', 'assigned', 'high', 1, 9],
  ['Cookie banner update', 'Lumen Optics', 'revision', 'medium', 1, 7],
  ['Staging server cleanup', 'Internal', 'hold', 'low', 1, 15],
  ['Homepage banner revisions for client', 'Harbour Dental', 'review', 'high', 2, 2, 48],
  ['Icon set for mobile menu', 'Northgate Gym', 'progress', 'high', 2, -3],
  ['Landing page mockups, round 2', 'Lumen Optics', 'progress', 'high', 2, 6],
  ['Email header illustrations', 'Corner Bakery', 'assigned', 'medium', 2, 9],
  ['Class timetable poster', 'Northgate Gym', 'revision', 'medium', 2, 8],
  ['Stock photo shortlist', 'Oakline Furniture', 'assigned', 'low', 2, 14],
  ['Newsletter layout for December', 'Corner Bakery', 'review', 'low', 3, 4, 2],
  ['Blog post: winter opening hours', 'Harbour Dental', 'progress', 'medium', 3, 1],
  ['Product descriptions, sofa range', 'Oakline Furniture', 'progress', 'urgent', 3, 3],
  ['About page rewrite', 'Lumen Optics', 'assigned', 'high', 3, 10],
  ['Membership FAQ copy', 'Northgate Gym', 'revision', 'medium', 3, 7],
  ['Product photo retouching, batch 3', 'Oakline Furniture', 'review', 'high', 4, 2, 6],
  ['Team photos colour correction', 'Harbour Dental', 'progress', 'medium', 4, 1],
  ['Lookbook image selection', 'Oakline Furniture', 'progress', 'high', 4, 6],
  ['Storefront photos, cropping', 'Corner Bakery', 'assigned', 'medium', 4, 11],
  ['Archive old shoots', 'Internal', 'hold', 'low', 4, 25],
  ['Contact form spam filter', 'Harbour Dental', 'progress', 'urgent', 5, -1],
  ['Newsletter signup integration', 'Corner Bakery', 'progress', 'medium', 5, 5],
  ['Image lazy loading', 'Oakline Furniture', 'assigned', 'medium', 5, 9],
  ['Analytics dashboard embed', 'Northgate Gym', 'revision', 'low', 5, 12],
  ['Monthly report for client', 'Northgate Gym', 'progress', 'high', 6, 2],
  ['Quarterly review deck', 'Lumen Optics', 'progress', 'medium', 6, 8],
  ['Contract renewal notes', 'Harbour Dental', 'assigned', 'medium', 6, 13],
  ['Client feedback survey', 'Internal', 'hold', 'low', 6, 18],
  ['Promo video subtitles', 'Northgate Gym', 'progress', 'high', 7, 4],
  ['Recipe reel edit', 'Corner Bakery', 'revision', 'medium', 7, 9],
  ['Showroom walkthrough footage', 'Oakline Furniture', 'assigned', 'low', 7, 16],
  ['Logo refresh, round 1', 'Lumen Optics', 'completed', 'high', 0, -2],
  ['Homepage hero video', 'Northgate Gym', 'completed', 'medium', 7, -4],
  ['Price list PDF', 'Corner Bakery', 'completed', 'low', 3, -1],
  ['SSL certificate renewal', 'Internal', 'completed', 'urgent', 1, -6],
  ['Waiting room poster', 'Harbour Dental', 'completed', 'medium', 2, -3],
  ['Logo refresh, round 2', 'Lumen Optics', 'submitted', 'high', 0, -1],
  ['Autumn catalogue photos', 'Oakline Furniture', 'submitted', 'high', 4, -7],
  ['Gym app onboarding copy', 'Northgate Gym', 'submitted', 'medium', 3, -2],
  ['Website footer redesign', 'Corner Bakery', 'submitted', 'low', 1, -5],
];
for (const [title, client, status, priority, m, due, hours] of tasks) {
  await db.query(
    `INSERT INTO tasks (team_id, title, client, stage_id, priority, assignee_id, created_by, due_date, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, CURDATE() + INTERVAL ? DAY, ${hours === undefined ? 'NULL' : 'NOW() - INTERVAL ? HOUR'})`,
    [teamId, title, client, stageOf[status], priority, members[m], sara, due, ...(hours === undefined ? [] : [hours])],
  );
}

// [member index, text, minutes ago]
const feed = [
  [1, 'commented on “Checkout page bug on Safari”', 25],
  [3, 'moved “Newsletter layout for December” to In Review', 120],
  [6, 'moved “Logo refresh, round 2” to Submitted to Client', 180],
  [4, 'moved “Product photo retouching, batch 3” to In Review', 360],
  [7, 'started “Promo video subtitles”', 1500],
];
for (const [m, text, minutes] of feed) {
  await db.query(
    'INSERT INTO activity (team_id, user_id, text, created_at) VALUES (?, ?, ?, NOW() - INTERVAL ? MINUTE)',
    [teamId, members[m], text, minutes],
  );
}

// [sender (member index or 'sara'), recipient (same, or null for the team chat), text, file, minutes ago]
const chat = [
  [6, null, "Harbour Dental confirmed the banner copy, so Mei's revisions can go for review.", null, 190],
  [2, null, 'Submitted. The mobile crop is the one to check.', null, 182],
  ['sara', null, "Thanks both. I'll review it before lunch.", null, 178],
  [0, null, 'Brand guidelines PDF is late on my side, the client changed the palette again.', null, 140],
  [1, 'sara', 'Reproduced on Safari 17, fix is in progress.', null, 26],
  [1, 'sara', 'Screenshot of the broken checkout step attached.', 'checkout-safari.png', 25],
  [3, 'sara', 'Newsletter layout is in review whenever you have a minute.', null, 120],
];
const who = (x) => (x === 'sara' ? sara : x === null ? null : members[x]);
for (const [from, to, body, file, minutes] of chat) {
  await db.query(
    `INSERT INTO messages (team_id, sender_id, recipient_id, body, file_name, created_at)
     VALUES (?, ?, ?, ?, ?, NOW() - INTERVAL ? MINUTE)`,
    [teamId, who(from), who(to), body, file, minutes],
  );
}

// [text, href, minutes ago, already read]
const notices = [
  ['Daniel Okafor sent you a message', '/chat', 25, false],
  ['Lucas Ferreira submitted “Newsletter layout for December” for review', '/', 120, false],
  ['“Contact form spam filter” is 1 day overdue', '/tasks', 200, false],
  ['Hannah Schmidt submitted “Logo refresh, round 2” to the client', '/tasks', 180, true],
];
for (const [text, href, minutes, read] of notices) {
  await db.query(
    `INSERT INTO notifications (user_id, text, href, created_at, read_at)
     VALUES (?, ?, ?, NOW() - INTERVAL ? MINUTE, ${read ? 'NOW()' : 'NULL'})`,
    [sara, text, href, minutes],
  );
}

console.log(`Loaded ${people.length} users, 1 team, ${tasks.length} tasks.`);
console.log('Manager sign-in: sara@northfield.example, password is SEED_PASSWORD in apps/api/.env');
await db.end();
