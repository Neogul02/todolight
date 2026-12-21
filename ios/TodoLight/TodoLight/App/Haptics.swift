import CoreHaptics
import UIKit

/// 손끝의 대답 — 동작마다 다른 결의 진동을 준다.
///
/// 할 일을 하나씩 쳐내는 맛은 화면보다 손에서 먼저 온다. 체크는 "톡—퐁" 두 박자,
/// 컬럼의 마지막 할 일은 올라가는 세 박자, 지우기는 둔탁한 한 번, 넘기기는 미끄러지는 결.
/// 모든 동작이 같은 "틱"이면 손이 아무것도 구분하지 못한다.
///
/// - **세기의 위계를 지킨다.** 가장 센 건 "다 끝냈다"(마지막 하나) 한 가지뿐이다.
///   체크가 그다음, 나머지는 그보다 약하다. 모든 게 세면 아무것도 세지 않다.
/// - Core Haptics로 패턴을 직접 그린다. `UIImpactFeedbackGenerator`는 한 번 치는 것밖에 못 해서
///   "두 박자"·"올라가는 결"을 만들 수 없다. 기기가 Core Haptics를 못 쓰면 그걸로 떨어진다.
/// - 시스템 설정의 "시스템 햅틱"을 끄면 iOS가 알아서 막는다 — 여기서 따로 끄지 않는다.
/// - 엔진은 처음 칠 때 켜고, 잠잠하면 iOS가 알아서 내린다(`isAutoShutdownEnabled`).
///   첫 체크가 늦지 않도록 보드가 뜰 때 `prepare()`로 미리 데운다.
@MainActor
final class Haptics {
    static let shared = Haptics()

    enum Kind {
        /// 내 할 일 체크 — 누르는 순간 또렷한 "톡", 체크 표시가 다 그려질 때 둥근 "퐁"
        case complete
        /// 그 사람 컬럼에 남은 할 일이 없어지는 체크 — 올라가는 세 박자로 한 번 더 크게
        case completeLast
        /// 완료 되돌리기 — 힘을 뺀 한 번
        case uncheck
        /// 남이 끝낸 내 일 "봤어요" — 가볍게 두 번 끄덕
        case acknowledge
        /// 할 일 추가 — 짧고 맑은 한 번
        case add
        /// 지우기 — 둔탁하게 내려놓는 한 번
        case delete
        /// 실행취소 — 되감기듯 약해지는 두 번
        case undo
        /// 넘기기 · 대신 처리 — 밀어 보내는 결 끝에 톡
        case send
        /// 실패해서 되돌렸다
        case error
        /// 고르기(멤버 칩, 컬럼 넘김, 끌어서 자리 바꾸기)
        case select
    }

    private var engine: CHHapticEngine?
    private let supported = CHHapticEngine.capabilitiesForHardware().supportsHaptics
    private var players: [Kind: any CHHapticPatternPlayer] = [:]

    private init() {}

    /// 엔진을 미리 켜 둔다 — 첫 체크에서 엔진 기동(수십 ms)을 기다리지 않게
    func prepare() {
        guard supported else { return }
        _ = makeEngine()
    }

    func play(_ kind: Kind) {
        guard supported else { return fallback(kind) }
        guard let engine = makeEngine() else { return fallback(kind) }
        do {
            let player: any CHHapticPatternPlayer
            if let cached = players[kind] {
                player = cached
            } else {
                player = try engine.makePlayer(with: Self.pattern(kind))
                players[kind] = player
            }
            try engine.start()
            try player.start(atTime: CHHapticTimeImmediate)
        } catch {
            players[kind] = nil
            fallback(kind)
        }
    }

    private func makeEngine() -> CHHapticEngine? {
        if let engine { return engine }
        do {
            let e = try CHHapticEngine()
            e.playsHapticsOnly = true
            e.isAutoShutdownEnabled = true
            // 앱이 뒤로 가거나 오디오 세션이 끊기면 엔진이 멈춘다 — 다음 play가 다시 켠다.
            // 리셋(미디어 서버 재시작)이면 만든 플레이어가 전부 무효라 버린다.
            // 엔진이 자기 스레드에서 부르는 콜백이라 @Sendable로 둔다 — 안 그러면 Swift 6가
            // 메인 액터 클로저로 추론해 다른 스레드에서 불리는 순간 멈춘다
            e.resetHandler = { @Sendable in
                Task { @MainActor in Haptics.shared.reset() }
            }
            e.stoppedHandler = { @Sendable _ in }
            try e.start()
            engine = e
            return e
        } catch {
            return nil
        }
    }

