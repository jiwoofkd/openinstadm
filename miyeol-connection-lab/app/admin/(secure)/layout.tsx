import { redirect } from 'next/navigation';
import { currentAdmin } from '@/lib/auth';

// 서버에서 관리자 세션을 확인. 실패 시 로그인으로 보냄. (API 도 각자 requireAdmin 으로 이중 확인)
export default async function SecureLayout({ children }: { children: React.ReactNode }) {
  const admin = await currentAdmin();
  if (!admin) redirect('/admin/login');
  return <>{children}</>;
}
