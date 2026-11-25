import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";
import { createTransactionInStore } from "@/domain/ledger-logic";
import {
  AtomicJsonLedgerRepository,
  migrateLedgerStore,
  writeJsonAtomic,
} from "./atomic-json-store";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "jimin-finance-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("AtomicJsonLedgerRepository", () => {
  it("초기화, 원자적 저장, 동시성 직렬화 및 임시 파일 정리까지 정확히 처리한다", async () => {
    const dir = await makeTempDir();
    const filePath = path.join(dir, "ledger.json");
    const repo = new AtomicJsonLedgerRepository(filePath);

    const initial = await repo.readStore();
    expect(initial.schemaVersion).toBe(1);
    expect(initial.paymentMethods).toContain("신용카드");
    expect(initial.transactions).toEqual([]);

    // 동시 다중 쓰기 시 데이터 유실이 없는지 검증
    await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        repo.mutateStore((store) => {
          const res = createTransactionInStore(
            store,
            {
              type: "expense",
              year: 2026,
              month: 11,
              day: idx + 1,
              majorCategory: "식비",
              minorCategory: "외식",
              memo: `동시성 테스트 ${idx + 1}`,
              amount: (idx + 1) * 1000,
              paymentMethod: "체크카드",
              expenseKind: "variable",
            },
            `tx-${idx + 1}`,
          );
          if (!res.ok) throw new Error(res.error);
          return { store: res.data.store, result: res.data.transaction };
        }),
      ),
    );

    const after = await repo.readStore();
    expect(after.transactions).toHaveLength(10);

    // 임시 파일(.tmp)이 남아있지 않아야 함
    const files = await fs.readdir(dir);
    expect(files.filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("백업 생성 및 레거시 스키마(y/m/d, 한국어 필드) 마이그레이션을 안전하게 처리한다", async () => {
    const dir = await makeTempDir();
    const filePath = path.join(dir, "ledger.json");
    const repo = new AtomicJsonLedgerRepository(filePath);

    await writeJsonAtomic(filePath, {
      transactions: [],
    });

    const legacyPayload = {
      transactions: [
        {
          type: "지출",
          y: 2026,
          m: 2,
          d: 28,
          major: "식비",
          minor: "배달",
          content: "",
          amount: "22,000",
          method: "지역카드",
          fixedOrVariable: "고정지출",
        },
        {
          type: "수입",
          y: 2026,
          m: 2,
          d: 15,
          major: "근로소득",
          minor: "급여",
          content: "보너스",
          amount: 500000,
        },
      ],
    };

    const imported = await repo.replaceStoreFromBackup(legacyPayload);
    expect(imported.backupPath).not.toBeNull();
    expect(imported.store.transactions).toHaveLength(2);
    expect(imported.store.paymentMethods).toContain("지역카드");

    const exp = imported.store.transactions.find((t) => t.type === "expense")!;
    expect(exp.memo).toBe("내용 없음");
    expect(exp.expenseKind).toBe("fixed");
    expect(exp.amount).toBe(22000);

    // 백업 파일이 실제 존재하는지 확인
    const backupStat = await fs.stat(imported.backupPath!);
    expect(backupStat.isFile()).toBe(true);

    // 잘못된 날짜 레거시 항목은 안전하게 걸러짐
    const migrated = migrateLedgerStore({
      transactions: [{ type: "expense", y: 2026, m: 2, d: 30, amount: 1000 }],
    });
    expect(migrated.transactions).toHaveLength(0);
  });
});
