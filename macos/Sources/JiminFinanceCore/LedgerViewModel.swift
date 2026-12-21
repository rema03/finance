import Foundation
import Observation

public enum AppSection: String, CaseIterable, Identifiable, Sendable {
    case dashboard
    case calendar
    case summary
    case management
    case settings

    public var id: String { rawValue }

    public var title: String {
        switch self {
        case .dashboard: return "월별 대시보드"
        case .calendar: return "소비달력"
        case .summary: return "월별 결산"
        case .management: return "범주 · 결제수단"
        case .settings: return "백업 · 설정"
        }
    }

    public var systemImage: String {
        switch self {
        case .dashboard: return "rectangle.grid.2x2"
        case .calendar: return "calendar"
        case .summary: return "chart.bar.xaxis"
        case .management: return "folder.badge.gearshape"
        case .settings: return "gearshape"
        }
    }
}

public enum TransactionFilter: String, CaseIterable, Identifiable, Sendable {
    case all = "전체"
    case expense = "지출"
    case income = "수입"
    case fixed = "고정지출"
    case variable = "변동지출"

    public var id: String { rawValue }
}

public enum ConnectionPhase: Equatable, Sendable {
    case checking
    case disconnected
    case setupRequired
    case loginRequired(AuthMode)
    case authenticated(AuthMode)
}

@MainActor
@Observable
public final class LedgerViewModel {
    public var serverURLString: String
    public var phase: ConnectionPhase = .checking
    public var store: LedgerStore?

    public var selectedSection: AppSection = .dashboard
    public var selectedYear: Int
    public var selectedMonth: Int
    public var selectedCalendarDay: Int

    public var filter: TransactionFilter = .all
    public var searchText: String = ""

    public var isBusy: Bool = false
    public var errorMessage: String?
    public var toastMessage: String?

    public var isShowingTransactionSheet: Bool = false
    public var editingTransaction: Transaction?
    public var sheetDefaultDay: Int

    private let api: APIClient

    public init() {
        let savedURL = KeychainStore.loadServerURL()
        self.serverURLString = savedURL
        let fallbackURL = URL(string: "http://127.0.0.1:8000")!
        let parsedURL = (try? LedgerValidation.normalizeServerURL(savedURL)) ?? fallbackURL
        self.api = APIClient(baseURL: parsedURL, token: KeychainStore.loadToken())

        let comps = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        let y = comps.year ?? 2026
        let m = comps.month ?? 1
        let d = comps.day ?? 1
        self.selectedYear = y
        self.selectedMonth = m
        self.selectedCalendarDay = d
        self.sheetDefaultDay = d
    }

    public var availableYears: [Int] {
        LedgerAnalytics.availableYears(
            from: store?.transactions ?? [],
            referenceYear: selectedYear
        )
    }

    public var currentMonthTransactions: [Transaction] {
        LedgerAnalytics.filterByMonth(store?.transactions ?? [], year: selectedYear, month: selectedMonth)
    }

    public var filteredTransactions: [Transaction] {
        let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return currentMonthTransactions.filter { tx in
            switch filter {
            case .all: break
            case .income: if tx.type != .income { return false }
            case .expense: if tx.type != .expense { return false }
            case .fixed: if !(tx.type == .expense && tx.expenseKind == .fixed) { return false }
            case .variable: if !(tx.type == .expense && tx.expenseKind == .variable) { return false }
            }
            if query.isEmpty { return true }
            let hay = [tx.memo, tx.majorCategory, tx.minorCategory, tx.paymentMethod ?? "", "\(tx.day)"]
                .joined(separator: " ")
                .lowercased()
            return hay.contains(query)
        }
    }

    public var currentSummary: MonthlySummary {
        LedgerAnalytics.calculateMonthlySummary(
            store?.transactions ?? [],
            year: selectedYear,
            month: selectedMonth
        )
    }

    public var currentCalendar: CalendarMonth {
        LedgerAnalytics.buildCalendarMonth(
            store?.transactions ?? [],
            year: selectedYear,
            month: selectedMonth
        )
    }

