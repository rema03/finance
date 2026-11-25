import { describe, expect, it } from "vitest";
import { createInitialStore } from "./defaults";
import {
  addMajorCategoryInStore,
  addMinorCategoryInStore,
  addPaymentMethodInStore,
  buildCalendarMonth,
  calculateMonthlySummary,
  createTransactionInStore,
  deleteMajorCategoryInStore,
  deleteMinorCategoryInStore,
  deletePaymentMethodInStore,
  deleteTransactionInStore,
  filterTransactionsByMonth,
  renameMajorCategoryInStore,
  renameMinorCategoryInStore,
  renamePaymentMethodInStore,
  updateTransactionInStore,
} from "./ledger-logic";
import { migrateLedgerStore } from "../persistence/atomic-json-store";
import { DEFAULT_EMPTY_MEMO, getDaysInMonth, isLeapYear, parseAmountInput, validateDate } from "./validation";

describe("날짜 및 금액 유효성 검증", () => {
  it("윤년과 월별 말일을 정확히 계산한다", () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(1900)).toBe(false);

    expect(getDaysInMonth(2024, 2)).toBe(29);
    expect(getDaysInMonth(2026, 2)).toBe(28);
    expect(getDaysInMonth(2026, 4)).toBe(30);
    expect(getDaysInMonth(2026, 12)).toBe(31);

    expect(validateDate(2024, 2, 29).ok).toBe(true);
    expect(validateDate(2026, 2, 29).ok).toBe(false);
    expect(validateDate(2026, 4, 31).ok).toBe(false);
    expect(validateDate(2026, 13, 1).ok).toBe(false);
  });

  it("쉼표 포함 정수 금액과 경계 조건(0원, 음수, 소수)을 올바르게 파싱한다", () => {
    expect(parseAmountInput("0")).toEqual({ ok: true, data: 0 });
    expect(parseAmountInput("1,250,000")).toEqual({ ok: true, data: 1250000 });
    expect(parseAmountInput(50000)).toEqual({ ok: true, data: 50000 });

    expect(parseAmountInput("-100").ok).toBe(false);
    expect(parseAmountInput(-1).ok).toBe(false);
    expect(parseAmountInput("12.5").ok).toBe(false);
    expect(parseAmountInput("abc").ok).toBe(false);
    expect(parseAmountInput("  ").ok).toBe(false);
  });
});

describe("거래 CRUD 및 수입↔지출 / 고정↔변동 전환", () => {
  it("공란 메모 기본값 처리 및 수입↔지출, 고정↔변동 전환을 지원한다", () => {
    let store = createInitialStore(new Date("2026-11-01T00:00:00Z"));

    const created = createTransactionInStore(
      store,
      {
        type: "expense",
        year: 2026,
        month: 11,
        day: 5,
        majorCategory: "식비",
        minorCategory: "외식",
        memo: "   ",
        amount: "18,500",
        paymentMethod: "신용카드",
        expenseKind: "variable",
      },
      "tx-1",
      new Date("2026-11-05T10:00:00Z"),
    );

    expect(created.ok).toBe(true);
    if (!created.ok) return;
    store = created.data.store;
    expect(created.data.transaction.memo).toBe(DEFAULT_EMPTY_MEMO);
    expect(created.data.transaction.amount).toBe(18500);
    expect(created.data.transaction.expenseKind).toBe("variable");

    // 변동지출 -> 고정지출 전환
    const toFixed = updateTransactionInStore(store, "tx-1", {
      type: "expense",
      year: 2026,
      month: 11,
      day: 5,
      majorCategory: "주거/통신",
      minorCategory: "구독서비스",
      memo: "OTT 구독",
      amount: "17,000",
      paymentMethod: "신용카드",
      expenseKind: "fixed",
    });
    expect(toFixed.ok).toBe(true);
    if (!toFixed.ok) return;
    store = toFixed.data.store;
    expect(toFixed.data.transaction.expenseKind).toBe("fixed");

    // 지출 -> 수입 전환 시 결제수단과 고정/변동 필드가 제거됨
    const toIncome = updateTransactionInStore(store, "tx-1", {
      type: "income",
      year: 2026,
      month: 11,
      day: 10,
      majorCategory: "근로소득",
      minorCategory: "급여",
      memo: "11월 급여",
      amount: "3,500,000",
      paymentMethod: "신용카드",
      expenseKind: "fixed",
    });
    expect(toIncome.ok).toBe(true);
    if (!toIncome.ok) return;
    expect(toIncome.data.transaction.type).toBe("income");
    expect(toIncome.data.transaction.paymentMethod).toBeUndefined();
    expect(toIncome.data.transaction.expenseKind).toBeUndefined();

    const deleted = deleteTransactionInStore(toIncome.data.store, "tx-1");
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.data.store.transactions).toHaveLength(0);
  });
});

