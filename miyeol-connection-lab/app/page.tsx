import Link from 'next/link';
import { Brand } from '@/components/Brand';

export default function Home() {
  return (
    <main className="wrap">
      <Brand />
      <div className="letter" style={{ margin: '18px 0' }}>
        <p>오늘 밤, 같은 공간의 누군가와 조용히 편지를 주고받아 보세요.</p>
        <p style={{ margin: 0 }}>입장 코드는 <b>미열 미아사거리점 매장 안에서만</b> 확인할 수 있어요.</p>
      </div>
      <Link className="btn block" href="/join">입장 코드로 참여하기</Link>
      <div style={{ height: 10 }} />
      <Link className="btn ghost block" href="/me">이미 참여 중이에요</Link>
      <div className="card" style={{ marginTop: 24 }}>
        <h3>진행 순서</h3>
        <ol style={{ paddingLeft: 18, margin: 0 }}>
          <li>매장에 안내된 입장 코드 입력 · 성인 확인 · 동의</li>
          <li>닉네임과 프로필, 연애관·생활패턴 검사</li>
          <li>나의 미열 인연 유형 카드와 추천 인연 확인</li>
          <li>첫인상 → 중간 → 최종 호감 선택 (언제든 &lsquo;선택하지 않음&rsquo; 가능)</li>
          <li>비밀 우체국, 밸런스게임, 대화 미션</li>
          <li>결과 공개 후 상호 호감일 때만 서로 동의하에 연락처 교환</li>
        </ol>
      </div>
      <p className="center"><Link href="/recover">다른 기기에서 이어하기(복구 코드)</Link> · <Link href="/privacy">개인정보 안내</Link></p>
    </main>
  );
}
