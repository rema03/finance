import AppKit
import JiminFinanceCore
import SwiftUI
import UniformTypeIdentifiers

private enum MigrationPrompt: Identifiable {
    case major(type: TransactionType, major: String, count: Int)
    case minor(type: TransactionType, major: String, minor: String, count: Int)
    case payment(name: String, count: Int)

    var id: String {
        switch self {
        case .major(let t, let m, _): return "major-\(t.rawValue)-\(m)"
        case .minor(let t, let m, let s, _): return "minor-\(t.rawValue)-\(m)-\(s)"
        case .payment(let n, _): return "pm-\(n)"
        }
    }
}

private enum RenamePrompt: Identifiable {
    case major(type: TransactionType, oldMajor: String)
    case minor(type: TransactionType, major: String, oldMinor: String)
    case payment(oldName: String)

    var id: String {
        switch self {
        case .major(let t, let m): return "rm-major-\(t.rawValue)-\(m)"
        case .minor(let t, let m, let s): return "rm-minor-\(t.rawValue)-\(m)-\(s)"
        case .payment(let n): return "rm-pm-\(n)"
        }
    }
}

struct ManagementView: View {
    @Bindable var vm: LedgerViewModel
    @State private var catType: TransactionType = .expense
    @State private var newMajorName = ""
    @State private var newMajorInitialMinor = ""
    @State private var minorDrafts: [String: String] = [:]
    @State private var newPaymentName = ""

    @State private var renamePrompt: RenamePrompt?
    @State private var renameDraft = ""

    @State private var migrationPrompt: MigrationPrompt?
    @State private var targetMajor = ""
    @State private var targetMinor = ""
    @State private var targetPayment = ""

    var body: some View {
        let store = vm.store
        let groups = store?.categories.groups(for: catType) ?? []
        let txs = store?.transactions ?? []

        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                // 범주 관리
                GroupBox {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            Picker("범주 유형", selection: $catType) {
                                Text("지출 범주").tag(TransactionType.expense)
                                Text("수입 범주").tag(TransactionType.income)
                            }
                            .pickerStyle(.segmented)
                            .frame(width: 220)

                            Spacer()

                            Text("이름 변경 시 연결 거래에 일괄 반영됩니다")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }

                        HStack(spacing: 8) {
                            TextField("새 대분류 이름 (예: 반려동물)", text: $newMajorName)
                                .textFieldStyle(.roundedBorder)
                            TextField("첫 소분류 (비우면 '기타')", text: $newMajorInitialMinor)
                                .textFieldStyle(.roundedBorder)
                            Button("대분류 추가") {
                                let major = newMajorName
                                let minor = newMajorInitialMinor.isEmpty ? nil : newMajorInitialMinor
                                newMajorName = ""
                                newMajorInitialMinor = ""
                                Task { await vm.addMajorCategory(type: catType, major: major, initialMinor: minor) }
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(newMajorName.trimmingCharacters(in: .whitespaces).isEmpty)
                        }

                        LazyVGrid(columns: [GridItem(.flexible(), alignment: .top), GridItem(.flexible(), alignment: .top)], spacing: 12) {
                            ForEach(groups) { group in
                                let majorCount = txs.filter { $0.type == catType && $0.majorCategory == group.major }.count
                                VStack(alignment: .leading, spacing: 8) {
                                    HStack {
                                        Text(group.major)
                                            .font(.subheadline.bold())
                                        Text("\(majorCount)건")
                                            .font(.caption2.monospacedDigit())
                                            .foregroundStyle(.secondary)
                                        Spacer()
                                        Button {
                                            renameDraft = group.major
                                            renamePrompt = .major(type: catType, oldMajor: group.major)
                                        } label: {
                                            Image(systemName: "pencil")
                                        }
                                        .buttonStyle(.borderless)

                                        Button(role: .destructive) {
                                            requestDeleteMajor(group.major, count: majorCount, groups: groups)
                                        } label: {
                                            Image(systemName: "trash")
                                        }
                                        .buttonStyle(.borderless)
                                    }

                                    Divider()

                                    ForEach(group.minors, id: \.self) { minor in
                                        let minorCount = txs.filter {
                                            $0.type == catType && $0.majorCategory == group.major && $0.minorCategory == minor
                                        }.count
                                        HStack {
                                            Text(minor).font(.caption)
                                            if minorCount > 0 {
                                                Text("\(minorCount)건")
                                                    .font(.caption2.monospacedDigit())
                                                    .foregroundStyle(.secondary)
                                            }
                                            Spacer()
                                            Button {
                                                renameDraft = minor
                                                renamePrompt = .minor(type: catType, major: group.major, oldMinor: minor)
                                            } label: {
                                                Image(systemName: "pencil").font(.caption2)
                                            }
                                            .buttonStyle(.borderless)

                                            Button(role: .destructive) {
                                                requestDeleteMinor(group.major, minor: minor, count: minorCount, groups: groups)
                                            } label: {
                                                Image(systemName: "xmark.circle").font(.caption2)
                                            }
                                            .buttonStyle(.borderless)
                                        }
                                    }

                                    HStack(spacing: 6) {
                                        TextField(
                                            "소분류 추가...",
                                            text: Binding(
                                                get: { minorDrafts[group.major] ?? "" },
                                                set: { minorDrafts[group.major] = $0 }
                                            )
                                        )
                                        .textFieldStyle(.roundedBorder)
                                        .controlSize(.small)

                                        Button("추가") {
                                            let val = (minorDrafts[group.major] ?? "").trimmingCharacters(in: .whitespaces)
                                            guard !val.isEmpty else { return }
                                            minorDrafts[group.major] = ""
                                            Task { await vm.addMinorCategory(type: catType, major: group.major, minor: val) }
                                        }
                                        .controlSize(.small)
                                    }
                                }
                                .padding(12)
                                .background(.quaternary.opacity(0.35), in: RoundedRectangle(cornerRadius: 12))
                            }
                        }
                    }
                    .padding(6)
                } label: {
                    Label("범주(카테고리) 관리", systemImage: "folder.badge.gearshape")
                        .font(.headline)
                }

