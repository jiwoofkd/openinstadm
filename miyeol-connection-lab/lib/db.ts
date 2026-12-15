import 'server-only';
import postgres from 'postgres';
import { env } from './env';

type Sql = ReturnType<typeof postgres>;
const g = globalThis as unknown as { __mclSql?: Sql };

export const sql: Sql = g.__mclSql ?? postgres(env.databaseUrl, {
  // Supabase 트랜잭션 풀러(6543)와 호환되도록 prepared statement 비활성화
  prepare: false,
  max: Number(process.env.DB_POOL_MAX || 5),
  idle_timeout: 20,
  connect_timeout: 10,
  onnotice: () => {},
});
if (!env.isProd) g.__mclSql = sql;
