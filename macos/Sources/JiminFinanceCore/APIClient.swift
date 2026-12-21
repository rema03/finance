import Foundation

public enum APIError: LocalizedError, Sendable {
    case invalidEndpoint
    case serverError(statusCode: Int, message: String, code: String?)
    case unauthorized(String)
    case decodingFailed(String)
    case networkFailure(String)

    public var errorDescription: String? {
        switch self {
        case .invalidEndpoint:
            return "올바르지 않은 서버 API 경로입니다."
        case .serverError(_, let message, _):
            return message
        case .unauthorized(let message):
            return message
        case .decodingFailed(let detail):
            return "서버 응답을 해석하지 못했습니다: \(detail)"
        case .networkFailure(let detail):
            return "서버에 연결할 수 없습니다: \(detail)"
        }
    }

    public var isUnauthorized: Bool {
        if case .unauthorized = self { return true }
        return false
    }

    public var errorCode: String? {
        if case .serverError(_, _, let code) = self { return code }
        return nil
    }
}

public actor APIClient {
    private var baseURL: URL
    private var token: String?
    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder

    public init(baseURL: URL, token: String? = nil, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.token = token
        self.session = session
        self.decoder = JSONDecoder()
        self.encoder = JSONEncoder()
    }

    public func configure(baseURL: URL, token: String?) {
        self.baseURL = baseURL
        self.token = token
    }

    public func setToken(_ token: String?) {
        self.token = token
    }

    public func currentBaseURL() -> URL {
        baseURL
    }

    private func buildRequest(path: String, method: String, bodyData: Data? = nil) throws -> URLRequest {
        guard let url = URL(string: path, relativeTo: baseURL) else {
            throw APIError.invalidEndpoint
        }
        var req = URLRequest(url: url)
        req.httpMethod = method
        req.timeoutInterval = 15
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        if let bodyData {
            req.httpBody = bodyData
            req.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        }
        if let token, !token.isEmpty {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        return req
    }

    private func performRaw(_ request: URLRequest) async throws -> Data {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw APIError.networkFailure(error.localizedDescription)
        }

        guard let http = response as? HTTPURLResponse else {
            throw APIError.networkFailure("HTTP 응답이 아닙니다.")
        }

        guard (200...299).contains(http.statusCode) else {
            let parsedErr = try? decoder.decode(APIErrorResponse.self, from: data)
            let message = parsedErr?.error ?? "서버 오류가 발생했습니다 (HTTP \(http.statusCode))."
            if http.statusCode == 401 {
                throw APIError.unauthorized(message)
            }
            throw APIError.serverError(statusCode: http.statusCode, message: message, code: parsedErr?.code)
        }

        return data
    }

    private func request<T: Decodable>(
        path: String,
        method: String = "GET"
    ) async throws -> T {
        let req = try buildRequest(path: path, method: method)
        let data = try await performRaw(req)
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decodingFailed(error.localizedDescription)
        }
    }

    private func request<T: Decodable, B: Encodable>(
        path: String,
        method: String,
        body: B
    ) async throws -> T {
        let encoded = try encoder.encode(body)
        let req = try buildRequest(path: path, method: method, bodyData: encoded)
        let data = try await performRaw(req)
        do {
            return try decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decodingFailed(error.localizedDescription)
        }
    }

    // MARK: - Health & Auth

    public func checkHealth() async throws -> HealthResponse {
        try await request(path: "/api/v1/health")
    }

    public func fetchAuthStatus() async throws -> AuthStatusResponse {
        try await request(path: "/api/v1/auth/status")
    }

    public func setupPassword(_ password: String) async throws -> AuthTokenResponse {
        struct Body: Encodable { let password: String }
        let res: AuthTokenResponse = try await request(
            path: "/api/v1/auth/setup",
            method: "POST",
            body: Body(password: password)
        )
        self.token = res.token
        return res
    }

    public func login(_ password: String) async throws -> AuthTokenResponse {
        struct Body: Encodable { let password: String }
        let res: AuthTokenResponse = try await request(
            path: "/api/v1/auth/login",
            method: "POST",
            body: Body(password: password)
        )
        self.token = res.token
        return res
    }

    public func changePassword(currentPassword: String, newPassword: String) async throws {
        struct Body: Encodable {
            let currentPassword: String
            let newPassword: String
        }
        struct OkResponse: Decodable { let ok: Bool }
        let _: OkResponse = try await request(
            path: "/api/v1/auth/password",
            method: "PATCH",
            body: Body(currentPassword: currentPassword, newPassword: newPassword)
        )
    }

    // MARK: - Ledger & Transactions

    public func fetchLedger() async throws -> LedgerStore {
        let res: LedgerResponse = try await request(path: "/api/v1/ledger")
        return res.store
    }

    public func createTransaction(_ input: TransactionInput) async throws -> TransactionMutationResponse {
        try await request(path: "/api/v1/transactions", method: "POST", body: input)
    }

    public func updateTransaction(id: String, input: TransactionInput) async throws -> TransactionMutationResponse {
        try await request(path: "/api/v1/transactions/\(id)", method: "PATCH", body: input)
    }

    public func deleteTransaction(id: String) async throws -> TransactionDeleteResponse {
        try await request(path: "/api/v1/transactions/\(id)", method: "DELETE")
    }

    // MARK: - Categories

    public func addMajorCategory(
        type: TransactionType,
        major: String,
        initialMinor: String?
    ) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let type: TransactionType
            let major: String
            let initialMinor: String?
        }
        return try await request(
            path: "/api/v1/categories/major",
            method: "POST",
            body: Body(type: type, major: major, initialMinor: initialMinor)
        )
    }

    public func addMinorCategory(
        type: TransactionType,
        major: String,
        minor: String
    ) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let type: TransactionType
            let major: String
            let minor: String
        }
        return try await request(
            path: "/api/v1/categories/minor",
            method: "POST",
            body: Body(type: type, major: major, minor: minor)
        )
    }

    public func renameMajorCategory(
        type: TransactionType,
        oldMajor: String,
        newMajor: String
    ) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let type: TransactionType
            let oldMajor: String
            let newMajor: String
        }
        return try await request(
            path: "/api/v1/categories/major",
            method: "PATCH",
            body: Body(type: type, oldMajor: oldMajor, newMajor: newMajor)
        )
    }

    public func renameMinorCategory(
        type: TransactionType,
        major: String,
        oldMinor: String,
        newMinor: String
    ) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let type: TransactionType
            let major: String
            let oldMinor: String
            let newMinor: String
        }
        return try await request(
            path: "/api/v1/categories/minor",
            method: "PATCH",
            body: Body(type: type, major: major, oldMinor: oldMinor, newMinor: newMinor)
        )
    }

    public func deleteMajorCategory(
        type: TransactionType,
        major: String,
        migrateTo: MigrateCategoryTarget?
    ) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let type: TransactionType
            let major: String
            let migrateTo: MigrateCategoryTarget?
        }
        return try await request(
            path: "/api/v1/categories/major",
            method: "DELETE",
            body: Body(type: type, major: major, migrateTo: migrateTo)
        )
    }

    public func deleteMinorCategory(
        type: TransactionType,
        major: String,
        minor: String,
        migrateTo: MigrateCategoryTarget?
    ) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let type: TransactionType
            let major: String
            let minor: String
            let migrateTo: MigrateCategoryTarget?
        }
        return try await request(
            path: "/api/v1/categories/minor",
            method: "DELETE",
            body: Body(type: type, major: major, minor: minor, migrateTo: migrateTo)
        )
    }

    // MARK: - Payment Methods

    public func addPaymentMethod(_ name: String) async throws -> StoreMutationResponse {
        struct Body: Encodable { let name: String }
        return try await request(path: "/api/v1/payment-methods", method: "POST", body: Body(name: name))
    }

    public func renamePaymentMethod(oldName: String, newName: String) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let oldName: String
            let newName: String
        }
        return try await request(
            path: "/api/v1/payment-methods",
            method: "PATCH",
            body: Body(oldName: oldName, newName: newName)
        )
    }

    public func deletePaymentMethod(_ name: String, migrateTo: String?) async throws -> StoreMutationResponse {
        struct Body: Encodable {
            let name: String
            let migrateTo: String?
        }
        return try await request(
            path: "/api/v1/payment-methods",
            method: "DELETE",
            body: Body(name: name, migrateTo: migrateTo)
        )
    }

    // MARK: - Backup

    public func exportBackupData() async throws -> Data {
        let req = try buildRequest(path: "/api/v1/backup/export", method: "GET")
        return try await performRaw(req)
    }

    public func importBackupRawJSON(_ jsonObjectData: Data) async throws -> BackupImportResponse {
        // Wrap arbitrary raw JSON object inside {"data": <raw>}
        var wrapped = Data("{\"data\":".utf8)
        wrapped.append(jsonObjectData)
        wrapped.append(Data("}".utf8))
        let req = try buildRequest(path: "/api/v1/backup/import", method: "POST", bodyData: wrapped)
        let data = try await performRaw(req)
        do {
            return try decoder.decode(BackupImportResponse.self, from: data)
        } catch {
            throw APIError.decodingFailed(error.localizedDescription)
        }
    }
}
