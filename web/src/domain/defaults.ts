import type { CategoryTree, LedgerStore } from "./types";

export const CURRENT_SCHEMA_VERSION = 1;

export const DEFAULT_CATEGORIES: CategoryTree = {
  income: [
    { major: "근로소득", minors: ["급여", "상여/인센티브", "부업/프리랜서"] },
    { major: "금융/기타수입", minors: ["이자/배당", "용돈/선물", "중고판매/환급", "기타수입"] },
  ],
  expense: [
    { major: "식비", minors: ["식료품", "외식", "카페/간식", "배달"] },
    { major: "주거/통신", minors: ["월세/관리비", "공과금", "통신/인터넷", "구독서비스"] },
    { major: "교통/차량", minors: ["대중교통", "택시", "주유/유지비"] },
    { major: "생활/쇼핑", minors: ["생필품", "의류/미용", "가전/가구"] },
    { major: "건강/의료", minors: ["병원/약국", "운동/건강식품"] },
    { major: "문화/여가", minors: ["여행/숙박", "영화/도서/취미", "모임/경조사"] },
    { major: "교육/자기계발", minors: ["강의/도서", "자격증/학습"] },
    { major: "저축/투자", minors: ["적금/예금", "투자", "비상금"] },
    { major: "기타지출", minors: ["기타"] },
  ],
};

export const DEFAULT_PAYMENT_METHODS: string[] = [
  "신용카드",
  "체크카드",
  "현금",
  "계좌이체",
  "간편결제",
];

export function cloneCategoryTree(tree: CategoryTree): CategoryTree {
  return {
    income: tree.income.map((g) => ({ major: g.major, minors: [...g.minors] })),
    expense: tree.expense.map((g) => ({ major: g.major, minors: [...g.minors] })),
  };
}

export function createInitialStore(now = new Date()): LedgerStore {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: now.toISOString(),
    categories: cloneCategoryTree(DEFAULT_CATEGORIES),
    paymentMethods: [...DEFAULT_PAYMENT_METHODS],
    transactions: [],
  };
}
