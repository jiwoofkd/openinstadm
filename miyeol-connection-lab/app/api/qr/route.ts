import QRCode from 'qrcode';
import { handle, ApiError } from '@/lib/http';
import { requireAdmin } from '@/lib/auth';

/** QR SVG. /join 링크(공개 정보)는 누구나, 코드가 포함된 링크는 관리자만 생성 가능 */
export const GET = handle(async (req: Request) => {
  const url = new URL(req.url);
  const path = url.searchParams.get('path') || '/join';
  if (!path.startsWith('/join')) throw new ApiError(400, 'invalid');
  if (path !== '/join') await requireAdmin();
  const base = process.env.PUBLIC_BASE_URL || url.origin;
  const svg = await QRCode.toString(new URL(path, base).toString(), {
    type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#5a1a26', light: '#fbf6ec' },
  });
  return new Response(svg, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' } });
});
