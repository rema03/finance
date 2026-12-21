import Foundation

public enum TransactionType: String, Codable, Sendable, CaseIterable, Identifiable {
    case income
    case expense

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .income: return "수입"
        case .expense: return "지출"
        }
    }
}

public enum ExpenseKind: String, Codable, Sendable, CaseIterable, Identifiable {
    case fixed
    case variable

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .fixed: return "고정지출"
        case .variable: return "변동지출"
        }
    }
}

public struct Transaction: Codable, Sendable, Identifiable, Hashable {
    public let id: String
    public let type: TransactionType
    public let year: Int
    public let month: Int
    public let day: Int
    public let majorCategory: String
    public let minorCategory: String
    public let memo: String
    public let amount: Int
    public let paymentMethod: String?
    public let expenseKind: ExpenseKind?
    public let createdAt: String
    public let updatedAt: String

    public init(
        id: String,
        type: TransactionType,
        year: Int,
        month: Int,
        day: Int,
        majorCategory: String,
        minorCategory: String,
        memo: String,
        amount: Int,
        paymentMethod: String? = nil,
        expenseKind: ExpenseKind? = nil,
        createdAt: String,
        updatedAt: String
    ) {
        self.id = id
        self.type = type
        self.year = year
        self.month = month
        self.day = day
        self.majorCategory = majorCategory
        self.minorCategory = minorCategory
        self.memo = memo
        self.amount = amount
        self.paymentMethod = paymentMethod
        self.expenseKind = expenseKind
        self.createdAt = createdAt
        self.updatedAt = updatedAt
    }
}

public struct TransactionInput: Codable, Sendable {
    public let type: TransactionType
    public let year: Int
    public let month: Int
    public let day: Int
    public let majorCategory: String
    public let minorCategory: String
    public let memo: String?
    public let amount: Int
    public let paymentMethod: String?
    public let expenseKind: ExpenseKind?

    public init(
        type: TransactionType,
        year: Int,
        month: Int,
        day: Int,
        majorCategory: String,
        minorCategory: String,
        memo: String?,
        amount: Int,
        paymentMethod: String?,
        expenseKind: ExpenseKind?
    ) {
        self.type = type
        self.year = year
        self.month = month
        self.day = day
        self.majorCategory = majorCategory
        self.minorCategory = minorCategory
        self.memo = memo
        self.amount = amount
        self.paymentMethod = paymentMethod
        self.expenseKind = expenseKind
    }
}

public struct CategoryGroup: Codable, Sendable, Identifiable, Hashable {
    public var id: String { major }
    public let major: String
    public let minors: [String]

    public init(major: String, minors: [String]) {
        self.major = major
        self.minors = minors
    }
}

public struct CategoryTree: Codable, Sendable, Hashable {
    public let income: [CategoryGroup]
    public let expense: [CategoryGroup]

    public init(income: [CategoryGroup], expense: [CategoryGroup]) {
        self.income = income
        self.expense = expense
    }

    public func groups(for type: TransactionType) -> [CategoryGroup] {
        type == .income ? income : expense
    }
}

public struct LedgerStore: Codable, Sendable, Hashable {
    public let schemaVersion: Int
    public let updatedAt: String
    public let categories: CategoryTree
    public let paymentMethods: [String]
    public let transactions: [Transaction]

    public init(
        schemaVersion: Int = 1,
        updatedAt: String,
        categories: CategoryTree,
        paymentMethods: [String],
        transactions: [Transaction]
    ) {
        self.schemaVersion = schemaVersion
        self.updatedAt = updatedAt
        self.categories = categories
        self.paymentMethods = paymentMethods
        self.transactions = transactions
    }
}

public struct SummaryBreakdownItem: Codable, Sendable, Identifiable, Hashable {
    public var id: String { label }
    public let label: String
    public let amount: Int
    public let count: Int
    public let ratio: Double

    public init(label: String, amount: Int, count: Int, ratio: Double) {
        self.label = label
        self.amount = amount
        self.count = count
        self.ratio = ratio
    }
}

public struct MinorSummaryBreakdownItem: Codable, Sendable, Identifiable, Hashable {
    public var id: String { label }
    public let label: String
    public let majorCategory: String
    public let minorCategory: String
    public let amount: Int
    public let count: Int
    public let ratio: Double

    public init(
        label: String,
        majorCategory: String,
        minorCategory: String,
        amount: Int,
        count: Int,
        ratio: Double
    ) {
        self.label = label
        self.majorCategory = majorCategory
        self.minorCategory = minorCategory
        self.amount = amount
        self.count = count
        self.ratio = ratio
    }
}

