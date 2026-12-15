// 사용법: DATABASE_URL=... node scripts/create-admin.mjs <아이디> [owner|host]
// 비밀번호는 화면에 입력(에코 없음)하거나 ADMIN_PASSWORD 환경변수로 전달.
import postgres from 'postgres';
import { scryptSync, randomBytes } from 'node:crypto';
import readline from 'node:readline';

const [username, role = 'owner'] = process.argv.slice(2);
if (!username || !process.env.DATABASE_URL) {
  console.error('사용법: DATABASE_URL=... node scripts/create-admin.mjs <아이디> [owner|host]');
  process.exit(1);
}
async function askHidden(q) {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); };
  return new Promise((res) => rl.question(q, (a) => { rl.close(); process.stdout.write('\n'); res(a); }));
}
const pw = await askHidden('비밀번호(12자 이상): ');
if (!pw || pw.length < 12) { console.error('비밀번호는 12자 이상이어야 합니다.'); process.exit(1); }
const salt = randomBytes(16);
const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
const stored = `scrypt$16384$8$1$${salt.toString('base64')}$${hash.toString('base64')}`;
const sql = postgres(process.env.DATABASE_URL, { prepare: false, max: 1 });
await sql`insert into admins (username, password_hash, role) values (${username}, ${stored}, ${role})
  on conflict (username) do update set password_hash = excluded.password_hash, role = excluded.role`;
await sql`delete from admin_sessions where admin_id = (select id from admins where username = ${username})`;
console.log(`관리자 '${username}' (${role}) 저장 완료`);
await sql.end();
