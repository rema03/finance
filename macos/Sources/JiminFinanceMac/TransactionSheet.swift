import JiminFinanceCore
import SwiftUI

struct TransactionSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var vm: LedgerViewModel
    let categories: CategoryTree
    let paymentMethods: [String]
    let editing: JiminFinanceCore.Transaction?
    let defaultYear: Int
    let defaultMonth: Int
    let defaultDay: Int

    @State private var type: TransactionType = .expense
    @State private var selectedDate: Date = Date()
    @State private var majorCategory: String = ""
    @State private var minorCategory: String = ""
    @State private var memo: String = ""
    @State private var amountText: String = ""
    @State private var paymentMethod: String = ""
    @State private var expenseKind: ExpenseKind = .variable
    @State private var localError: String?
    @State private var isSaving: Bool = false
    @State private var confirmDelete: Bool = false

    private var groups: [CategoryGroup] {
        categories.groups(for: type)
    }

    private var currentMinors: [String] {
        groups.first(where: { $0.major == majorCategory })?.minors ?? groups.first?.minors ?? []
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                Text(editing == nil ? "새 거래 기록" : "거래 내역 수정")
                    .font(.headline)
                Spacer()
                Button("닫기") { dismiss() }
                    .keyboardShortcut(.cancelAction)
            }

            Picker("거래 유형", selection: $type) {
                Text("지출").tag(TransactionType.expense)
                Text("수입").tag(TransactionType.income)
            }
            .pickerStyle(.segmented)
            .onChange(of: type) { _, nextType in
                let nextGroups = categories.groups(for: nextType)
                majorCategory = nextGroups.first?.major ?? ""
                minorCategory = nextGroups.first?.minors.first ?? ""
                if nextType == .expense && paymentMethod.isEmpty {
                    paymentMethod = paymentMethods.first ?? ""
                }
            }

            Form {
                DatePicker("날짜", selection: $selectedDate, displayedComponents: .date)

                HStack {
                    TextField("금액 (예: 15,000)", text: $amountText)
                        .multilineTextAlignment(.trailing)
                        .monospacedDigit()
                        .onChange(of: amountText) { _, newValue in
                            let digits = newValue.filter { $0.isASCII && $0.isNumber }
                            if let num = Int(digits) {
                                let formatted = LedgerValidation.formatAmount(num)
                                if formatted != newValue {
                                    amountText = formatted
                                }
                            } else if digits.isEmpty && !newValue.isEmpty {
                                amountText = ""
                            }
                        }
                    Text("원").foregroundStyle(.secondary)
                }

                HStack(spacing: 6) {
                    ForEach([(1000, "+1천"), (5000, "+5천"), (10000, "+1만"), (50000, "+5만")], id: \.0) { delta, label in
                        Button(label) {
                            let cur = (try? LedgerValidation.parseAmount(amountText)) ?? 0
                            amountText = LedgerValidation.formatAmount(cur + delta)
                        }
                        .controlSize(.small)
                    }
                    Spacer()
                    if !amountText.isEmpty {
                        Button("지우기") { amountText = "" }
                            .controlSize(.small)
                            .buttonStyle(.borderless)
                    }
                }

                Picker("대분류", selection: $majorCategory) {
                    ForEach(groups) { grp in
                        Text(grp.major).tag(grp.major)
                    }
                }
                .onChange(of: majorCategory) { _, nextMajor in
                    let minors = groups.first(where: { $0.major == nextMajor })?.minors ?? []
                    if !minors.contains(minorCategory) {
                        minorCategory = minors.first ?? ""
                    }
                }

                Picker("소분류", selection: $minorCategory) {
                    ForEach(currentMinors, id: \.self) { m in
                        Text(m).tag(m)
                    }
                }

                if type == .expense {
                    Picker("지출 성격", selection: $expenseKind) {
                        Text("변동지출").tag(ExpenseKind.variable)
                        Text("고정지출").tag(ExpenseKind.fixed)
                    }
                    .pickerStyle(.segmented)

                    Picker("결제수단", selection: $paymentMethod) {
                        ForEach(paymentMethods, id: \.self) { pm in
                            Text(pm).tag(pm)
                        }
                    }
                }

                TextField("내용 (비우면 '내용 없음')", text: $memo)
            }
            .formStyle(.grouped)

            if let localError {
                Text(localError)
                    .font(.caption)
                    .foregroundStyle(.red)
            }

            HStack {
                if let editing {
                    Button(role: .destructive) {
                        if !confirmDelete {
                            confirmDelete = true
                            return
                        }
                        isSaving = true
                        Task {
                            await vm.deleteTransaction(id: editing.id)
                            isSaving = false
                            dismiss()
                        }
                    } label: {
                        Text(confirmDelete ? "정말 삭제" : "삭제")
                    }
                    .disabled(isSaving)
                }

                Spacer()

                Button("취소") { dismiss() }
                Button(editing == nil ? "기록 추가" : "수정 저장") {
                    save()
                }
                .buttonStyle(.borderedProminent)
                .keyboardShortcut(.defaultAction)
                .disabled(isSaving)
            }
        }
        .padding(20)
        .frame(width: 460)
        .onAppear { populateInitialState() }
    }

    private func populateInitialState() {
        let cal = Calendar.current
        if let editing {
            type = editing.type
            selectedDate = cal.date(from: DateComponents(year: editing.year, month: editing.month, day: editing.day)) ?? Date()
            majorCategory = editing.majorCategory
            minorCategory = editing.minorCategory
            memo = editing.memo == LedgerValidation.defaultEmptyMemo ? "" : editing.memo
            amountText = LedgerValidation.formatAmount(editing.amount)
            paymentMethod = editing.paymentMethod ?? paymentMethods.first ?? ""
            expenseKind = editing.expenseKind ?? .variable
        } else {
            type = .expense
            selectedDate = cal.date(from: DateComponents(year: defaultYear, month: defaultMonth, day: defaultDay)) ?? Date()
            let first = categories.expense.first
            majorCategory = first?.major ?? ""
            minorCategory = first?.minors.first ?? ""
            memo = ""
            amountText = ""
            paymentMethod = paymentMethods.first ?? ""
            expenseKind = .variable
        }
    }

    private func save() {
        localError = nil
        do {
            let amount = try LedgerValidation.parseAmount(amountText)
            let comps = Calendar.current.dateComponents([.year, .month, .day], from: selectedDate)
            let y = comps.year ?? defaultYear
            let m = comps.month ?? defaultMonth
            let d = comps.day ?? defaultDay
            try LedgerValidation.validateDate(year: y, month: m, day: d)

            let resolvedMajor = groups.first(where: { $0.major == majorCategory })?.major ?? majorCategory
            let resolvedMinor = currentMinors.contains(minorCategory) ? minorCategory : (currentMinors.first ?? minorCategory)

            let input = TransactionInput(
                type: type,
                year: y,
                month: m,
                day: d,
                majorCategory: resolvedMajor,
                minorCategory: resolvedMinor,
                memo: memo,
                amount: amount,
                paymentMethod: type == .expense ? paymentMethod : nil,
                expenseKind: type == .expense ? expenseKind : nil
            )

            isSaving = true
            Task {
                do {
                    try await vm.saveTransaction(input, editingId: editing?.id)
                    isSaving = false
                    dismiss()
                } catch {
                    localError = error.localizedDescription
                    isSaving = false
                }
            }
        } catch {
            localError = error.localizedDescription
        }
    }
}
