import Foundation
import XCTest
@testable import JiminFinanceCore

final class CoreLogicTests: XCTestCase {
    func testLeapYearAndDateValidation() throws {
        XCTAssertTrue(LedgerValidation.isLeapYear(2024))
        XCTAssertTrue(LedgerValidation.isLeapYear(2000))
        XCTAssertFalse(LedgerValidation.isLeapYear(1900))
        XCTAssertFalse(LedgerValidation.isLeapYear(2026))

        XCTAssertEqual(LedgerValidation.daysInMonth(year: 2024, month: 2), 29)
        XCTAssertEqual(LedgerValidation.daysInMonth(year: 2026, month: 2), 28)
        XCTAssertEqual(LedgerValidation.daysInMonth(year: 2026, month: 4), 30)

        XCTAssertNoThrow(try LedgerValidation.validateDate(year: 2024, month: 2, day: 29))
        XCTAssertThrowsError(try LedgerValidation.validateDate(year: 2026, month: 2, day: 29))
        XCTAssertThrowsError(try LedgerValidation.validateDate(year: 2026, month: 4, day: 31))
    }

    func testAmountParsingAndURLNormalization() throws {
        XCTAssertEqual(try LedgerValidation.parseAmount("0"), 0)
        XCTAssertEqual(try LedgerValidation.parseAmount("1,250,000"), 1_250_000)
        XCTAssertThrowsError(try LedgerValidation.parseAmount("-500"))
        XCTAssertThrowsError(try LedgerValidation.parseAmount("12.5"))
        XCTAssertThrowsError(try LedgerValidation.parseAmount("abc"))

        XCTAssertEqual(LedgerValidation.normalizeMemo("   "), "내용 없음")
        XCTAssertEqual(LedgerValidation.normalizeMemo(" 점심 "), "점심")

        let url1 = try LedgerValidation.normalizeServerURL("127.0.0.1:8000/")
        XCTAssertEqual(url1.absoluteString, "http://127.0.0.1:8000")

        let url2 = try LedgerValidation.normalizeServerURL("https://finance.example.com///")
        XCTAssertEqual(url2.absoluteString, "https://finance.example.com")
    }

    func testDTOJsonDecodingAndAnalytics() throws {
        let json = """
        {
          "schemaVersion": 1,
          "updatedAt": "2026-12-21T00:00:00Z",
          "categories": {
            "income": [{"major": "근로소득", "minors": ["급여"]}],
            "expense": [{"major": "식비", "minors": ["외식", "카페/간식"]}, {"major": "주거/통신", "minors": ["월세/관리비"]}]
          },
          "paymentMethods": ["신용카드", "계좌이체"],
          "transactions": [
            {
              "id": "t1",
              "type": "income",
              "year": 2026,
              "month": 10,
              "day": 25,
              "majorCategory": "근로소득",
              "minorCategory": "급여",
              "memo": "월급",
              "amount": 3000000,
              "paymentMethod": null,
              "expenseKind": null,
              "createdAt": "2026-10-25T09:00:00Z",
              "updatedAt": "2026-10-25T09:00:00Z"
            },
            {
              "id": "t2",
              "type": "expense",
              "year": 2026,
              "month": 10,
              "day": 1,
              "majorCategory": "주거/통신",
              "minorCategory": "월세/관리비",
              "memo": "월세",
              "amount": 650000,
              "paymentMethod": "계좌이체",
              "expenseKind": "fixed",
              "createdAt": "2026-10-01T09:00:00Z",
              "updatedAt": "2026-10-01T09:00:00Z"
            },
            {
              "id": "t3",
              "type": "expense",
              "year": 2026,
              "month": 10,
              "day": 1,
              "majorCategory": "식비",
              "minorCategory": "카페/간식",
              "memo": "커피",
              "amount": 4500,
              "paymentMethod": "신용카드",
              "expenseKind": "variable",
              "createdAt": "2026-10-01T10:00:00Z",
              "updatedAt": "2026-10-01T10:00:00Z"
            }
          ]
        }
        """

        let store = try JSONDecoder().decode(LedgerStore.self, from: Data(json.utf8))
        XCTAssertEqual(store.transactions.count, 3)

        let summary = LedgerAnalytics.calculateMonthlySummary(store.transactions, year: 2026, month: 10)
        XCTAssertEqual(summary.incomeTotal, 3_000_000)
        XCTAssertEqual(summary.expenseTotal, 654_500)
        XCTAssertEqual(summary.netBalance, 2_345_500)
        XCTAssertEqual(summary.fixedExpenseTotal, 650_000)
        XCTAssertEqual(summary.variableExpenseTotal, 4_500)
        XCTAssertEqual(summary.expenseByMajor.first?.label, "주거/통신")
        XCTAssertEqual(summary.expenseByMinor.first?.label, "주거/통신 > 월세/관리비")

        let calendar = LedgerAnalytics.buildCalendarMonth(store.transactions, year: 2026, month: 10)
        XCTAssertEqual(calendar.firstWeekday, 4)
        XCTAssertEqual(calendar.daysInMonth, 31)
        XCTAssertEqual(calendar.weeks[0][4].day, 1)
        XCTAssertEqual(calendar.weeks[0][4].expenseTotal, 654_500)
    }
}
