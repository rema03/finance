import Foundation

public enum ValidationError: LocalizedError, Sendable {
    case invalidDate(String)
    case invalidAmount(String)
    case invalidURL(String)

    public var errorDescription: String? {
        switch self {
        case .invalidDate(let msg), .invalidAmount(let msg), .invalidURL(let msg):
            return msg
        }
    }
}

public enum LedgerValidation {
    public static let defaultEmptyMemo = "내용 없음"
    public static let minYear = 1900
    public static let maxYear = 2100

    public static func isLeapYear(_ year: Int) -> Bool {
        (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)
    }

    public static func daysInMonth(year: Int, month: Int) -> Int {
        guard (1...12).contains(month) else { return 0 }
        switch month {
        case 2: return isLeapYear(year) ? 29 : 28
        case 4, 6, 9, 11: return 30
        default: return 31
        }
    }

    public static func validateDate(year: Int, month: Int, day: Int) throws {
        guard (minYear...maxYear).contains(year) else {
            throw ValidationError.invalidDate("연도는 \(minYear)년부터 \(maxYear)년 사이여야 합니다.")
        }
        guard (1...12).contains(month) else {
            throw ValidationError.invalidDate("월은 1월부터 12월 사이여야 합니다.")
        }
        let maxDay = daysInMonth(year: year, month: month)
        guard (1...maxDay).contains(day) else {
            throw ValidationError.invalidDate("\(year)년 \(month)월의 날짜는 1일부터 \(maxDay)일 사이여야 합니다.")
        }
    }

    public static func parseAmount(_ raw: String) throws -> Int {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw ValidationError.invalidAmount("금액을 입력해 주세요.")
        }
        if trimmed.hasPrefix("-") {
            throw ValidationError.invalidAmount("금액은 0 이상의 정수여야 합니다.")
        }
        let cleaned = trimmed.replacingOccurrences(of: ",", with: "")
        guard cleaned.allSatisfy({ $0.isASCII && $0.isNumber }), let value = Int(cleaned), value >= 0 else {
            throw ValidationError.invalidAmount("금액은 0 이상의 정수(쉼표 포함 가능)만 입력할 수 있습니다.")
        }
        return value
    }

    public static func normalizeMemo(_ raw: String?) -> String {
        let trimmed = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? defaultEmptyMemo : trimmed
    }

    public static func formatAmount(_ amount: Int) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.locale = Locale(identifier: "ko_KR")
        return formatter.string(from: NSNumber(value: amount)) ?? "\(amount)"
    }

    public static func formatKRW(_ amount: Int) -> String {
        "\(formatAmount(amount))원"
    }

    public static func normalizeServerURL(_ raw: String) throws -> URL {
        var trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw ValidationError.invalidURL("서버 주소를 입력해 주세요.")
        }
        if !trimmed.lowercased().hasPrefix("http://") && !trimmed.lowercased().hasPrefix("https://") {
            trimmed = "http://\(trimmed)"
        }
        while trimmed.hasSuffix("/") {
            trimmed.removeLast()
        }
        guard let url = URL(string: trimmed), let host = url.host, !host.isEmpty else {
            throw ValidationError.invalidURL("올바른 서버 주소(예: http://127.0.0.1:8000 또는 https://finance.example.com)를 입력해 주세요.")
        }
        return url
    }
}

public enum LedgerAnalytics {
    public static func sortTransactions(_ list: [Transaction]) -> [Transaction] {
        list.sorted { a, b in
            if a.year != b.year { return a.year < b.year }
            if a.month != b.month { return a.month < b.month }
            if a.day != b.day { return a.day < b.day }
            if a.createdAt != b.createdAt { return a.createdAt < b.createdAt }
            return a.id < b.id
        }
    }

    public static func filterByMonth(_ list: [Transaction], year: Int, month: Int) -> [Transaction] {
        sortTransactions(list.filter { $0.year == year && $0.month == month })
    }

    public static func availableYears(from transactions: [Transaction], referenceYear: Int) -> [Int] {
        var set = Set<Int>([referenceYear - 2, referenceYear - 1, referenceYear, referenceYear + 1, referenceYear + 2])
        for tx in transactions {
            set.insert(tx.year)
        }
        return set.sorted(by: >)
    }