    public func showToast(_ message: String) {
        toastMessage = message
        Task {
            try? await Task.sleep(for: .seconds(3))
            if self.toastMessage == message {
                self.toastMessage = nil
            }
        }
    }

    public func goToPreviousMonth() {
        if selectedMonth == 1 {
            selectedYear -= 1
            selectedMonth = 12
        } else {
            selectedMonth -= 1
        }
        selectedCalendarDay = 1
    }

    public func goToNextMonth() {
        if selectedMonth == 12 {
            selectedYear += 1
            selectedMonth = 1
        } else {
            selectedMonth += 1
        }
        selectedCalendarDay = 1
    }

    public func goToToday() {
        let comps = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        selectedYear = comps.year ?? selectedYear
        selectedMonth = comps.month ?? selectedMonth
        selectedCalendarDay = comps.day ?? 1
    }

    public func openCreateSheet(day: Int? = nil) {
        editingTransaction = nil
        let maxDay = LedgerValidation.daysInMonth(year: selectedYear, month: selectedMonth)
        let today = Calendar.current.dateComponents([.year, .month, .day], from: Date())
        let fallback = (today.year == selectedYear && today.month == selectedMonth) ? (today.day ?? 1) : 1
        sheetDefaultDay = min(day ?? fallback, max(1, maxDay))
        isShowingTransactionSheet = true
    }

    public func openEditSheet(for tx: Transaction) {
        editingTransaction = tx
        sheetDefaultDay = tx.day
        isShowingTransactionSheet = true
    }

    // MARK: - Connection & Auth

    public func connectAndCheckAuth() async {
        errorMessage = nil
        isBusy = true
        defer { isBusy = false }

        do {
            let url = try LedgerValidation.normalizeServerURL(serverURLString)
            serverURLString = url.absoluteString
            KeychainStore.saveServerURL(url.absoluteString)
            await api.configure(baseURL: url, token: KeychainStore.loadToken())

            _ = try await api.checkHealth()
            let status = try await api.fetchAuthStatus()
            if status.mode == .setupRequired {
                store = nil
                phase = .setupRequired
            } else if status.authenticated {
                let loaded = try await api.fetchLedger()
                store = loaded
                phase = .authenticated(status.mode)
            } else {
                store = nil
                phase = .loginRequired(status.mode)
            }
        } catch {
            store = nil
            phase = .disconnected
            errorMessage = error.localizedDescription
        }
    }

