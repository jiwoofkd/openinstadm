import { handle, json, assertSameOrigin } from '@/lib/http';
import { destroyAdminSession } from '@/lib/auth';

export const POST = handle(async (req: Request) => {
  assertSameOrigin(req);
  await destroyAdminSession();
  return json({ ok: true });
});