    public static func calculateMonthlySummary(_ transactions: [Transaction], year: Int, month: Int) -> MonthlySummary {
        let monthly = filterByMonth(transactions, year: year, month: month)
        var incomeTotal = 0
        var expenseTotal = 0
        var fixedExpenseTotal = 0
        var variableExpenseTotal = 0
        var incomeCount = 0
        var expenseCount = 0

        var expenseMajorMap: [String: (Int, Int)] = [:]
        var expenseMinorMap: [String: (String, String, Int, Int)] = [:]
        var paymentMethodMap: [String: (Int, Int)] = [:]
        var incomeMajorMap: [String: (Int, Int)] = [:]

        for tx in monthly {
            if tx.type == .income {
                incomeTotal += tx.amount
                incomeCount += 1
                let cur = incomeMajorMap[tx.majorCategory] ?? (0, 0)
                incomeMajorMap[tx.majorCategory] = (cur.0 + tx.amount, cur.1 + 1)
                continue
            }

            expenseTotal += tx.amount
            expenseCount += 1
            if tx.expenseKind == .fixed {
                fixedExpenseTotal += tx.amount
            } else {
                variableExpenseTotal += tx.amount
            }

            let mCur = expenseMajorMap[tx.majorCategory] ?? (0, 0)
            expenseMajorMap[tx.majorCategory] = (mCur.0 + tx.amount, mCur.1 + 1)

            let minorKey = "\(tx.majorCategory) > \(tx.minorCategory)"
            if let existing = expenseMinorMap[minorKey] {
                expenseMinorMap[minorKey] = (existing.0, existing.1, existing.2 + tx.amount, existing.3 + 1)
            } else {
                expenseMinorMap[minorKey] = (tx.majorCategory, tx.minorCategory, tx.amount, 1)
            }

            let pm = tx.paymentMethod ?? "미지정"
            let pmCur = paymentMethodMap[pm] ?? (0, 0)
            paymentMethodMap[pm] = (pmCur.0 + tx.amount, pmCur.1 + 1)
        }

        func toBreakdown(_ dict: [String: (Int, Int)], total: Int) -> [SummaryBreakdownItem] {
            dict.map { key, val in
                SummaryBreakdownItem(
                    label: key,
                    amount: val.0,
                    count: val.1,
                    ratio: total > 0 ? Double(val.0) / Double(total) : 0
                )
            }.sorted { a, b in
                if a.amount != b.amount { return a.amount > b.amount }
                return a.label.localizedCompare(b.label) == .orderedAscending
            }
        }

        let minorItems = expenseMinorMap.map { key, val in
            MinorSummaryBreakdownItem(
                label: key,
                majorCategory: val.0,
                minorCategory: val.1,
                amount: val.2,
                count: val.3,
                ratio: expenseTotal > 0 ? Double(val.2) / Double(expenseTotal) : 0
            )
        }.sorted { a, b in
            if a.amount != b.amount { return a.amount > b.amount }
            return a.label.localizedCompare(b.label) == .orderedAscending
        }

        return MonthlySummary(
            year: year,
            month: month,
            incomeTotal: incomeTotal,
            expenseTotal: expenseTotal,
            netBalance: incomeTotal - expenseTotal,
            fixedExpenseTotal: fixedExpenseTotal,
            variableExpenseTotal: variableExpenseTotal,
            transactionCount: monthly.count,
            incomeCount: incomeCount,
            expenseCount: expenseCount,
            expenseByMajor: toBreakdown(expenseMajorMap, total: expenseTotal),
            expenseByMinor: minorItems,
            expenseByPaymentMethod: toBreakdown(paymentMethodMap, total: expenseTotal),
            incomeByMajor: toBreakdown(incomeMajorMap, total: incomeTotal)
        )
    }

    public static func buildCalendarMonth(_ transactions: [Transaction], year: Int, month: Int) -> CalendarMonth {
        let daysCount = LedgerValidation.daysInMonth(year: year, month: month)
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        let firstDate = calendar.date(from: DateComponents(year: year, month: month, day: 1)) ?? Date()
        // Foundation weekday: Sun=1..Sat=7 -> Sun=0..Sat=6
        let firstWeekday = (calendar.component(.weekday, from: firstDate) - 1 + 7) % 7

        let monthly = filterByMonth(transactions, year: year, month: month)
        let grouped = Dictionary(grouping: monthly, by: { $0.day })

        var cells: [CalendarDayCell] = []
        var placeholderIdx = 0

        for idx in 0..<firstWeekday {
            cells.append(CalendarDayCell(isCurrentMonth: false, weekday: idx, placeholderIndex: placeholderIdx))
            placeholderIdx += 1
        }

        for day in 1...max(1, daysCount) {
            let dayTxs = grouped[day] ?? []
            var fixedExp = 0
            var variableExp = 0
            var income = 0
            for tx in dayTxs {
                if tx.type == .income {
                    income += tx.amount
                } else if tx.expenseKind == .fixed {
                    fixedExp += tx.amount
                } else {
                    variableExp += tx.amount
                }
            }
            let dateKey = String(format: "%04d-%02d-%02d", year, month, day)
            cells.append(
                CalendarDayCell(
                    isCurrentMonth: true,
                    day: day,
                    dateKey: dateKey,
                    weekday: (firstWeekday + day - 1) % 7,
                    fixedExpense: fixedExp,
                    variableExpense: variableExp,
                    expenseTotal: fixedExp + variableExp,
                    incomeTotal: income,
                    transactions: dayTxs
                )
            )
        }

        while cells.count % 7 != 0 {
            cells.append(
                CalendarDayCell(
                    isCurrentMonth: false,
                    weekday: cells.count % 7,
                    placeholderIndex: placeholderIdx
                )
            )
            placeholderIdx += 1
        }

        var weeks: [[CalendarDayCell]] = []
        var offset = 0
        while offset < cells.count {
            weeks.append(Array(cells[offset..<min(offset + 7, cells.count)]))
            offset += 7
        }

        return CalendarMonth(
            year: year,
            month: month,
            daysInMonth: daysCount,
            firstWeekday: firstWeekday,
            weeks: weeks
        )
    }
}
