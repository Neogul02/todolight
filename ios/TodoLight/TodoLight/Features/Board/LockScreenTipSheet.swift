import SwiftUI
import TodoLightKit

/// 「잠금화면에 크게 띄우기」 안내를 언제 띄우는가 — 이 기기에서 **딱 한 번**.
///
/// 위젯 추가 화면에는 작은 칸밖에 없어서, 크게 띄우는 기능이 설정 안에 있다는 걸 알 길이 없었다.
enum LockScreenTip {
    static let seenKey = "lockScreenTipSeen"

    static func markSeen() { UserDefaults.standard.set(true, forKey: seenKey) }

    /// 띄울 할 일이 없으면 미룬다 — 빈 카드를 권하면 무엇이 좋은지 안 보인다.
    /// 설정 앱에서 라이브 액티비티를 꺼 둔 사람에게는 눌러도 안 되는 버튼이라 권하지 않는다.
    static func shouldShow(seen: Bool, running: Bool, allowed: Bool, openCount: Int) -> Bool {
        !seen && !running && allowed && openCount > 0
    }

    static var shouldShowNow: Bool {
        shouldShow(seen: UserDefaults.standard.bool(forKey: seenKey), running: MyTodosActivity.isRunning,
                   allowed: MyTodosActivity.isAllowed, openCount: SharedStore.load()?.openCount ?? 0)
    }
}

/// 보드가 뜨고 한숨 돌린 뒤에 안내를 띄운다. 그새 무언가 하고 있으면(적기·펼친 카드·다른 시트) 끼어들지 않고
/// 다음에 앱을 열거나 돌아올 때로 미룬다.
struct LockScreenTipOffer: ViewModifier {
    /// 보드가 서버 상태로 떠 있고, 위에 다른 화면이 없고, 앱이 앞에 있다
    let ready: Bool
    /// 기다린 뒤의 상태를 봐야 해서 값이 아니라 함수로 받는다
    let isBusy: () -> Bool
    let onStarted: () -> Void

    @State private var open = false
    @State private var keyboardUp = false

    func body(content: Content) -> some View {
        content
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboardUp = true }
            .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in keyboardUp = false }
            .task(id: ready) { await offer() }
            // 초대 링크로 열렸다 — 참여 화면이 먼저다
            .onChange(of: JoinRequest.shared.code) { _, code in if code != nil { open = false } }
            .sheet(isPresented: $open) { LockScreenTipSheet(onStarted: onStarted) }
    }

    private func offer() async {
        guard ready, LockScreenTip.shouldShowNow else { return }
        try? await Task.sleep(for: .seconds(1.2))
        // 기다리는 동안 ready가 꺼지면 이 작업이 취소된다(task id)
        guard !Task.isCancelled, !keyboardUp, !isBusy(), JoinRequest.shared.code == nil, !QuickAdd.shared.pending,
              LockScreenTip.shouldShowNow else { return }
        LockScreenTip.markSeen()
        open = true
    }
}

/// 안내 팝업 — 내 할 일로 그린 미리보기와 「지금 띄우기」. 설정까지 찾아가지 않고 여기서 바로 켠다.
struct LockScreenTipSheet: View {
    let onStarted: () -> Void

    @State private var snapshot = SharedStore.load()
    @State private var error: String?
    /// 내용 높이만큼만 올라온다 — 언어·글자 크기마다 달라서 고정 높이로는 잘리거나 빈다
    @State private var height: CGFloat = 480
    @Environment(\.dismiss) private var dismiss
    @Environment(\.tokens) private var tk

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(tr("잠금화면에 크게 띄워 보세요", "Show your to-dos big on the Lock Screen",
                        "ロック画面に大きく表示できます", "在锁定屏幕上大字显示待办"))
                    .font(.tlTitle).foregroundStyle(tk.ink)
                Text(tr("맨 위 할 일 네 개가 잠금화면에 떠요. 눌러서 바로 끝낼 수 있어요.",
                        "Your top four to-dos appear on the Lock Screen. Tap one to finish it.",
                        "上から4つのタスクがロック画面に表示されます。タップしてすぐに完了できます。",
                        "最前面的四个待办会显示在锁定屏幕上，点一下即可完成。"))
                    .font(.tlBodySm).foregroundStyle(tk.inkMuted)
                preview.padding(.vertical, 4)
                Text(tr("8시간 뒤 저절로 내려가요. 내 설정의 「화면」에서 언제든 켜고 끌 수 있어요.",
                        "Goes away after 8 hours. Turn it on or off anytime in Settings, under “What to show”.",
                        "8時間後に自動で消えます。設定の「表示」でいつでもオン・オフできます。",
                        "8 小时后自动消失。可随时在“我的设置”的“显示”中开启或关闭。"))
                    .font(.tlCaption).foregroundStyle(tk.inkMuted)
                if let error { Text(error).font(.tlCaption).foregroundStyle(tk.danger) }
                Button(tr("지금 띄우기", "Show it now", "今すぐ表示", "立即显示"), action: start)
                    .buttonStyle(TLButtonStyle(fill: true))
                Button(tr("나중에", "Later", "あとで", "稍后")) { dismiss() }
                    .buttonStyle(TLButtonStyle(variant: .outline, fill: true))
            }
            .padding(20)
            .padding(.top, 8)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationDetents([.height(height)])
        .presentationBackground { tk.glassBgStrong.background(.regularMaterial) }
        .presentationDragIndicator(.visible)
    }

    /// 잠금화면 카드(위젯 확장의 `ActivityLockView`)와 같은 모양 — 그쪽은 다른 타깃이라 여기서 다시 그린다
    private var preview: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("todolight", systemImage: "checklist").font(.tl(12, .semibold)).foregroundStyle(tk.inkMuted)
            ForEach((snapshot?.items ?? []).prefix(4), id: \.id) { item in
                HStack(spacing: 10) {
                    Image(systemName: item.mine == true ? "circle" : "person.2").foregroundStyle(tk.inkMuted)
                    Text(item.title).foregroundStyle(tk.ink).lineLimit(1)
                }
                .font(.tl(16, .medium))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 18).padding(.vertical, 14)
        .background(tk.surface, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .shadow(color: .black.opacity(tk.isDark ? 0 : 0.08), radius: 12, y: 4)
        // 그림이다 — 줄을 하나씩 읽어 주면 여기서 끝낼 수 있는 것처럼 들린다
        .accessibilityHidden(true)
    }

    private func start() {
        if let message = MyTodosActivity.startOrMessage() {
            error = message
            return
        }
        dismiss()
        onStarted()
    }
}
