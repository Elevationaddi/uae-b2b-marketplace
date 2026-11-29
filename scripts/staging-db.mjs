#!/usr/bin/env node
// Staging database tool for the temporary Render PostgreSQL Free database (founder message of
// 2026-11-29). Fictional data only. The free database expires 30 days after creation and has no
// backups, so this tool makes the database repeatable: migrate it, check it, export it to a local
// file before it expires, and restore that file into a new database.
//
// The connection string is read from STAGING_DATABASE_URL, set in the operator's own terminal for
// one command (use the database's external URL, with sslmode=require). It is never written to a
// file, and this tool never prints it.
//
//   node scripts/staging-db.mjs status            migrations applied / pending
//   node scripts/staging-db.mjs migrate           apply migrations (additive only)
//   node scripts/staging-db.mjs check             consistency checks (financial and tenant invariants)
//   node scripts/staging-db.mjs export <file>     pg_dump to <file> plus <file>.json with the check values
//   node scripts/staging-db.mjs restore <file>    restore into an EMPTY database, then compare checks
//
// Seeding is separate: `pnpm --filter @app/api admin:create`, then `pnpm db:seed` with
// APP_ENV=staging and STAGING_SEED_PASSWORD (see docs/phase-8/staging-database.md).
// Requires pg_dump, pg_restore and psql of the same major version as the server.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHECKS, MUST_BE_ZERO } from './lib/db-checks.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [cmd, file] = process.argv.slice(2);
const url = process.env.STAGING_DATABASE_URL;

function fail(msg) {
  console.error(`[staging-db] ${msg}`);
  process.exit(2);
}
if (!cmd || !['status', 'migrate', 'check', 'export', 'restore'].includes(cmd))
  fail('usage: staging-db.mjs status|migrate|check|export <file>|restore <file>');
if (!url) fail('Set STAGING_DATABASE_URL in your terminal for this command (never in a file).');
let parsed;
try {
  parsed = new URL(url);
} catch {
  fail('STAGING_DATABASE_URL is not a valid URL.');
}
if (!/^postgres(ql)?:$/.test(parsed.protocol)) fail('STAGING_DATABASE_URL must be postgres://');
const local = ['localhost', '127.0.0.1'].includes(parsed.hostname);
if (!local && parsed.searchParams.get('sslmode') !== 'require')
  fail(
    'Add ?sslmode=require to the external connection string (Render refuses plain connections).',
  );
// Never print credentials: show only host and database name.
const where = `${parsed.hostname}/${parsed.pathname.slice(1)}`;
const plain = (() => {
  const c = new URL(url);
  for (const k of [...c.searchParams.keys()]) if (k !== 'sslmode') c.searchParams.delete(k);
  return c.toString();
})();

const psql = (sql) =>
  execFileSync('psql', [plain, '-X', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', sql], {
    encoding: 'utf8',
  }).trim();
const prisma = (args) =>
  execFileSync('npx', ['prisma', ...args], {
    cwd: resolve(root, 'packages/db'),
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
const expectedMigrations = readdirSync(resolve(root, 'packages/db/prisma/migrations'), {
  withFileTypes: true,
}).filter((d) => d.isDirectory()).length;

function runChecks() {
  return Object.fromEntries(Object.entries(CHECKS).map(([k, q]) => [k, psql(q)]));
}
function report(values, compareTo) {
  let failed = 0;
  for (const k of Object.keys(CHECKS)) {
    let ok = true;
    if (MUST_BE_ZERO.includes(k)) ok = values[k] === '0';
    if (k === 'ledger_total_credit') ok = values.ledger_total_credit === values.ledger_total_debit;
    if (k === 'migrations_applied') ok = Number(values[k]) === expectedMigrations;
    if (compareTo) ok = ok && values[k] === compareTo[k];
    if (!ok) failed++;
    const was = compareTo ? `  exported=${compareTo[k]}` : '';
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${k.padEnd(28)} ${values[k]}${was}`);
  }
  return failed;
}

console.log(`[staging-db] ${cmd} on ${where}`);
if (cmd === 'status') prisma(['migrate', 'status']);
else if (cmd === 'migrate') prisma(['migrate', 'deploy']);
else if (cmd === 'check') process.exit(report(runChecks()) ? 1 : 0);
else if (cmd === 'export') {
  if (!file) fail('usage: staging-db.mjs export <file>');
  if (existsSync(file)) fail(`${file} already exists; choose a new file name.`);
  const values = runChecks();
  execFileSync('pg_dump', [
    '--format=custom',
    '--no-owner',
    '--no-privileges',
    '--file',
    file,
    plain,
  ]);
  writeFileSync(
    `${file}.json`,
    JSON.stringify({ exported_at: new Date().toISOString(), from: where, checks: values }, null, 2),
  );
  const failed = report(values);
  console.log(
    `[staging-db] wrote ${file} (${(statSync(file).size / 1024).toFixed(0)} KiB) and ${file}.json`,
  );
  process.exit(failed ? 1 : 0);
} else if (cmd === 'restore') {
  if (!file || !existsSync(file) || !existsSync(`${file}.json`))
    fail('usage: staging-db.mjs restore <file> (the .json written by export must sit next to it)');
  // Refuse to overwrite: the target must be a new, empty database.
  const tables = psql(
    `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'`,
  );
  if (tables !== '0')
    fail(`The target database is not empty (${tables} tables). Restore only into a new database.`);
  execFileSync('pg_restore', [
    '--no-owner',
    '--no-privileges',
    '--exit-on-error',
    '--dbname',
    plain,
    file,
  ]);
  const exported = JSON.parse(readFileSync(`${file}.json`, 'utf8')).checks;
  const failed = report(runChecks(), exported);
  console.log(failed ? `[staging-db] ${failed} check(s) failed` : '[staging-db] restore verified');
  process.exit(failed ? 1 : 0);
}
