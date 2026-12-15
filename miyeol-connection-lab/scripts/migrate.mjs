// 사용법: DATABASE_URL=postgres://... node scripts/migrate.mjs
import fs from 'node:fs';
import path from 'node:path';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL 이 필요합니다.'); process.exit(1); }
const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
const file = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'db', 'schema.sql');
try {
  await sql.unsafe(fs.readFileSync(file, 'utf8'));
  console.log('스키마 적용 완료');
} catch (e) {
  console.error('스키마 적용 실패:', e.message);
  process.exitCode = 1;
} finally {
  await sql.end();
}
