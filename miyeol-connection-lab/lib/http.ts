import 'server-only';
import { z } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export function json(data: unknown, init?: ResponseInit) {
  return Response.json(data, { ...init, headers: { 'Cache-Control': 'no-store', ...(init?.headers || {}) } });
}

/** 상태를 바꾸는 요청은 같은 출처에서만 허용 (CSRF 방어) */
export function assertSameOrigin(req: Request) {
  const origin = req.headers.get('origin');
  if (!origin) return; // 일부 모바일 브라우저/동일출처 fetch 는 Origin 생략. SameSite 쿠키가 2차 방어.
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
  try {
    if (new URL(origin).host !== host) throw new ApiError(403, '허용되지 않은 요청 출처입니다.');
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(403, '허용되지 않은 요청 출처입니다.');
  }
}

export async function readBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try { raw = await req.json(); } catch { throw new ApiError(400, '요청 형식이 올바르지 않습니다.'); }
  const r = schema.safeParse(raw);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new ApiError(400, first?.message && !first.message.startsWith('Invalid') ? first.message : '입력값을 확인해 주세요.');
  }
  return r.data;
}

export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.message, code: e.code }, { status: e.status });
      const pg = e as { code?: string; constraint_name?: string };
      if (pg?.code === '23505') return json({ error: '이미 사용 중인 값입니다.', code: 'duplicate' }, { status: 409 });
      console.error('[api error]', e);
      return json({ error: '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' }, { status: 500 });
    }
  };
}

export function clientIp(req: Request) {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || 'unknown';
}