describe("소비달력 및 월별 결산 집계", () => {
  it("일요일 시작 달력 격자와 일별 고정/변동 지출 및 월별 결산을 정확히 계산한다", () => {
    let store = createInitialStore();
    const inputs = [
      {
        id: "1",
        input: {
          type: "income" as const,
          year: 2026,
          month: 10,
          day: 25,
          majorCategory: "근로소득",
          minorCategory: "급여",
          memo: "월급",
          amount: "3,000,000",
        },
      },
      {
        id: "2",
        input: {
          type: "expense" as const,
          year: 2026,
          month: 10,
          day: 1,
          majorCategory: "주거/통신",
          minorCategory: "월세/관리비",
          memo: "월세",
          amount: "650,000",
          paymentMethod: "계좌이체",
          expenseKind: "fixed" as const,
        },
      },
      {
        id: "3",
        input: {
          type: "expense" as const,
          year: 2026,
          month: 10,
          day: 1,
          majorCategory: "식비",
          minorCategory: "카페/간식",
          memo: "아메리카노",
          amount: "4,500",
          paymentMethod: "신용카드",
          expenseKind: "variable" as const,
        },
      },
      {
        id: "4",
        input: {
          type: "expense" as const,
          year: 2026,
          month: 10,
          day: 14,
          majorCategory: "식비",
          minorCategory: "외식",
          memo: "저녁",
          amount: "35,000",
          paymentMethod: "신용카드",
          expenseKind: "variable" as const,
        },
      },
      {
        id: "5",
        input: {
          type: "expense" as const,
          year: 2026,
          month: 11,
          day: 1,
          majorCategory: "식비",
          minorCategory: "식료품",
          memo: "11월 장보기",
          amount: "50,000",
          paymentMethod: "체크카드",
          expenseKind: "variable" as const,
        },
      },
    ];

    for (const item of inputs) {
      const res = createTransactionInStore(store, item.input, item.id);
      expect(res.ok).toBe(true);
      if (res.ok) store = res.data.store;
    }

    const octList = filterTransactionsByMonth(store.transactions, 2026, 10);
    expect(octList.map((t) => t.id)).toEqual(["2", "3", "4", "1"]);

    // 2026년 10월 1일은 목요일(weekday = 4)
    const calendar = buildCalendarMonth(store.transactions, 2026, 10);
    expect(calendar.firstWeekday).toBe(4);
    expect(calendar.daysInMonth).toBe(31);
    expect(calendar.weeks[0].slice(0, 4).every((c) => !c.isCurrentMonth)).toBe(true);

    const oct1Cell = calendar.weeks[0][4];
    expect(oct1Cell.day).toBe(1);
    expect(oct1Cell.fixedExpense).toBe(650000);
    expect(oct1Cell.variableExpense).toBe(4500);
    expect(oct1Cell.expenseTotal).toBe(654500);
    expect(oct1Cell.transactions).toHaveLength(2);

    const summary = calculateMonthlySummary(store.transactions, 2026, 10);
    expect(summary.incomeTotal).toBe(3000000);
    expect(summary.expenseTotal).toBe(689500);
    expect(summary.netBalance).toBe(2310500);
    expect(summary.fixedExpenseTotal).toBe(650000);
    expect(summary.variableExpenseTotal).toBe(39500);
    expect(summary.expenseByMajor[0]).toMatchObject({ label: "주거/통신", amount: 650000 });
    expect(summary.expenseByMajor[1]).toMatchObject({ label: "식비", amount: 39500 });
    expect(summary.expenseByMinor[0]).toMatchObject({
      label: "주거/통신 > 월세/관리비",
      amount: 650000,
    });
    expect(summary.expenseByPaymentMethod[0]).toMatchObject({ label: "계좌이체", amount: 650000 });
    expect(summary.expenseByPaymentMethod[1]).toMatchObject({ label: "신용카드", amount: 39500 });
  });
});

