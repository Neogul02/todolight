import SwiftUI
import UIKit

/// 입력칸 밖을 누르면 키보드를 내린다 — 키보드는 적는 동안에만 있어야 한다.
///
/// SwiftUI 탭 제스처를 루트에 걸면 버튼·카드가 받을 탭과 다툰다. 그래서 창(window)에
/// UIKit 인식기를 하나 단다: `cancelsTouchesInView = false`라 원래 탭은 그대로 가고,
/// 입력칸(UITextField·UITextView) 위에서 시작한 탭은 받지 않아 다른 칸으로 옮겨 가는 건 막지 않는다.
/// 스크롤로 내리는 건 각 스크롤 뷰의 `scrollDismissesKeyboard(.interactively)`가 맡는다.
/// 눌러도 키보드를 내리지 않을 자리(창 좌표). 입력칸에 딸려 떠 있는 패널이 `keepsKeyboard()`로 올린다.
@MainActor
enum KeyboardKeepZone {
    private static var rects: [UUID: CGRect] = [:]
    static func set(_ id: UUID, _ rect: CGRect?) { rects[id] = rect }
    static func contains(_ point: CGPoint) -> Bool { rects.values.contains { $0.contains(point) } }
}

private struct KeepsKeyboard: ViewModifier {
    @State private var id = UUID()
    func body(content: Content) -> some View {
        content
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { KeyboardKeepZone.set(id, $0) }
            .onDisappear { KeyboardKeepZone.set(id, nil) }
    }
}

extension View {
    /// 이 영역을 눌러도 키보드를 내리지 않는다
    func keepsKeyboard() -> some View { modifier(KeepsKeyboard()) }
}

struct KeyboardDismissOnTap: UIViewRepresentable {
    func makeUIView(context: Context) -> InstallerView { InstallerView() }
    func updateUIView(_ uiView: InstallerView, context: Context) {}

    final class InstallerView: UIView, UIGestureRecognizerDelegate {
        private weak var installedOn: UIWindow?
        /// 키보드가 떠 있을 때만 일한다. 안 떠 있으면 내릴 것도 없으니 터치마다 뷰 트리를 훑지 않고
        /// 곧바로 빠진다 — 입력칸을 처음 누르는 탭(키보드가 아직 없을 때)이 여기서 지체되지 않는다.
        private var keyboardShown = false

        override init(frame: CGRect) {
            super.init(frame: frame)
            // 셀렉터 방식은 뷰가 사라지면 저절로 풀린다(iOS 9+) — deinit에서 따로 지울 게 없다
            let nc = NotificationCenter.default
            nc.addObserver(self, selector: #selector(keyboardWillShow), name: UIResponder.keyboardWillShowNotification, object: nil)
            nc.addObserver(self, selector: #selector(keyboardWillHide), name: UIResponder.keyboardWillHideNotification, object: nil)
        }
        required init?(coder: NSCoder) { fatalError() }

        @objc private func keyboardWillShow() { keyboardShown = true }
        @objc private func keyboardWillHide() { keyboardShown = false }

        private lazy var tap: UITapGestureRecognizer = {
            let g = UITapGestureRecognizer(target: self, action: #selector(dismiss))
            g.cancelsTouchesInView = false
            g.delegate = self
            return g
        }()

        override func didMoveToWindow() {
            super.didMoveToWindow()
            guard let window, window !== installedOn else { return }
            installedOn?.removeGestureRecognizer(tap)
            window.addGestureRecognizer(tap)
            installedOn = window
        }

        @objc private func dismiss() {
            window?.endEditing(true)
        }

        func gestureRecognizer(_ g: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
            guard keyboardShown else { return false }
            var v = touch.view
            while let cur = v {
                if cur is UITextField || cur is UITextView { return false }
                v = cur.superview
            }
            // 지금 적고 있는 칸 바로 옆(「할 일 추가 ↑」·메모 보내기)은 그 칸의 일부다 — 거기서 내리면
            // 보내고 나서 다시 포커스를 잡느라 키보드가 내려갔다 올라오며 깜빡인다(연달아 적기가 끊긴다)
            // 추천 칩처럼 입력칸에 딸린 떠 있는 패널 — 누르는 순간 키보드가 내려가면 패널이 닫혀 탭이 허공에 떨어진다
            if KeyboardKeepZone.contains(touch.location(in: window)) { return false }
            if let window, let editing = Self.firstResponder(in: window) {
                let zone = editing.convert(editing.bounds, to: window).insetBy(dx: -72, dy: -8)
                if zone.contains(touch.location(in: window)) { return false }
            }
            return true
        }

        private static func firstResponder(in view: UIView) -> UIView? {
            if view.isFirstResponder { return view }
            for sub in view.subviews {
                if let found = firstResponder(in: sub) { return found }
            }
            return nil
        }

        // 다른 인식기(스크롤·버튼·끌어 옮기기)와 같이 돈다 — 키보드만 내리고 그들의 일은 막지 않는다
        func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
            true
        }
    }
}
