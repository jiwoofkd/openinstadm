'use client';

export class ClientError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export async function api<T = Record<string, unknown>>(path: string, body?: unknown, method?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: method || (body === undefined ? 'GET' : 'POST'),
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      credentials: 'same-origin',
    });
  } catch {
    throw new ClientError(0, '인터넷 연결을 확인해 주세요. 연결되면 자동으로 다시 불러옵니다.', 'offline');
  }
  let data: Record<string, unknown> = {};
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) throw new ClientError(res.status, (data.error as string) || '요청을 처리하지 못했습니다.', data.code as string | undefined);
  return data as T;
}