describe("범주 및 결제수단 무결성 보호, 이름 일괄 변경, 이관 삭제", () => {
  it("사용 중인 범주 삭제를 차단하고 이름 변경 및 이관 삭제 시 거래를 일괄 업데이트한다", () => {
    let store = createInitialStore();
    const addedMajor = addMajorCategoryInStore(store, "expense", "반려동물", "사료");
    expect(addedMajor.ok).toBe(true);
    if (!addedMajor.ok) return;
    store = addedMajor.data;

    const addedMinor = addMinorCategoryInStore(store, "expense", "반려동물", "병원비");
    expect(addedMinor.ok).toBe(true);
    if (!addedMinor.ok) return;
    store = addedMinor.data;

    const txRes = createTransactionInStore(
      store,
      {
        type: "expense",
        year: 2026,
        month: 11,
        day: 20,
        majorCategory: "반려동물",
        minorCategory: "사료",
        memo: "고양이 사료",
        amount: "45,000",
        paymentMethod: "신용카드",
        expenseKind: "variable",
      },
      "pet-1",
    );
    expect(txRes.ok).toBe(true);
    if (!txRes.ok) return;
    store = txRes.data.store;

    // 사용 중 삭제 차단
    const blockedMinor = deleteMinorCategoryInStore(store, "expense", "반려동물", "사료");
    expect(blockedMinor.ok).toBe(false);
    if (!blockedMinor.ok) {
      expect(blockedMinor.code).toBe("CATEGORY_IN_USE");
    }

    const blockedMajor = deleteMajorCategoryInStore(store, "expense", "반려동물");
    expect(blockedMajor.ok).toBe(false);

    // 이름 변경 시 연결 거래 자동 반영
    const renamedMinor = renameMinorCategoryInStore(store, "expense", "반려동물", "사료", "간식/사료");
    expect(renamedMinor.ok).toBe(true);
    if (!renamedMinor.ok) return;
    store = renamedMinor.data.store;
    expect(renamedMinor.data.affectedTransactions).toBe(1);
    expect(store.transactions[0].minorCategory).toBe("간식/사료");

    const renamedMajor = renameMajorCategoryInStore(store, "expense", "반려동물", "펫케어");
    expect(renamedMajor.ok).toBe(true);
    if (!renamedMajor.ok) return;
    store = renamedMajor.data.store;
    expect(store.transactions[0].majorCategory).toBe("펫케어");

    // 다른 범주로 이관 후 삭제
    const migratedDelete = deleteMajorCategoryInStore(store, "expense", "펫케어", {
      majorCategory: "기타지출",
      minorCategory: "기타",
    });
    expect(migratedDelete.ok).toBe(true);
    if (!migratedDelete.ok) return;
    store = migratedDelete.data.store;
    expect(migratedDelete.data.migratedCount).toBe(1);
    expect(store.transactions[0].majorCategory).toBe("기타지출");
    expect(store.categories.expense.some((g) => g.major === "펫케어")).toBe(false);
  });

  it("결제수단 추가·이름변경·이관삭제를 안전하게 처리한다", () => {
    let store = createInitialStore();
    const added = addPaymentMethodInStore(store, "지역화폐");
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    store = added.data;

    const txRes = createTransactionInStore(
      store,
      {
        type: "expense",
        year: 2026,
        month: 11,
        day: 21,
        majorCategory: "식비",
        minorCategory: "식료품",
        memo: "전통시장",
        amount: "20,000",
        paymentMethod: "지역화폐",
        expenseKind: "variable",
      },
      "pm-1",
    );
    expect(txRes.ok).toBe(true);
    if (!txRes.ok) return;
    store = txRes.data.store;

    expect(deletePaymentMethodInStore(store, "지역화폐").ok).toBe(false);

    const renamed = renamePaymentMethodInStore(store, "지역화폐", "서울페이");
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    store = renamed.data.store;
    expect(store.transactions[0].paymentMethod).toBe("서울페이");

    const deleted = deletePaymentMethodInStore(store, "서울페이", "현금");
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.data.migratedCount).toBe(1);
    expect(deleted.data.store.transactions[0].paymentMethod).toBe("현금");
  });
});

describe("스키마 마이그레이션", () => {
  it("구버전 또는 누락 필드가 있는 JSON 데이터를 안전하게 보정한다", () => {
    const legacyPayload = {
      transactions: [
        {
          type: "expense",
          y: 2026,
          m: 3,
          d: 15,
          major: "신규카테고리",
          minor: "세부항목",
          content: "",
          amount: "12,000",
          method: "특수카드",
          fixedVariable: "고정지출",
        },
      ],
    };

    const store = migrateLedgerStore(legacyPayload, new Date("2026-11-25T00:00:00Z"), () => "gen-1");
    expect(store.schemaVersion).toBe(1);
    expect(store.paymentMethods).toContain("특수카드");
    expect(store.categories.expense.some((g) => g.major === "신규카테고리")).toBe(true);
    expect(store.transactions[0]).toMatchObject({
      id: "gen-1",
      year: 2026,
      month: 3,
      day: 15,
      memo: DEFAULT_EMPTY_MEMO,
      amount: 12000,
      paymentMethod: "특수카드",
      expenseKind: "fixed",
    });
  });
});
