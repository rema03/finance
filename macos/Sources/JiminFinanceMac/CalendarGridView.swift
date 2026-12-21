import JiminFinanceCore
import SwiftUI

struct CalendarGridView: View {
    @Bindable var vm: LedgerViewModel

    private static let weekdays = ["일", "월", "화", "수", "목", "금", "토"]

    private func compactMoney(_ amount: Int) -> String {
        if amount >= 100_000 {
            let man = Double(amount) / 10_000.0
            if man.rounded() == man {
                return "\(Int(man))만"
            }
            return String(format: "%.1f만", man)
        }
        return LedgerValidation.formatAmount(amount)
    }

    var body: some View {
        let calMonth = vm.currentCalendar
        let selectedCell = calMonth.weeks
            .flatMap { $0 }
            .first(where: { $0.isCurrentMonth && $0.day == vm.selectedCalendarDay })

        HSplitView {
            // 좌측: 일요일 시작 7열 달력
            VStack(spacing: 10) {
                HStack {
                    Text("\(vm.selectedYear)년 \(vm.selectedMonth)월 소비달력")
                        .font(.headline)
                    Spacer()
                    HStack(spacing: 12) {
                        Label("고정", systemImage: "circle.fill").foregroundStyle(.orange)
                        Label("변동", systemImage: "circle.fill").foregroundStyle(.blue)
                        Label("수입", systemImage: "circle.fill").foregroundStyle(.green)
                    }
                    .font(.caption2)
                }

                // 요일 헤더
                HStack(spacing: 4) {
                    ForEach(0..<7, id: \.self) { idx in
                        Text(Self.weekdays[idx])
                            .font(.caption.weight(.bold))
                            .foregroundStyle(idx == 0 ? .red : idx == 6 ? .blue : .secondary)
                            .frame(maxWidth: .infinity)
                    }
                }

                ScrollView {
                    VStack(spacing: 4) {
                        ForEach(Array(calMonth.weeks.enumerated()), id: \.offset) { _, week in
                            HStack(spacing: 4) {
                                ForEach(week) { cell in
                                    CalendarCellButton(
                                        cell: cell,
                                        isSelected: cell.isCurrentMonth && cell.day == vm.selectedCalendarDay,
                                        compactMoney: compactMoney
                                    ) {
                                        if let day = cell.day {
                                            vm.selectedCalendarDay = day
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .padding(16)
            .frame(minWidth: 500)

            // 우측: 선택 일자 상세 인스펙터
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("선택한 날짜 상세")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Text("\(vm.selectedYear)년 \(vm.selectedMonth)월 \(vm.selectedCalendarDay)일")
                            .font(.headline.monospacedDigit())
                    }
                    Spacer()
                    Button {
                        vm.openCreateSheet(day: vm.selectedCalendarDay)
                    } label: {
                        Label("추가", systemImage: "plus")
                    }
                    .buttonStyle(.borderedProminent)
                    .controlSize(.small)
                }

                if let cell = selectedCell {
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        DayStatChip(title: "고정지출", value: LedgerValidation.formatKRW(cell.fixedExpense), color: .orange)
                        DayStatChip(title: "변동지출", value: LedgerValidation.formatKRW(cell.variableExpense), color: .blue)
                        DayStatChip(title: "일 지출 합계", value: LedgerValidation.formatKRW(cell.expenseTotal), color: .primary)
                        DayStatChip(title: "일 수입 합계", value: LedgerValidation.formatKRW(cell.incomeTotal), color: .green)
                    }

                    Divider()

                    if cell.transactions.isEmpty {
                        VStack {
                            Spacer()
                            Text("이 날짜에는 기록된 내역이 없습니다.")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                            Spacer()
                        }
                        .frame(maxWidth: .infinity)
                    } else {
                        List(cell.transactions) { tx in
                            Button {
                                vm.openEditSheet(for: tx)
                            } label: {
                                HStack {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(tx.memo)
                                            .font(.subheadline.weight(.semibold))
                                            .lineLimit(1)
                                        Text("\(tx.majorCategory) > \(tx.minorCategory)" + (tx.paymentMethod.map { " · \($0)" } ?? ""))
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                    Spacer()
                                    Text("\(tx.type == .income ? "+" : "-")\(LedgerValidation.formatKRW(tx.amount))")
                                        .font(.subheadline.bold().monospacedDigit())
                                        .foregroundStyle(tx.type == .income ? .green : .primary)
                                }
                                .padding(.vertical, 2)
                            }
                            .buttonStyle(.plain)
                        }
                        .listStyle(.inset)
                    }
                }
            }
            .padding(16)
            .frame(minWidth: 280, idealWidth: 320, maxWidth: 400)
        }
    }
}

private struct CalendarCellButton: View {
    let cell: CalendarDayCell
    let isSelected: Bool
    let compactMoney: (Int) -> String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 3) {
                if cell.isCurrentMonth, let day = cell.day {
                    HStack {
                        Text("\(day)")
                            .font(.caption.weight(.bold).monospacedDigit())
                            .foregroundStyle(cell.weekday == 0 ? .red : cell.weekday == 6 ? .blue : .primary)
                        Spacer()
                        if cell.incomeTotal > 0 {
                            Circle().fill(.green).frame(width: 6, height: 6)
                        }
                    }

                    Spacer(minLength: 2)

                    if cell.fixedExpense > 0 {
                        Text("고 \(compactMoney(cell.fixedExpense))")
                            .font(.system(size: 10).monospacedDigit())
                            .foregroundStyle(.orange)
                            .lineLimit(1)
                    }
                    if cell.variableExpense > 0 {
                        Text("변 \(compactMoney(cell.variableExpense))")
                            .font(.system(size: 10).monospacedDigit())
                            .foregroundStyle(.blue)
                            .lineLimit(1)
                    }
                    if cell.expenseTotal > 0 {
                        Text("합 \(compactMoney(cell.expenseTotal))")
                            .font(.system(size: 10, weight: .bold).monospacedDigit())
                            .foregroundStyle(.primary)
                            .lineLimit(1)
                    }
                }
            }
            .padding(6)
            .frame(maxWidth: .infinity, minHeight: 78, alignment: .topLeading)
            .background(
                cell.isCurrentMonth
                    ? (isSelected ? Color.accentColor.opacity(0.14) : Color(nsColor: .controlBackgroundColor))
                    : Color.secondary.opacity(0.05),
                in: RoundedRectangle(cornerRadius: 8)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(isSelected ? Color.accentColor : Color.primary.opacity(0.08), lineWidth: isSelected ? 1.5 : 1)
            )
        }
        .buttonStyle(.plain)
        .disabled(!cell.isCurrentMonth)
    }
}

private struct DayStatChip: View {
    let title: String
    let value: String
    let color: Color

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.caption2)
                .foregroundStyle(.secondary)
            Text(value)
                .font(.caption.bold().monospacedDigit())
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .padding(8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.quaternary.opacity(0.45), in: RoundedRectangle(cornerRadius: 8))
    }
}
