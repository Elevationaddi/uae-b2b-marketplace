/**
 * Phase 9F: load docs/legal/drafts into the database as DRAFT policy versions (never approved).
 * Usage: pnpm --filter api legal:import-drafts
 */
import { parseEnv } from '@app/config';
import { createPrismaClient } from '@app/db';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { importPolicyDrafts } from '../legal/policy-drafts';

const file = resolve(__dirname, '../../../../.env');
if (process.env.NODE_ENV !== 'production' && existsSync(file)) process.loadEnvFile(file);

async function main() {
  const env = parseEnv(process.env);
  const prisma = createPrismaClient(env.DATABASE_URL);
  try {
    const r = await importPolicyDrafts(prisma);
    console.log(
      `[legal] drafts created ${r.created}, refreshed ${r.updated}, left unchanged (approved or retired) ${r.skipped}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
