import JiminFinanceCore
import SwiftUI

struct MainSplitView: View {
    @Bindable var vm: LedgerViewModel

    private var showsYearMonthControls: Bool {
        switch vm.selectedSection {
        case .dashboard, .calendar, .summary: return true
        case .management, .settings: return false
        }
    }

    var body: some View {
        NavigationSplitView {
            List(selection: Binding(
                get: { vm.selectedSection },
                set: { if let v = $0 { vm.selectedSection = v } }
            )) {
                Section("메뉴") {
                    ForEach(AppSection.allCases) { section in
                        Label(section.title, systemImage: section.systemImage)
                            .tag(section)
                    }
                }
            }
            .listStyle(.sidebar)
            .navigationSplitViewColumnWidth(min: 200, ideal: 220, max: 260)
            .safeAreaInset(edge: .bottom) {
                VStack(alignment: .leading, spacing: 4) {
                    Divider()
                    Text("서버 동기화 연결됨")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(.secondary)
                    Text(vm.serverURLString)
                        .font(.caption2)
                        .foregroundStyle(.tertiary)
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Text("누적 거래 \(LedgerValidation.formatAmount(vm.store?.transactions.count ?? 0))건")
                        .font(.caption2.monospacedDigit())
                        .foregroundStyle(.secondary)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 10)
            }
        } detail: {
            ZStack(alignment: .bottomTrailing) {
                VStack(spacing: 0) {
                    if let error = vm.errorMessage {
                        HStack {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .foregroundStyle(.red)
                            Text(error)
                                .font(.caption)
                            Spacer()
                            Button("닫기") { vm.errorMessage = nil }
                                .buttonStyle(.borderless)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                        .background(Color.red.opacity(0.1))
                    }

                    Group {
                        switch vm.selectedSection {
                        case .dashboard:
                            DashboardTableView(vm: vm)
                        case .calendar:
                            CalendarGridView(vm: vm)
                        case .summary:
                            SummaryReportView(vm: vm)
                        case .management:
                            ManagementView(vm: vm)
                        case .settings:
                            SettingsBackupView(vm: vm)
                        }
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }

                if let toast = vm.toastMessage {
                    Text(toast)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 9)
                        .background(Color.black.opacity(0.84), in: Capsule())
                        .padding(18)
                        .transition(.opacity.combined(with: .move(edge: .bottom)))
                }
            }
            .navigationTitle(vm.selectedSection.title)
            .toolbar {
                if showsYearMonthControls {
                    ToolbarItemGroup(placement: .navigation) {
                        Button(action: vm.goToPreviousMonth) {
                            Image(systemName: "chevron.left")
                        }
                        .help("이전 달")

                        Picker("연도", selection: $vm.selectedYear) {
                            ForEach(vm.availableYears, id: \.self) { y in
                                Text("\(y)년").tag(y)
                            }
                        }
                        .frame(width: 92)

                        Picker("월", selection: $vm.selectedMonth) {
                            ForEach(1...12, id: \.self) { m in
                                Text("\(m)월").tag(m)
                            }
                        }
                        .frame(width: 74)

                        Button(action: vm.goToNextMonth) {
                            Image(systemName: "chevron.right")
                        }
                        .help("다음 달")

                        Button("이번 달", action: vm.goToToday)
                    }
                }

                ToolbarItemGroup(placement: .primaryAction) {
                    Button {
                        Task { await vm.refresh() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .help("새로고침 (⌘R)")
                    .disabled(vm.isBusy)

                    Button {
                        vm.openCreateSheet()
                    } label: {
                        Label("새 거래", systemImage: "plus")
                    }
                    .buttonStyle(.borderedProminent)
                    .help("새 거래 기록 (⌘N)")
                }
            }
        }
        .sheet(isPresented: $vm.isShowingTransactionSheet) {
            if let store = vm.store {
                TransactionSheet(
                    vm: vm,
                    categories: store.categories,
                    paymentMethods: store.paymentMethods,
                    editing: vm.editingTransaction,
                    defaultYear: vm.selectedYear,
                    defaultMonth: vm.selectedMonth,
                    defaultDay: vm.sheetDefaultDay
                )
            }
        }
    }
}
