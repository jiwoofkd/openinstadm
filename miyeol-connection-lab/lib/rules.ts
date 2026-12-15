// 공용 규칙: 나이, 선호 필터, 표시용 라벨

export const ADULT_AGE = 19; // 청소년보호법: 연 나이 19세 이상(그 해 1월 1일 기준)

export function koreanYearAge(birthYear: number, now = new Date()) {
  // 연 나이 = 올해 - 출생연도
  return now.getFullYear() - birthYear;
}

export function isAdult(birthYear: number, now = new Date()) {
  return koreanYearAge(birthYear, now) >= ADULT_AGE;
}

/** 다른 참가자에게는 정확한 나이 대신 연령대만 보여 준다 (개인정보 최소화) */
export function ageBand(birthYear: number | null, now = new Date()) {
  if (!birthYear) return '';
  const age = now.getFullYear() - birthYear - 1; // 만 나이 근사
  const decade = Math.floor(age / 10) * 10;
  const r = age % 10;
  return `${decade}대 ${r <= 3 ? '초반' : r <= 6 ? '중반' : '후반'}`;
}

export const GENDER_LABEL: Record<string, string> = { male: '남성', female: '여성', other: '밝히지 않음' };
export const PREF_GENDER_LABEL: Record<string, string> = { male: '남성', female: '여성', any: '상관없음' };
export const PURPOSE_LABEL: Record<string, string> = { romance: '설레는 인연', friend: '좋은 술친구', talk: '가벼운 대화', open: '열린 마음' };
export const KIND_LABEL: Record<string, string> = { reservation: '예약', walkin: '워크인' };
export const ROUND_LABEL: Record<string, string> = { first: '첫인상', middle: '중간', final: '최종' };
export const ROUNDS = ['first', 'middle', 'final'] as const;
export type Round = (typeof ROUNDS)[number];

export interface PrefPerson { gender: string | null; birth_year: number | null; pref_gender: string | null; pref_age_min: number | null; pref_age_max: number | null }

function wants(a: PrefPerson, b: PrefPerson, now: Date) {
  if (a.pref_gender && a.pref_gender !== 'any' && b.gender !== a.pref_gender) return false;
  if (b.birth_year) {
    const age = now.getFullYear() - b.birth_year - 1;
    if (a.pref_age_min && age < a.pref_age_min) return false;
    if (a.pref_age_max && age > a.pref_age_max) return false;
  }
  return true;
}

/** 서로의 선호(성별/연령대)를 모두 만족하는지 */
export function mutualPreference(a: PrefPerson, b: PrefPerson, now = new Date()) {
  return wants(a, b, now) && wants(b, a, now);
}

export function normalizeNickname(n: string) {
  return n.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
}

export function mutualPairs(ballots: { voter_id: string; targets: string[] }[]) {
  const picks = new Map<string, Set<string>>();
  for (const b of ballots) picks.set(b.voter_id, new Set(b.targets));
  const pairs: [string, string][] = [];
  for (const [a, set] of picks) {
    for (const b of set) {
      if (a < b && picks.get(b)?.has(a)) pairs.push([a, b]);
    }
  }
  return pairs;
}
