import JiminFinanceCore
import SwiftUI

struct ConnectionAuthView: View {
    @Bindable var vm: LedgerViewModel
    @State private var password = ""
    @State private var confirmPassword = ""

    private var isSetup: Bool {
        vm.phase == .setupRequired
    }

    private var isDisconnected: Bool {
        vm.phase == .disconnected
    }

    var body: some View {
        ZStack {
            Color(nsColor: .windowBackgroundColor).ignoresSafeArea()

            VStack(alignment: .leading, spacing: 20) {
                HStack(spacing: 12) {
                    ZStack {
                        RoundedRectangle(cornerRadius: 14)
                            .fill(Color.primary)
                            .frame(width: 44, height: 44)
                        Image(systemName: isSetup ? "checkmark.shield.fill" : "lock.fill")
                            .foregroundStyle(Color(nsColor: .windowBackgroundColor))
                            .font(.system(size: 18, weight: .semibold))
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text("PRIVATE PERSONAL LEDGER")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.secondary)
                        Text("지민 가계부 (macOS)")
                            .font(.title2.bold())
                    }
                }

                Divider()

                VStack(alignment: .leading, spacing: 8) {
                    Text("서버 주소 (AWS Lightsail 또는 로컬)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.secondary)
                    HStack(spacing: 8) {
                        TextField("http://127.0.0.1:8000", text: $vm.serverURLString)
                            .textFieldStyle(.roundedBorder)
                            .onSubmit {
                                Task { await vm.connectAndCheckAuth() }
                            }
                        Button("연결 확인") {
                            Task { await vm.connectAndCheckAuth() }
                        }
                        .disabled(vm.isBusy)
                    }
                }

                if !isDisconnected {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(isSetup ? "초기 잠금 비밀번호 설정" : "잠금 해제")
                            .font(.headline)

                        Text(
                            isSetup
                                ? "서버에 처음 연결되었습니다. 웹(Windows Chrome · iPhone/iPad Safari)과 macOS 앱이 함께 사용할 비밀번호를 설정해 주세요."
                                : "서버에 보관된 개인 가계부를 열려면 잠금 비밀번호를 입력해 주세요."
                        )
                        .font(.caption)
                        .foregroundStyle(.secondary)

                        SecureField(isSetup ? "새 비밀번호 (4자 이상)" : "비밀번호 입력", text: $password)
                            .textFieldStyle(.roundedBorder)
                            .onSubmit { submitAuth() }

                        if isSetup {
                            SecureField("비밀번호 확인", text: $confirmPassword)
                                .textFieldStyle(.roundedBorder)
                                .onSubmit { submitAuth() }
                        }

                        Button(action: submitAuth) {
                            HStack {
                                Spacer()
                                if vm.isBusy {
                                    ProgressView().controlSize(.small)
                                }
                                Text(isSetup ? "비밀번호 설정하고 시작하기" : "가계부 열기")
                                    .fontWeight(.semibold)
                                Spacer()
                            }
                            .padding(.vertical, 6)
                        }
                        .buttonStyle(.borderedProminent)
                        .disabled(vm.isBusy)
                    }
                }

                if let error = vm.errorMessage {
                    Text(error)
                        .font(.caption)
                        .foregroundStyle(.red)
                        .padding(10)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.red.opacity(0.08), in: RoundedRectangle(cornerRadius: 10))
                }

                Text("로그인 토큰은 macOS Keychain에 안전하게 저장됩니다.")
                    .font(.caption2)
                    .foregroundStyle(.tertiary)
            }
            .padding(28)
            .frame(width: 440)
            .background(.background, in: RoundedRectangle(cornerRadius: 20))
            .overlay(
                RoundedRectangle(cornerRadius: 20)
                    .stroke(Color.primary.opacity(0.08), lineWidth: 1)
            )
            .shadow(color: .black.opacity(0.08), radius: 24, y: 8)
        }
    }

    private func submitAuth() {
        vm.errorMessage = nil
        if isSetup {
            guard password.trimmingCharacters(in: .whitespacesAndNewlines).count >= 4 else {
                vm.errorMessage = "비밀번호는 4자 이상으로 입력해 주세요."
                return
            }
            guard password == confirmPassword else {
                vm.errorMessage = "입력한 두 비밀번호가 일치하지 않습니다."
                return
            }
            let pw = password
            Task { await vm.setupPassword(pw) }
        } else {
            guard !password.isEmpty else {
                vm.errorMessage = "비밀번호를 입력해 주세요."
                return
            }
            let pw = password
            Task { await vm.login(password: pw) }
        }
    }
}
