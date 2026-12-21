// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "JiminFinanceMac",
    defaultLocalization: "ko",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .library(
            name: "JiminFinanceCore",
            targets: ["JiminFinanceCore"]
        ),
        .executable(
            name: "JiminFinanceMac",
            targets: ["JiminFinanceMac"]
        ),
    ],
    targets: [
        .target(
            name: "JiminFinanceCore",
            path: "Sources/JiminFinanceCore"
        ),
        .executableTarget(
            name: "JiminFinanceMac",
            dependencies: ["JiminFinanceCore"],
            path: "Sources/JiminFinanceMac"
        ),
        .testTarget(
            name: "JiminFinanceCoreTests",
            dependencies: ["JiminFinanceCore"],
            path: "Tests/JiminFinanceCoreTests"
        ),
    ]
)