                // 결제수단 관리
                GroupBox {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 8) {
                            TextField("새 결제수단 이름 (예: 애플페이, 지역화폐)", text: $newPaymentName)
                                .textFieldStyle(.roundedBorder)
                            Button("추가") {
                                let name = newPaymentName
                                newPaymentName = ""
                                Task { await vm.addPaymentMethod(name) }
                            }
                            .buttonStyle(.borderedProminent)
                            .disabled(newPaymentName.trimmingCharacters(in: .whitespaces).isEmpty)
                        }

                        if let methods = store?.paymentMethods {
                            LazyVGrid(columns: [GridItem(.adaptive(minimum: 180), spacing: 10)], spacing: 10) {
                                ForEach(methods, id: \.self) { method in
                                    let count = txs.filter { $0.type == .expense && $0.paymentMethod == method }.count
                                    HStack {
                                        Text(method).font(.subheadline.weight(.medium))
                                        Text("\(count)건").font(.caption2.monospacedDigit()).foregroundStyle(.secondary)
                                        Spacer()
                                        Button {
                                            renameDraft = method
                                            renamePrompt = .payment(oldName: method)
                                        } label: {
                                            Image(systemName: "pencil")
                                        }
                                        .buttonStyle(.borderless)

                                        Button(role: .destructive) {
                                            if count == 0 {
                                                Task { await vm.deletePaymentMethod(method, migrateTo: nil) }
                                            } else {
                                                targetPayment = methods.first(where: { $0 != method }) ?? ""
                                                migrationPrompt = .payment(name: method, count: count)
                                            }
                                        } label: {
                                            Image(systemName: "trash")
                                        }
                                        .buttonStyle(.borderless)
                                    }
                                    .padding(10)
                                    .background(.quaternary.opacity(0.35), in: RoundedRectangle(cornerRadius: 10))
                                }
                            }
                        }
                    }
                    .padding(6)
                } label: {
                    Label("결제수단(지출구분) 관리", systemImage: "creditcard")
                        .font(.headline)
                }
            }
            .padding(18)
        }
        .sheet(item: $renamePrompt) { prompt in
            VStack(alignment: .leading, spacing: 14) {
                Text("이름 변경").font(.headline)
                TextField("새 이름 입력", text: $renameDraft)
                    .textFieldStyle(.roundedBorder)
                HStack {
                    Spacer()
                    Button("취소") { renamePrompt = nil }
                    Button("변경 저장") {
                        let next = renameDraft
                        renamePrompt = nil
                        Task {
                            switch prompt {
                            case .major(let type, let oldMajor):
                                await vm.renameMajorCategory(type: type, oldMajor: oldMajor, newMajor: next)
                            case .minor(let type, let major, let oldMinor):
                                await vm.renameMinorCategory(type: type, major: major, oldMinor: oldMinor, newMinor: next)
                            case .payment(let oldName):
                                await vm.renamePaymentMethod(oldName: oldName, newName: next)
                            }
                        }
                    }
                    .buttonStyle(.borderedProminent)
                }
            }
            .padding(20)
            .frame(width: 340)
        }
        .sheet(item: $migrationPrompt) { prompt in
            migrationSheetView(prompt: prompt, store: store)
        }
    }

    private func requestDeleteMajor(_ major: String, count: Int, groups: [CategoryGroup]) {
        if count == 0 {
            Task { await vm.deleteMajorCategory(type: catType, major: major, migrateTo: nil) }
            return
        }
        let candidates = groups.filter { $0.major != major }
        targetMajor = candidates.first?.major ?? ""
        targetMinor = candidates.first?.minors.first ?? ""
        migrationPrompt = .major(type: catType, major: major, count: count)
    }

    private func requestDeleteMinor(_ major: String, minor: String, count: Int, groups: [CategoryGroup]) {
        if count == 0 {
            Task { await vm.deleteMinorCategory(type: catType, major: major, minor: minor, migrateTo: nil) }
            return
        }
        let candidates = groups.compactMap { grp -> CategoryGroup? in
            let minors = grp.major == major ? grp.minors.filter { $0 != minor } : grp.minors
            return minors.isEmpty ? nil : CategoryGroup(major: grp.major, minors: minors)
        }
        targetMajor = candidates.first?.major ?? ""
        targetMinor = candidates.first?.minors.first ?? ""
        migrationPrompt = .minor(type: catType, major: major, minor: minor, count: count)
    }

    @ViewBuilder
    private func migrationSheetView(prompt: MigrationPrompt, store: LedgerStore?) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("사용 중인 항목 이관 후 삭제").font(.headline)

            switch prompt {
            case .payment(let name, let count):
                Text("'\(name)' 결제수단은 \(count)건의 거래에서 사용 중입니다. 이관 대상 결제수단을 선택해 주세요.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Picker("이관 대상 결제수단", selection: $targetPayment) {
                    ForEach((store?.paymentMethods ?? []).filter { $0 != name }, id: \.self) { m in
                        Text(m).tag(m)
                    }
                }
            case .major(let type, let major, let count):
                let candidates = (store?.categories.groups(for: type) ?? []).filter { $0.major != major }
                Text("'\(major)' 대분류는 \(count)건의 거래에서 사용 중입니다. 이관 대상 범주를 선택해 주세요.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                categoryMigrationPickers(candidates: candidates)
            case .minor(let type, let major, let minor, let count):
                let candidates = (store?.categories.groups(for: type) ?? []).compactMap { grp -> CategoryGroup? in
                    let minors = grp.major == major ? grp.minors.filter { $0 != minor } : grp.minors
                    return minors.isEmpty ? nil : CategoryGroup(major: grp.major, minors: minors)
                }
                Text("'\(major) > \(minor)' 소분류는 \(count)건의 거래에서 사용 중입니다. 이관 대상 범주를 선택해 주세요.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                categoryMigrationPickers(candidates: candidates)
            }

            HStack {
                Spacer()
                Button("취소") { migrationPrompt = nil }
                Button("이관 후 삭제", role: .destructive) {
                    let p = prompt
                    let maj = targetMajor
                    let min = targetMinor
                    let pm = targetPayment
                    migrationPrompt = nil
                    Task {
                        switch p {
                        case .major(let type, let major, _):
                            await vm.deleteMajorCategory(
                                type: type,
                                major: major,
                                migrateTo: MigrateCategoryTarget(majorCategory: maj, minorCategory: min)
                            )
                        case .minor(let type, let major, let minor, _):
                            await vm.deleteMinorCategory(
                                type: type,
                                major: major,
                                minor: minor,
                                migrateTo: MigrateCategoryTarget(majorCategory: maj, minorCategory: min)
                            )
                        case .payment(let name, _):
                            await vm.deletePaymentMethod(name, migrateTo: pm)
                        }
                    }
                }
                .buttonStyle(.borderedProminent)
                .tint(.red)
            }
        }
        .padding(20)
        .frame(width: 400)
    }

    @ViewBuilder
    private func categoryMigrationPickers(candidates: [CategoryGroup]) -> some View {
        Picker("대상 대분류", selection: $targetMajor) {
            ForEach(candidates) { grp in
                Text(grp.major).tag(grp.major)
            }
        }
        .onChange(of: targetMajor) { _, next in
            targetMinor = candidates.first(where: { $0.major == next })?.minors.first ?? ""
        }

        let minors = candidates.first(where: { $0.major == targetMajor })?.minors ?? []
        Picker("대상 소분류", selection: $targetMinor) {
            ForEach(minors, id: \.self) { m in
                Text(m).tag(m)
            }
        }
    }
}

