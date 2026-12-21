/**
 * 예산 분류 (결혼식 예산·신혼집 예산 …). 카테고리마다 분류 하나에 속하고, 예산 탭에서 분류별로 따로 봄.
 * 분류는 카테고리에 이름으로만 적어 둠 → 카테고리가 하나도 없는 직접 만든 분류는 저절로 없어짐.
 * DB 에 안 닿아서 클라이언트·서버·테스트에서 같이 씀
 */
export const DEFAULT_GROUPS = ["결혼식", "신혼집"] as const;
/** 예산 탭에서 분류를 안 고른 상태. 분류 이름으로는 못 씀 */
export const ALL_GROUPS = "전체";
export const MAX_GROUP_NAME = 10;

type Cat = { name: string; budgetGroup?: string | null };

/** 그 카테고리의 분류. 아직 안 정한 카테고리(예전 데이터)는 '신혼집'만 신혼집, 나머지는 결혼식 */
export const groupOf = (c: Cat): string => c.budgetGroup || (c.name === "신혼집" ? "신혼집" : "결혼식");

/** 카테고리가 있는 분류들. 기본 분류 먼저, 직접 만든 건 카테고리 순서대로 */
export function groupsOf(cats: Cat[]): string[] {
  const used = new Set(cats.map(groupOf));
  return [...DEFAULT_GROUPS.filter((g) => used.has(g)), ...[...used].filter((g) => !(DEFAULT_GROUPS as readonly string[]).includes(g))];
}

/** 저장할 분류 이름. 비었거나 못 쓰는 이름이면 null */
export function cleanGroup(v: unknown): string | null {
  const name = typeof v === "string" ? v.trim().slice(0, MAX_GROUP_NAME).trim() : "";
  return name && name !== ALL_GROUPS ? name : null;
}

/** 예산 탭 주소. 분류를 안 골랐으면 /budget */
export const budgetHref = (group?: string | null, path = "/budget") => (group ? `${path}?group=${encodeURIComponent(group)}` : path);
