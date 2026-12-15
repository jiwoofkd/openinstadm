// 연애관 및 생활패턴 검사 + 미열 인연 유형. 클라이언트/서버 공용.

export type Axis = 'tempo' | 'expr' | 'dist' | 'life' | 'value';
export interface QuizItem { id: string; axis: Axis; text: string; reverse?: boolean }

export const QUIZ: QuizItem[] = [
  { id: 't1', axis: 'tempo', text: '마음에 드는 사람이 생기면 내가 먼저 다가가는 편이다.' },
  { id: 't2', axis: 'tempo', text: '호감은 시간을 두고 천천히 확인하고 싶다.', reverse: true },
  { id: 't3', axis: 'tempo', text: '첫 만남에서 설렘이 느껴져야 다음 만남이 궁금하다.' },
  { id: 'e1', axis: 'expr', text: '좋아하는 마음은 말로 자주 표현해야 한다고 생각한다.' },
  { id: 'e2', axis: 'expr', text: '긴 메시지보다 함께하는 행동에서 애정을 더 느낀다.', reverse: true },
  { id: 'e3', axis: 'expr', text: '손편지나 긴 메시지를 받으면 크게 감동한다.' },
  { id: 'd1', axis: 'dist', text: '연인과 하루 일과를 자주 공유하고 싶다.' },
  { id: 'd2', axis: 'dist', text: '연인이 있어도 혼자만의 시간이 꼭 필요하다.', reverse: true },
  { id: 'd3', axis: 'dist', text: '주말은 되도록 연인과 함께 보내고 싶다.' },
  { id: 'l1', axis: 'life', text: '새벽 늦게까지 깨어 있는 날이 많다.' },
  { id: 'l2', axis: 'life', text: '주말 아침 일찍 하루를 시작하는 걸 좋아한다.', reverse: true },
  { id: 'l3', axis: 'life', text: '연락은 밤 시간대가 더 편하다.' },
  { id: 'v1', axis: 'value', text: '연락 빈도는 관계에서 중요한 요소다.' },
  { id: 'v2', axis: 'value', text: '취미를 함께 공유하는 것이 중요하다.' },
  { id: 'v3', axis: 'value', text: '다툼이 생기면 그날 바로 대화로 풀어야 한다.' },
];

export const LIKERT = ['전혀 아니다', '아니다', '보통', '그렇다', '매우 그렇다'];

export type Answers = Record<string, number>; // 1..5

export function validAnswers(a: unknown): a is Answers {
  if (!a || typeof a !== 'object') return false;
  return QUIZ.every((q) => {
    const v = (a as Record<string, unknown>)[q.id];
    return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5;
  });
}

function axisScore(a: Answers, axis: Axis) {
  const items = QUIZ.filter((q) => q.axis === axis);
  const sum = items.reduce((s, q) => s + (q.reverse ? 6 - a[q.id] : a[q.id]), 0);
  return sum / items.length; // 1..5
}

export interface TypeInfo { code: string; name: string; stamp: string; desc: string; tip: string }

const TYPES: Record<string, Omit<TypeInfo, 'code'>> = {
  SWI: { name: '한 통의 손편지', stamp: '손편지', desc: '천천히 다가가 진심을 문장으로 건네는 사람. 서로의 시간을 지켜 주는 다정한 거리감을 좋아해요.', tip: '오늘은 질문 하나를 오래 들어 주는 것부터.' },
  SWT: { name: '매일 쓰는 일기장', stamp: '일기장', desc: '천천히 깊어지고, 사소한 하루까지 나누고 싶은 사람. 말로 확인받을 때 마음이 놓여요.', tip: '오늘 하루 중 가장 좋았던 순간을 물어보세요.' },
  SAI: { name: '말린 장미', stamp: '장미', desc: '말보다 꾸준한 행동으로 오래 가는 애정을 보여 주는 사람. 은은하지만 쉽게 식지 않아요.', tip: '상대의 잔이 비었는지 먼저 알아채 보세요.' },
  SAT: { name: '단골 바의 자리', stamp: '단골석', desc: '늘 같은 자리에서 곁을 지켜 주는 편안한 사람. 함께 있는 시간 자체가 애정 표현이에요.', tip: '좋아하는 단골 가게 이야기를 꺼내 보세요.' },
  FWI: { name: '빨간 우체통', stamp: '우체통', desc: '마음이 생기면 솔직하게 말하는 사람. 표현은 뜨겁지만 각자의 삶도 존중해요.', tip: '첫인상을 한 문장으로 솔직하게 건네 보세요.' },
  FWT: { name: '속달 우표', stamp: '속달', desc: '빠르게 불이 붙고 표현도 많은 사람. 좋아하면 하루 종일 연결되어 있고 싶어요.', tip: '오늘의 설렘을 비밀 우체국에 맡겨 보세요.' },
  FAI: { name: '한밤의 성냥', stamp: '성냥', desc: '순간의 설렘을 행동으로 옮기는 사람. 자유로운 분위기에서 매력이 살아나요.', tip: '건배를 먼저 제안해 보세요.' },
  FAT: { name: '첫 잔의 건배', stamp: '건배', desc: '함께하는 순간을 뜨겁게 만드는 분위기 메이커. 같이 웃는 시간이 쌓일수록 깊어져요.', tip: '테이블 사람들과 밸런스게임 답을 맞혀 보세요.' },
};

export function computeType(a: Answers): TypeInfo & { life: 'night' | 'day'; scores: Record<Axis, number> } {
  const scores = {
    tempo: axisScore(a, 'tempo'), expr: axisScore(a, 'expr'), dist: axisScore(a, 'dist'),
    life: axisScore(a, 'life'), value: axisScore(a, 'value'),
  };
  const code = (scores.tempo >= 3 ? 'F' : 'S') + (scores.expr >= 3 ? 'W' : 'A') + (scores.dist >= 3 ? 'T' : 'I');
  return { code, ...TYPES[code], life: scores.life >= 3 ? 'night' : 'day', scores };
}

export function typeInfo(code: string | null | undefined): TypeInfo | null {
  if (!code || !TYPES[code]) return null;
  return { code, ...TYPES[code] };
}

/** 응답 유사도(0~100). 실제 연애 성공 확률이 아님. */
export function similarity(a: Answers | null | undefined, b: Answers | null | undefined): number | null {
  if (!a || !b) return null;
  let diff = 0;
  for (const q of QUIZ) diff += Math.abs((a[q.id] ?? 3) - (b[q.id] ?? 3));
  return Math.round((1 - diff / (QUIZ.length * 4)) * 100);
}
