/**
 * For when you can sign in to Supabase but do not have the database password.
 * Asks for an admin email and password here, and copies SQL to the clipboard for the Supabase SQL editor.
 * Only the password's argon2id hash goes into the SQL. This script connects to nothing.
 *
 *   node scripts/admin-sql.js           create the first Super Admin
 *   node scripts/admin-sql.js --reset   new password for an existing Super Admin
 */
const argon2 = require('argon2');
const { spawnSync } = require('node:child_process');
const { createInterface } = require('node:readline');
const { Writable } = require('node:stream');

async function adminSql(rawEmail, password, reset = false) {
  const email = rawEmail.trim().toLowerCase();
  // Narrower than any valid address on purpose: the value is written into SQL.
  if (!/^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email) || email.length > 255) throw new Error('Enter a plain email address.');
  if (password.length < 12 || password.length > 128 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    throw new Error('Use 12 to 128 characters with an upper-case letter, a lower-case letter and a number.');
  }
  const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });

  const body = reset
    ? `  SELECT u.id INTO uid FROM users u JOIN user_roles ur ON ur.user_id = u.id
    WHERE ur.role_id = rid AND u.normalized_email = '${email}' AND u.account_status = 'ACTIVE' AND u.deleted_at IS NULL;
  IF uid IS NULL THEN RAISE EXCEPTION 'No active Super Admin has that email. Nothing was changed.'; END IF;
  UPDATE users SET password_hash = '${hash}', password_changed_at = now(), security_version = security_version + 1, updated_at = now() WHERE id = uid;
  UPDATE user_sessions SET revoked_at = now() WHERE user_id = uid AND revoked_at IS NULL;
  INSERT INTO authentication_events (user_id, event_type) VALUES (uid, 'ADMIN_PASSWORD_RESET');`
    : `  IF EXISTS (SELECT 1 FROM user_roles WHERE role_id = rid) THEN RAISE EXCEPTION 'An administrator already exists. Nothing was changed.'; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE normalized_email = '${email}') THEN RAISE EXCEPTION 'That email already has an account. Use another. Nothing was changed.'; END IF;
  INSERT INTO users (email, normalized_email, password_hash, account_status, email_verified_at, updated_at)
    VALUES ('${email}', '${email}', '${hash}', 'ACTIVE', now(), now()) RETURNING id INTO uid;
  INSERT INTO user_roles (user_id, role_id) VALUES (uid, rid);
  INSERT INTO authentication_events (user_id, event_type) VALUES (uid, 'ADMIN_BOOTSTRAPPED');`;

  return `DO $admin$
DECLARE rid uuid; uid uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('bootstrap-admin'));
  SELECT id INTO rid FROM roles WHERE code = 'SUPER_ADMIN';
  IF rid IS NULL THEN RAISE EXCEPTION 'The SUPER_ADMIN role is missing.'; END IF;
${body}
END $admin$;`;
}

function ask(question, hidden = false) {
  let muted = false;
  const output = new Writable({ write(chunk, _e, done) { if (!muted) process.stdout.write(chunk); done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer); });
    muted = hidden;
  });
}

async function main() {
  const reset = process.argv.includes('--reset');
  const email = await ask('Administrator email: ');
  const password = await ask('Password (hidden): ', true);
  if (password !== (await ask('Repeat password (hidden): ', true))) throw new Error('The passwords do not match.');
  const sql = await adminSql(email, password, reset);
  if (spawnSync('clip', { input: sql }).status === 0) console.log('SQL copied. Paste it into the Supabase SQL editor and press Run.');
  else console.log(sql);
}

module.exports = { adminSql };
if (require.main === module) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