public struct MonthlySummary: Codable, Sendable, Hashable {
    public let year: Int
    public let month: Int
    public let incomeTotal: Int
    public let expenseTotal: Int
    public let netBalance: Int
    public let fixedExpenseTotal: Int
    public let variableExpenseTotal: Int
    public let transactionCount: Int
    public let incomeCount: Int
    public let expenseCount: Int
    public let expenseByMajor: [SummaryBreakdownItem]
    public let expenseByMinor: [MinorSummaryBreakdownItem]
    public let expenseByPaymentMethod: [SummaryBreakdownItem]
    public let incomeByMajor: [SummaryBreakdownItem]
}

public struct CalendarDayCell: Codable, Sendable, Identifiable, Hashable {
    public var id: String { dateKey ?? "empty-\(weekday)-\(placeholderIndex)" }
    public let isCurrentMonth: Bool
    public let day: Int?
    public let dateKey: String?
    public let weekday: Int
    public let fixedExpense: Int
    public let variableExpense: Int
    public let expenseTotal: Int
    public let incomeTotal: Int
    public let transactions: [Transaction]
    public let placeholderIndex: Int

    public init(
        isCurrentMonth: Bool,
        day: Int? = nil,
        dateKey: String? = nil,
        weekday: Int,
        fixedExpense: Int = 0,
        variableExpense: Int = 0,
        expenseTotal: Int = 0,
        incomeTotal: Int = 0,
        transactions: [Transaction] = [],
        placeholderIndex: Int = 0
    ) {
        self.isCurrentMonth = isCurrentMonth
        self.day = day
        self.dateKey = dateKey
        self.weekday = weekday
        self.fixedExpense = fixedExpense
        self.variableExpense = variableExpense
        self.expenseTotal = expenseTotal
        self.incomeTotal = incomeTotal
        self.transactions = transactions
        self.placeholderIndex = placeholderIndex
    }

    enum CodingKeys: String, CodingKey {
        case isCurrentMonth, day, dateKey, weekday
        case fixedExpense, variableExpense, expenseTotal, incomeTotal, transactions
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.isCurrentMonth = try c.decode(Bool.self, forKey: .isCurrentMonth)
        self.day = try c.decodeIfPresent(Int.self, forKey: .day)
        self.dateKey = try c.decodeIfPresent(String.self, forKey: .dateKey)
        self.weekday = try c.decode(Int.self, forKey: .weekday)
        self.fixedExpense = try c.decodeIfPresent(Int.self, forKey: .fixedExpense) ?? 0
        self.variableExpense = try c.decodeIfPresent(Int.self, forKey: .variableExpense) ?? 0
        self.expenseTotal = try c.decodeIfPresent(Int.self, forKey: .expenseTotal) ?? 0
        self.incomeTotal = try c.decodeIfPresent(Int.self, forKey: .incomeTotal) ?? 0
        self.transactions = try c.decodeIfPresent([Transaction].self, forKey: .transactions) ?? []
        self.placeholderIndex = 0
    }
}

public struct CalendarMonth: Codable, Sendable, Hashable {
    public let year: Int
    public let month: Int
    public let daysInMonth: Int
    public let firstWeekday: Int
    public let weeks: [[CalendarDayCell]]
}

public enum AuthMode: String, Codable, Sendable {
    case env
    case file
    case setupRequired = "setup_required"
}

public struct AuthStatusResponse: Codable, Sendable {
    public let authenticated: Bool
    public let mode: AuthMode
}

public struct AuthTokenResponse: Codable, Sendable {
    public let authenticated: Bool
    public let token: String
    public let expiresAt: String
}

public struct HealthResponse: Codable, Sendable {
    public let ok: Bool
    public let service: String
    public let timestamp: String
}

public struct LedgerResponse: Codable, Sendable {
    public let store: LedgerStore
}

public struct TransactionMutationResponse: Codable, Sendable {
    public let transaction: Transaction
    public let store: LedgerStore
}

public struct TransactionDeleteResponse: Codable, Sendable {
    public let deleted: Transaction
    public let store: LedgerStore
}

public struct StoreMutationResponse: Codable, Sendable {
    public let store: LedgerStore
    public let affectedTransactions: Int
}

public struct BackupImportResponse: Codable, Sendable {
    public let store: LedgerStore
    public let backupCreated: Bool
}

public struct APIErrorResponse: Codable, Sendable {
    public let error: String
    public let code: String?
}

public struct MigrateCategoryTarget: Codable, Sendable {
    public let majorCategory: String
    public let minorCategory: String

    public init(majorCategory: String, minorCategory: String) {
        self.majorCategory = majorCategory
        self.minorCategory = minorCategory
    }
}
