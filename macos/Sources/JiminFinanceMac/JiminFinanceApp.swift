import AppKit
import JiminFinanceCore
import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApplication.shared.setActivationPolicy(.regular)
        NSApplication.shared.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        true
    }
}

@main
struct JiminFinanceApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var vm = LedgerViewModel()

    var body: some Scene {
        WindowGroup("지민 가계부") {
            RootContentView(vm: vm)
                .frame(minWidth: 980, minHeight: 640)
                .task {
                    await vm.connectAndCheckAuth()
                }
        }
        .defaultSize(width: 1180, height: 760)
        .commands {
            CommandGroup(after: .newItem) {
                Button("새 거래 기록") {
                    if case .authenticated = vm.phase {
                        vm.openCreateSheet()
                    }
                }
                .keyboardShortcut("n", modifiers: .command)

                Button("새로고침") {
                    if case .authenticated = vm.phase {
                        Task { await vm.refresh() }
                    }
                }
                .keyboardShortcut("r", modifiers: .command)

                Divider()

                ForEach(Array(AppSection.allCases.enumerated()), id: \.element.id) { index, section in
                    Button(section.title) {
                        vm.selectedSection = section
                    }
                    .keyboardShortcut(KeyEquivalent(Character("\(index + 1)")), modifiers: .command)
                }
            }
        }
    }
}

private struct RootContentView: View {
    @Bindable var vm: LedgerViewModel

    var body: some View {
        Group {
            switch vm.phase {
            case .checking:
                VStack(spacing: 12) {
                    ProgressView()
                        .controlSize(.large)
                    Text("서버에 연결하는 중...")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            case .disconnected, .setupRequired, .loginRequired:
                ConnectionAuthView(vm: vm)
            case .authenticated:
                MainSplitView(vm: vm)
            }
        }
    }
}
