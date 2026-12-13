// Prints a one-time link for setting a new password, for someone who cannot sign in
// (for example a manager who forgot theirs). Valid for 24 hours.
//   npm run reset-link -- someone@example.com
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import mysql from 'mysql2/promise';

process.loadEnvFile(join(import.meta.dirname, '..', '.env'));
const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error('Usage: npm run reset-link -- someone@example.com');
  process.exit(1);
}
const env = process.env;
const db = await mysql.createConnection({
  host: env.DB_HOST, port: Number(env.DB_PORT), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
});
const [[user]] = await db.query('SELECT id, name FROM users WHERE email = ?', [email]);
if (!user) {
  console.error(`No user has the email ${email}.`);
  process.exit(1);
}
const token = randomBytes(32).toString('hex');
await db.query('INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, NOW() + INTERVAL 24 HOUR)', [
  user.id,
  createHash('sha256').update(token).digest('hex'),
]);
await db.end();
console.log(`Reset link for ${user.name}, valid for 24 hours and usable once:`);
console.log(`${env.WEB_URL ?? 'http://localhost:3000'}/reset-password?token=${token}`);