    private func reset() {
        players = [:]
        try? engine?.start()
    }

    // MARK: 패턴

    private static func tap(_ t: TimeInterval, _ intensity: Float, _ sharpness: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticTransient, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
        ], relativeTime: t)
    }

    private static func hum(_ t: TimeInterval, _ duration: TimeInterval, _ intensity: Float, _ sharpness: Float) -> CHHapticEvent {
        CHHapticEvent(eventType: .hapticContinuous, parameters: [
            CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
            CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness),
        ], relativeTime: t, duration: duration)
    }

    private static func curve(_ points: [(TimeInterval, Float)], from t: TimeInterval = 0) -> CHHapticParameterCurve {
        CHHapticParameterCurve(
            parameterID: .hapticIntensityControl,
            controlPoints: points.map { CHHapticParameterCurve.ControlPoint(relativeTime: $0.0, value: $0.1) },
            relativeTime: t
        )
    }

    static func pattern(_ kind: Kind) throws -> CHHapticPattern {
        switch kind {
        case .complete:
            // 0.00 손끝에 닿는 또렷한 톡 → 0.11 체크가 다 그려지는 순간(0.22초 곡선의 중간쯤) 둥근 퐁
            return try CHHapticPattern(events: [
                tap(0, 0.6, 0.85),
                tap(0.11, 0.9, 0.35),
                hum(0.11, 0.08, 0.35, 0.2),
            ], parameterCurves: [curve([(0, 1), (0.08, 0)], from: 0.11)])
        case .completeLast:
            // 체크와 같은 톡으로 시작해 세 박자로 올라가고, 마지막은 길게 퍼진다
            return try CHHapticPattern(events: [
                tap(0, 0.6, 0.85),
                tap(0.11, 0.75, 0.4),
                tap(0.22, 0.9, 0.5),
                tap(0.36, 1.0, 0.6),
                hum(0.36, 0.28, 0.6, 0.25),
            ], parameterCurves: [curve([(0, 1), (0.28, 0)], from: 0.36)])
        case .uncheck:
            return try CHHapticPattern(events: [tap(0, 0.4, 0.2)], parameters: [])
        case .acknowledge:
            return try CHHapticPattern(events: [tap(0, 0.45, 0.5), tap(0.09, 0.6, 0.4)], parameters: [])
        case .add:
            return try CHHapticPattern(events: [tap(0, 0.5, 0.7)], parameters: [])
        case .delete:
            // 무겁게 한 번 + 짧은 진동 꼬리 — 바닥에 내려놓는 느낌
            return try CHHapticPattern(events: [
                tap(0, 0.75, 0.15),
                hum(0, 0.07, 0.4, 0.05),
            ], parameterCurves: [curve([(0, 1), (0.07, 0)])])
        case .undo:
            return try CHHapticPattern(events: [tap(0, 0.6, 0.5), tap(0.08, 0.35, 0.4)], parameters: [])
        case .send:
            // 점점 세지는 결(밀어 보냄) 끝에 톡(도착)
            return try CHHapticPattern(events: [
                hum(0, 0.14, 0.5, 0.3),
                tap(0.15, 0.8, 0.7),
            ], parameterCurves: [curve([(0, 0.2), (0.14, 1)])])
        case .error:
            return try CHHapticPattern(events: [
                tap(0, 0.7, 0.6), tap(0.1, 0.7, 0.6), tap(0.2, 0.9, 0.3),
            ], parameters: [])
        case .select:
            return try CHHapticPattern(events: [tap(0, 0.35, 0.9)], parameters: [])
        }
    }

    /// Core Haptics가 없는 기기 — 가장 가까운 한 번으로 대신한다
    private func fallback(_ kind: Kind) {
        switch kind {
        case .complete, .acknowledge: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        case .completeLast, .send: UINotificationFeedbackGenerator().notificationOccurred(.success)
        case .uncheck, .undo: UIImpactFeedbackGenerator(style: .soft).impactOccurred()
        case .add: UIImpactFeedbackGenerator(style: .light).impactOccurred()
        case .delete: UIImpactFeedbackGenerator(style: .rigid).impactOccurred()
        case .error: UINotificationFeedbackGenerator().notificationOccurred(.error)
        case .select: UISelectionFeedbackGenerator().selectionChanged()
        }
    }
}
