import JiminFinanceCore
import SwiftUI

struct SummaryReportView: View {
    @Bindable var vm: LedgerViewModel

    var body: some View {
        let summary = vm.currentSummary
        let fixedRatio = summary.expenseTotal > 0 ? Double(summary.fixedExpenseTotal) / Double(summary.expenseTotal) : 0
        let variableRatio = summary.expenseTotal > 0 ? max(0, 1.0 - fixedRatio) : 0

        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // 월별 종합 카드
                GroupBox {
                    VStack(alignment: .leading, spacing: 12) {
                        HStack(spacing: 12) {
                            MetricTile(title: "총 수입", value: "+\(LedgerValidation.formatKRW(summary.incomeTotal))", color: .green)
                            MetricTile(title: "총 지출", value: "-\(LedgerValidation.formatKRW(summary.expenseTotal))", color: .red)
                            MetricTile(
                                title: "순수지",
                                value: "\(summary.netBalance > 0 ? "+" : "")\(LedgerValidation.formatKRW(summary.netBalance))",
                                color: summary.netBalance >= 0 ? .primary : .red
                            )
                        }

                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text("고정지출 \(LedgerValidation.formatKRW(summary.fixedExpenseTotal)) (\(String(format: "%.1f%%", fixedRatio * 100)))")
                                    .foregroundStyle(.orange)
                                Spacer()
                                Text("변동지출 \(LedgerValidation.formatKRW(summary.variableExpenseTotal)) (\(String(format: "%.1f%%", variableRatio * 100)))")
                                    .foregroundStyle(.blue)
                            }
                            .font(.caption.weight(.semibold).monospacedDigit())

                            GeometryReader { geo in
                                HStack(spacing: 0) {
                                    Rectangle()
                                        .fill(Color.orange)
                                        .frame(width: geo.size.width * fixedRatio)
                                    Rectangle()
                                        .fill(Color.blue)
                                        .frame(width: geo.size.width * variableRatio)
                                }
                            }
                            .frame(height: 10)
                            .background(Color.secondary.opacity(0.15))
                            .clipShape(Capsule())
                        }
                    }
                    .padding(6)
                } label: {
                    Text("\(vm.selectedYear)년 \(vm.selectedMonth)월 결산 요약 (총 \(summary.transactionCount)건)")
                        .font(.headline)
                }

                // 2열 집계 그리드
                LazyVGrid(columns: [GridItem(.flexible(), alignment: .top), GridItem(.flexible(), alignment: .top)], spacing: 14) {
                    BreakdownCard(
                        title: "지출 대분류별 합계",
                        items: summary.expenseByMajor,
                        barColor: .primary,
                        emptyText: "지출 내역이 없습니다."
                    )
                    BreakdownCard(
                        title: "결제수단(지출구분)별 합계",
                        items: summary.expenseByPaymentMethod,
                        barColor: .blue,
                        emptyText: "결제수단별 지출이 없습니다."
                    )
                    BreakdownCard(
                        title: "지출 소분류별 합계 (대분류 > 소분류)",
                        items: summary.expenseByMinor.map {
                            SummaryBreakdownItem(label: $0.label, amount: $0.amount, count: $0.count, ratio: $0.ratio)
                        },
                        barColor: .red,
                        emptyText: "소분류 지출 내역이 없습니다."
                    )
                    BreakdownCard(
                        title: "수입 대분류별 합계",
                        items: summary.incomeByMajor,
                        barColor: .green,
                        emptyText: "수입 내역이 없습니다."
                    )
                }
            }
            .padding(18)
        }
    }
}

private struct MetricTile: View {
    let title: String
    let value: String
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(value)
                .font(.title3.bold().monospacedDigit())
                .foregroundStyle(color)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.quaternary.opacity(0.4), in: RoundedRectangle(cornerRadius: 10))
    }
}

private struct BreakdownCard: View {
    let title: String
    let items: [SummaryBreakdownItem]
    let barColor: Color
    let emptyText: String

    var body: some View {
        GroupBox(title) {
            if items.isEmpty {
                Text(emptyText)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 20)
            } else {
                VStack(spacing: 10) {
                    ForEach(items) { item in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text("\(item.label) (\(item.count)건)")
                                    .font(.caption.weight(.medium))
                                    .lineLimit(1)
                                Spacer()
                                Text("\(LedgerValidation.formatKRW(item.amount)) · \(String(format: "%.1f%%", item.ratio * 100))")
                                    .font(.caption.bold().monospacedDigit())
                            }
                            ProgressView(value: min(max(item.ratio, 0), 1))
                                .tint(barColor)
                        }
                    }
                }
                .padding(.vertical, 4)
            }
        }
    }
}