    public func setupPassword(_ password: String) async {
        errorMessage = nil
        isBusy = true
        defer { isBusy = false }
        do {
            let res = try await api.setupPassword(password)
            KeychainStore.saveToken(res.token)
            let loaded = try await api.fetchLedger()
            store = loaded
            phase = .authenticated(.file)
            showToast("초기 잠금 비밀번호를 설정했습니다.")
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func login(password: String) async {
        errorMessage = nil
        isBusy = true
        defer { isBusy = false }
        do {
            let res = try await api.login(password)
            KeychainStore.saveToken(res.token)
            let status = try await api.fetchAuthStatus()
            let loaded = try await api.fetchLedger()
            store = loaded
            phase = .authenticated(status.mode)
            showToast("로그인되었습니다.")
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func logout() {
        KeychainStore.deleteToken()
        Task { await api.setToken(nil) }
        store = nil
        if case .authenticated(let mode) = phase {
            phase = .loginRequired(mode)
        } else {
            phase = .disconnected
        }
    }

    public func refresh() async {
        errorMessage = nil
        isBusy = true
        defer { isBusy = false }
        do {
            let loaded = try await api.fetchLedger()
            store = loaded
            showToast("최신 내역을 동기화했습니다.")
        } catch let err as APIError where err.isUnauthorized {
            logout()
            errorMessage = err.localizedDescription
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    public func changePassword(current: String, new: String) async throws {
        try await api.changePassword(currentPassword: current, newPassword: new)
        showToast("잠금 비밀번호를 변경했습니다.")
    }

    // MARK: - Transactions

    public func saveTransaction(_ input: TransactionInput, editingId: String?) async throws {
        if let editingId {
            let res = try await api.updateTransaction(id: editingId, input: input)
            store = res.store
            selectedYear = res.transaction.year
            selectedMonth = res.transaction.month
            showToast("거래 내역을 수정했습니다.")
        } else {
            let res = try await api.createTransaction(input)
            store = res.store
            selectedYear = res.transaction.year
            selectedMonth = res.transaction.month
            showToast("새 거래를 기록했습니다.")
        }
    }

    public func deleteTransaction(id: String) async {
        errorMessage = nil
        do {
            let res = try await api.deleteTransaction(id: id)
            store = res.store
            showToast("거래를 삭제했습니다.")
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: - Categories & Payment Methods

    public func addMajorCategory(type: TransactionType, major: String, initialMinor: String?) async {
        await performStoreMutation("새 대분류를 추가했습니다.") {
            try await self.api.addMajorCategory(type: type, major: major, initialMinor: initialMinor)
        }
    }

    public func addMinorCategory(type: TransactionType, major: String, minor: String) async {
        await performStoreMutation("새 소분류를 추가했습니다.") {
            try await self.api.addMinorCategory(type: type, major: major, minor: minor)
        }
    }

    public func renameMajorCategory(type: TransactionType, oldMajor: String, newMajor: String) async {
        await performStoreMutation("대분류 이름을 변경했습니다.") {
            try await self.api.renameMajorCategory(type: type, oldMajor: oldMajor, newMajor: newMajor)
        }
    }

    public func renameMinorCategory(
        type: TransactionType,
        major: String,
        oldMinor: String,
        newMinor: String
    ) async {
        await performStoreMutation("소분류 이름을 변경했습니다.") {
            try await self.api.renameMinorCategory(type: type, major: major, oldMinor: oldMinor, newMinor: newMinor)
        }
    }

    public func deleteMajorCategory(
        type: TransactionType,
        major: String,
        migrateTo: MigrateCategoryTarget?
    ) async {
        await performStoreMutation("대분류를 삭제했습니다.") {
            try await self.api.deleteMajorCategory(type: type, major: major, migrateTo: migrateTo)
        }
    }

    public func deleteMinorCategory(
        type: TransactionType,
        major: String,
        minor: String,
        migrateTo: MigrateCategoryTarget?
    ) async {
        await performStoreMutation("소분류를 삭제했습니다.") {
            try await self.api.deleteMinorCategory(type: type, major: major, minor: minor, migrateTo: migrateTo)
        }
    }

    public func addPaymentMethod(_ name: String) async {
        await performStoreMutation("새 결제수단을 추가했습니다.") {
            try await self.api.addPaymentMethod(name)
        }
    }

    public func renamePaymentMethod(oldName: String, newName: String) async {
        await performStoreMutation("결제수단 이름을 변경했습니다.") {
            try await self.api.renamePaymentMethod(oldName: oldName, newName: newName)
        }
    }

    public func deletePaymentMethod(_ name: String, migrateTo: String?) async {
        await performStoreMutation("결제수단을 삭제했습니다.") {
            try await self.api.deletePaymentMethod(name, migrateTo: migrateTo)
        }
    }

    private func performStoreMutation(
        _ successMessage: String,
        action: () async throws -> StoreMutationResponse
    ) async {
        errorMessage = nil
        do {
            let res = try await action()
            store = res.store
            let suffix = res.affectedTransactions > 0 ? " (거래 \(res.affectedTransactions)건 반영)" : ""
            showToast(successMessage + suffix)
        } catch let err as APIError where err.isUnauthorized {
            logout()
            errorMessage = err.localizedDescription
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    // MARK: - Backup

    public func exportBackupData() async throws -> Data {
        try await api.exportBackupData()
    }

    public func importBackupData(_ rawData: Data) async throws {
        let res = try await api.importBackupRawJSON(rawData)
        store = res.store
        showToast(
            res.backupCreated
                ? "서버 DB를 먼저 백업한 뒤 JSON 복원을 완료했습니다."
                : "JSON 복원을 완료했습니다."
        )
    }
}
