#!/usr/bin/env node
// Phase 9I: named test inventory. Lists every automated test by asking each runner (vitest list,
// playwright --list); nothing is executed, so this file is a list of what exists, not a result.
// Results with real pass/fail counts are recorded separately from actual runs (CI or local).
// Run: `node scripts/test-inventory.mjs` (needs the local .env for the API and worker configs).
// Writes docs/testing/test-inventory.md.
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const withEnv = resolve(root, 'scripts/with-env.mjs');

const suites = [
  { label: 'Configuration rules (unit)', cwd: 'packages/config', args: [] },
  { label: 'Shared contracts (unit)', cwd: 'packages/contracts', args: [] },
  { label: 'Malware scanning gateway (unit)', cwd: 'packages/scanner', args: [] },
  { label: 'API unit and PostgreSQL integration', cwd: 'apps/api', args: [], env: true },
  {
    label: 'API platform-wide integration (run one at a time)',
    cwd: 'apps/api',
    args: ['-c', 'vitest.serial.config.ts'],
    env: true,
  },
  { label: 'Scheduler and email worker', cwd: 'apps/worker', args: [], env: true },
  { label: 'Web unit (formatting, i18n)', cwd: 'apps/web', args: [] },
];

function vitestList(s) {
  const cmd = s.env
    ? [withEnv, '--except', 'REDIS_URL', 'npx', 'vitest', 'list', '--json', ...s.args]
    : ['npx', 'vitest', 'list', '--json', ...s.args];
  const out = execFileSync(s.env ? process.execPath : cmd[0], s.env ? cmd : cmd.slice(1), {
    cwd: resolve(root, s.cwd),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out.slice(out.indexOf('['))).map((t) => ({
    file: relative(root, t.file),
    name: t.name,
  }));
}

function playwrightList() {
  const out = execFileSync(
    process.execPath,
    [withEnv, 'npx', 'playwright', 'test', '--list', '--reporter=json'],
    {
      cwd: resolve(root, 'e2e'),
      encoding: 'utf8',
      env: { ...process.env, PW_WEBKIT: '1' },
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const report = JSON.parse(out.slice(out.indexOf('{')));
  const tests = [];
  const walk = (suite, titles) => {
    for (const spec of suite.specs ?? [])
      tests.push({
        file: `e2e/tests/${spec.file}`,
        name: [...titles, spec.title].join(' > '),
        projects: [...new Set(spec.tests.map((t) => t.projectName))],
      });
    for (const child of suite.suites ?? [])
      walk(child, child.title && !child.title.endsWith('.ts') ? [...titles, child.title] : titles);
  };
  for (const s of report.suites) walk(s, []);
  // The JSON lists each test once per project: merge them into one entry with its projects.
  const merged = new Map();
  for (const t of tests) {
    const key = `${t.file}\u0000${t.name}`;
    const prev = merged.get(key);
    if (prev) prev.projects = [...new Set([...prev.projects, ...t.projects])];
    else merged.set(key, { ...t });
  }
  return [...merged.values()];
}

const byFile = (tests) => {
  const m = new Map();
  for (const t of tests) m.set(t.file, [...(m.get(t.file) ?? []), t]);
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
};
const esc = (s) => s.replace(/\|/g, '\\|');

const lines = [];
const summary = [];
let total = 0;
for (const s of suites) {
  const tests = vitestList(s);
  total += tests.length;
  summary.push(
    `| ${s.label} | \`${s.cwd}\`${s.args.length ? ' (serial config)' : ''} | ${byFile(tests).length} | ${tests.length} |`,
  );
  lines.push(`## ${s.label} (${tests.length})`, '');
  for (const [file, ts] of byFile(tests)) {
    lines.push(`**\`${file}\`** (${ts.length})`, '');
    for (const t of ts) lines.push(`- ${esc(t.name)}`);
    lines.push('');
  }
}
const all = playwrightList();
// Screenshot captures (the `screenshots` project) record review images; they are not functional
// scenarios, so they are listed separately and never added to the browser test count.
const shots = all.filter((t) => /screenshots\.spec\.ts$/.test(t.file));
// Phase 9K: auth.setup.ts signs the seeded two-step accounts in once per run; it is set-up, not a scenario.
const setupSteps = all.filter((t) => /\.setup\.ts$/.test(t.file));
const e2e = all.filter((t) => !/screenshots\.spec\.ts$/.test(t.file) && !setupSteps.includes(t));
const projectRuns = e2e.reduce((n, t) => n + t.projects.length, 0);
summary.push(
  `| Browser end to end (Playwright) | \`e2e\` | ${byFile(e2e).length} | ${e2e.length} distinct scenarios, ${projectRuns} browser-project runs |`,
  `| Screenshot captures (not tests of behaviour) | \`e2e\` | ${byFile(shots).length} | ${shots.length} |`,
);
lines.push(
  `## Browser end to end (${e2e.length} distinct scenarios, ${projectRuns} browser-project runs)`,
  '',
);
lines.push(
  'Projects: `chromium` (desktop), `mobile-360` (360 px Android-sized), `webkit` (desktop Safari engine) and `mobile-safari` (iPhone 13) in CI, plus `screenshots`. Some tests are skipped by design on some projects (for example desktop-only layouts); those skips are counted as skipped, never as passed.',
  '',
);
for (const [file, ts] of byFile(e2e)) {
  lines.push(`**\`${file}\`** (${ts.length})`, '');
  for (const t of ts) lines.push(`- ${esc(t.name)} _(${t.projects.join(', ')})_`);
  lines.push('');
}
lines.push(`## Screenshot captures (${shots.length})`, '');
for (const [file, ts] of byFile(shots)) {
  lines.push(`**\`${file}\`** (${ts.length})`, '');
  for (const t of ts) lines.push(`- ${esc(t.name)}`);
  lines.push('');
}

const doc = [
  '# Automated test inventory',
  '',
  `Generated by \`node scripts/test-inventory.mjs\` on ${new Date().toISOString().slice(0, 10)} from the test runners' own listings. **This is a list of tests that exist, not a test result.** Real run counts are in [test-results.md](test-results.md).`,
  '',
  'The scanner tests that need a real ClamAV daemon (`CLAMAV_TEST_URL`, 2 tests) are not listed here because they are skipped unless one is available; see `docs/operations/production-preparation.md`. A browser-project run is one scenario on one browser profile: the same scenario on four browsers is one functional scenario, not four.',
  '',
  '| Suite | Location | Files | Tests |',
  '| --- | --- | --- | --- |',
  ...summary,
  `| **Total unit and integration** | | | **${total}** |`,
  '',
  ...lines,
].join('\n');
mkdirSync(resolve(root, 'docs/testing'), { recursive: true });
writeFileSync(resolve(root, 'docs/testing/test-inventory.md'), doc + '\n');
console.log(
  `unit/integration ${total}, e2e ${e2e.length} distinct (${projectRuns} project runs), ${shots.length} screenshot captures`,
);
