import Link from 'next/link';
import { Brand } from '@/components/Brand';
import { HostViewNotice, PrivacySummary } from '@/components/ConsentText';

export default function PrivacyPage() {
  return (
    <main className="wrap">
      <Brand small />
      <div className="card">
        <h1>참가 동의 및 개인정보 처리 안내</h1>
        <p className="muted">버전 2026-12-v1 · 운영: 미열 미아사거리점</p>
        <PrivacySummary />
        <HostViewNotice />
        <h3>참가자 권리</h3>
        <p>참가자는 언제든 프로필 수정, 퇴장, 참여 철회(개인 데이터 즉시 삭제), 특정 참가자 차단 및 신고를 할 수 있습니다. 문의는 현장 사회자 또는 매장으로 해 주세요.</p>
        <h3>제3자 제공 및 위탁</h3>
        <p>제3자에게 제공하지 않습니다. 서비스 운영을 위해 클라우드 호스팅(웹 서버, 데이터베이스) 업체에 저장을 위탁합니다.</p>
        <Link className="btn ghost block" href="/">처음으로</Link>
      </div>
    </main>
  );
}
