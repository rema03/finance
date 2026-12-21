import JiminFinanceCore
import SwiftUI

struct DashboardTableView: View {
    @Bindable var vm: LedgerViewModel
    @State private var selectedTxID: JiminFinanceCore.Transaction.ID?

    private static let weekdays = ["일", "월", "화", "수", "목", "금", "토"]

    private func weekdayText(_ tx: JiminFinanceCore.Transaction) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        let date = cal.date(from: DateComponents(year: tx.year, month: tx.month, day: tx.day)) ?? Date()
        let idx = (cal.component(.weekday, from: date) - 1 + 7) % 7
        return Self.weekdays[idx]
    }

    var body: some View {
        let summary = vm.currentSummary

        VStack(spacing: 14) {
            // 요약 카드 3종
            HStack(spacing: 12) {
                SummaryCard(
                    title: "수입 합계",
                    amount: "+\(LedgerValidation.formatKRW(summary.incomeTotal))",
                    subtitle: "수입 \(summary.incomeCount)건",
                    color: .green
                )
                SummaryCard(
                    title: "지출 합계",
                    amount: "-\(LedgerValidation.formatKRW(summary.expenseTotal))",
                    subtitle: "고정 \(LedgerValidation.formatAmount(summary.fixedExpenseTotal)) · 변동 \(LedgerValidation.formatAmount(summary.variableExpenseTotal))",
                    color: .red
                )
                SummaryCard(
                    title: "순수지 (수입 - 지출)",
                    amount: "\(summary.netBalance > 0 ? "+" : "")\(LedgerValidation.formatKRW(summary.netBalance))",
                    subtitle: "전체 거래 \(summary.transactionCount)건",
                    color: summary.netBalance >= 0 ? .primary : .red
                )
            }

            // 필터 및 검색 바
            HStack(spacing: 10) {
                Picker("필터", selection: $vm.filter) {
                    ForEach(TransactionFilter.allCases) { f in
                        Text(f.rawValue).tag(f)
                    }
                }
                .pickerStyle(.segmented)
                .frame(maxWidth: 380)

                Spacer()

                HStack(spacing: 6) {
                    Image(systemName: "magnifyingglass")
                        .foregroundStyle(.secondary)
                    TextField("내용, 범주, 결제수단 검색...", text: $vm.searchText)
                        .textFieldStyle(.plain)
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(.quaternary.opacity(0.5), in: RoundedRectangle(cornerRadius: 8))
                .frame(width: 240)
            }

            // 거래 테이블 (행 더블클릭 수정 + 컨텍스트 메뉴)
            GroupBox {
                if vm.filteredTransactions.isEmpty {
                    VStack(spacing: 10) {
                        Text("\(vm.selectedYear)년 \(vm.selectedMonth)월 표시할 거래 내역이 없습니다.")
                            .font(.headline)
                            .foregroundStyle(.secondary)
                        Button("새 거래 기록하기") {
                            vm.openCreateSheet()
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    Table(vm.filteredTransactions, selection: $selectedTxID) {
                        TableColumn("날짜") { tx in
                            Text("\(tx.month).\(String(format: "%02d", tx.day)) (\(weekdayText(tx)))")
                                .monospacedDigit()
                        }
                        .width(min: 84, ideal: 96, max: 110)

                        TableColumn("구분") { tx in
                            if tx.type == .income {
                                Text("수입")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.green)
                            } else if tx.expenseKind == .fixed {
                                Text("고정지출")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.orange)
                            } else {
                                Text("변동지출")
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(.blue)
                            }
                        }
                        .width(min: 66, ideal: 76, max: 90)

                        TableColumn("범주") { tx in
                            Text("\(tx.majorCategory) > \(tx.minorCategory)")
                        }
                        .width(min: 140, ideal: 180)

                        TableColumn("내용") { tx in
                            Text(tx.memo)
                                .lineLimit(1)
                        }

                        TableColumn("결제수단") { tx in
                            Text(tx.type == .expense ? (tx.paymentMethod ?? "-") : "-")
                                .foregroundStyle(.secondary)
                        }
                        .width(min: 76, ideal: 96, max: 120)

                        TableColumn("금액") { tx in
                            Text("\(tx.type == .income ? "+" : "-")\(LedgerValidation.formatKRW(tx.amount))")
                                .monospacedDigit()
                                .fontWeight(.semibold)
                                .foregroundStyle(tx.type == .income ? .green : .primary)
                                .frame(maxWidth: .infinity, alignment: .trailing)
                        }
                        .width(min: 110, ideal: 130, max: 160)
                    }
                    .contextMenu(forSelectionType: JiminFinanceCore.Transaction.ID.self) { ids in
                        if let id = ids.first,
                           let tx = vm.filteredTransactions.first(where: { $0.id == id }) {
                            Button("수정") {
                                vm.openEditSheet(for: tx)
                            }
                            Divider()
                            Button("삭제", role: .destructive) {
                                Task { await vm.deleteTransaction(id: tx.id) }
                            }
                        }
                    } primaryAction: { ids in
                        if let id = ids.first,
                           let tx = vm.filteredTransactions.first(where: { $0.id == id }) {
                            vm.openEditSheet(for: tx)
                        }
                    }
                }
            } label: {
                HStack {
                    Text("\(vm.selectedYear)년 \(vm.selectedMonth)월 거래 내역 (\(vm.filteredTransactions.count)건)")
                        .font(.subheadline.weight(.semibold))
                    Spacer()
                    Text("행을 더블클릭하면 수정할 수 있습니다")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .padding(18)
    }
}

private struct SummaryCard: View {
    let title: String
    let amount: String
    let subtitle: String
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title)
                .font(.caption.weight(.semibold))
                .foregroundStyle(.secondary)
            Text(amount)
                .font(.title2.bold().monospacedDigit())
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
            Text(subtitle)
                .font(.caption2.monospacedDigit())
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.background, in: RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.primary.opacity(0.08), lineWidth: 1)
        )
    }
}