struct SettingsBackupView: View {
    @Bindable var vm: LedgerViewModel
    @State private var currentPassword = ""
    @State private var newPassword = ""
    @State private var confirmNewPassword = ""
    @State private var statusMessage: String?

    private var authMode: AuthMode {
        if case .authenticated(let mode) = vm.phase { return mode }
        return .file
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let statusMessage {
                    Text(statusMessage)
                        .font(.caption.weight(.medium))
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.accentColor.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                }

                // 백업 및 복원
                GroupBox {
                    VStack(alignment: .leading, spacing: 12) {
                        Text("현재 총 \(LedgerValidation.formatAmount(vm.store?.transactions.count ?? 0))건의 거래가 통합 SQLite 서버에 보관 중입니다.")
                            .font(.subheadline)
                        HStack(spacing: 10) {
                            Button {
                                exportJSONBackup()
                            } label: {
                                Label("JSON 백업 파일 저장", systemImage: "square.and.arrow.down")
                            }
                            .buttonStyle(.borderedProminent)

                            Button {
                                importJSONBackup()
                            } label: {
                                Label("JSON 파일에서 복원", systemImage: "square.and.arrow.up")
                            }
                        }
                        Text("복원 실행 전 서버의 현재 SQLite DB는 자동으로 백업 디렉토리에 보관됩니다.")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(6)
                } label: {
                    Label("데이터 백업 및 복원", systemImage: "externaldrive")
                        .font(.headline)
                }

                // 서버 연결 및 보안
                GroupBox {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("연결된 서버: \(vm.serverURLString)")
                                    .font(.subheadline.weight(.medium))
                                Text(authMode == .env ? "서버 환경변수(APP_PASSWORD) 모드" : "개인 설정 비밀번호 모드")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button("잠금 (로그아웃)") {
                                vm.logout()
                            }
                        }

                        if authMode == .file {
                            Divider()
                            Text("잠금 비밀번호 변경").font(.subheadline.bold())
                            HStack(spacing: 8) {
                                SecureField("현재 비밀번호", text: $currentPassword)
                                    .textFieldStyle(.roundedBorder)
                                SecureField("새 비밀번호 (4자 이상)", text: $newPassword)
                                    .textFieldStyle(.roundedBorder)
                                SecureField("새 비밀번호 확인", text: $confirmNewPassword)
                                    .textFieldStyle(.roundedBorder)
                                Button("변경") {
                                    changePassword()
                                }
                                .buttonStyle(.borderedProminent)
                            }
                        }
                    }
                    .padding(6)
                } label: {
                    Label("서버 연결 및 잠금 보안", systemImage: "lock.shield")
                        .font(.headline)
                }
            }
            .padding(18)
        }
    }

    private func exportJSONBackup() {
        Task {
            do {
                let data = try await vm.exportBackupData()
                let panel = NSSavePanel()
                panel.allowedContentTypes = [.json]
                let formatter = DateFormatter()
                formatter.dateFormat = "yyyy-MM-dd"
                panel.nameFieldStringValue = "jimin-finance-backup-\(formatter.string(from: Date())).json"
                if panel.runModal() == .OK, let url = panel.url {
                    try data.write(to: url, options: .atomic)
                    statusMessage = "JSON 백업 파일을 저장했습니다: \(url.lastPathComponent)"
                }
            } catch {
                vm.errorMessage = error.localizedDescription
            }
        }
    }

    private func importJSONBackup() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        guard panel.runModal() == .OK, let url = panel.url else { return }

        Task {
            do {
                let data = try Data(contentsOf: url)
                try await vm.importBackupData(data)
                statusMessage = "JSON 백업에서 가계부를 복원했습니다."
            } catch {
                vm.errorMessage = error.localizedDescription
            }
        }
    }

    private func changePassword() {
        statusMessage = nil
        guard newPassword.trimmingCharacters(in: .whitespaces).count >= 4 else {
            vm.errorMessage = "새 비밀번호는 4자 이상이어야 합니다."
            return
        }
        guard newPassword == confirmNewPassword else {
            vm.errorMessage = "새 비밀번호 확인이 일치하지 않습니다."
            return
        }
        let cur = currentPassword
        let next = newPassword
        Task {
            do {
                try await vm.changePassword(current: cur, new: next)
                currentPassword = ""
                newPassword = ""
                confirmNewPassword = ""
                statusMessage = "잠금 비밀번호가 변경되었습니다."
            } catch {
                vm.errorMessage = error.localizedDescription
            }
        }
    }
}
