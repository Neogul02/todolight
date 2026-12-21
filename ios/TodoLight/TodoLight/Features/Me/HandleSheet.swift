import SwiftUI
import TodoLightKit

/// 「아이디 정하기」 — 겹치지 않는 @아이디. 방장이 이걸로 조직에 초대한다.
///
/// 두 곳에서 연다: 아이디가 없는 사람이 로그인했을 때(가입 때 고른 아이디가 그새 쓰였거나,
/// 아이디가 생기기 전에 가입한 사람) `BoardRootView`가 한 번, 그리고 내 설정의 아이디 줄.
/// 표시 이름(닉네임)과 다르다 — 이름은 겹쳐도 되지만 초대는 누구에게 갈지 정해져야 한다.
struct HandleSheet: View {
    /// 지금 아이디(없으면 nil). 있으면 바꾸기, 없으면 처음 정하기 문구
    let current: String?
    let onSaved: (Profile) -> Void

    @State private var text: String
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focused: Bool
    @Environment(\.dismiss) private var dismiss
    @Environment(\.tokens) private var tk

    init(current: String?, onSaved: @escaping (Profile) -> Void) {
        self.current = current
        self.onSaved = onSaved
        _text = State(initialValue: current ?? "")
    }

    private var valid: Bool { Handle.isValid(text) && text != current }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(current == nil
                 ? tr("아이디를 정해 주세요", "Choose your ID", "IDを決めてください", "请设置你的 ID")
                 : tr("아이디 바꾸기", "Change your ID", "IDを変更", "修改 ID"))
                .font(.tlTitle).foregroundStyle(tk.ink)
            Text(tr("방장이 이 아이디로 조직에 초대해요. 영문 소문자·숫자·_·. 로 3~20자예요.",
                    "Org owners invite you with this ID. 3–20 characters: lowercase letters, numbers, _ or .",
                    "オーナーはこのIDでチームに招待します。英小文字・数字・_・. で3〜20文字です。",
                    "所有者会用这个 ID 邀请你加入团队。3–20 个字符，可用小写字母、数字、_ 和 .。"))
                .font(.tlCaption).foregroundStyle(tk.inkMuted)
            HStack(spacing: 4) {
                Text("@").font(.tl(16, .medium)).foregroundStyle(tk.inkMuted)
                TextField("", text: $text, prompt: placeholder("neogul02", tk))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .keyboardType(.asciiCapable)
                    .textContentType(.username)
                    .focused($focused)
                    .submitLabel(.done)
                    .onSubmit { Task { await save() } }
                    .onChange(of: text) { _, v in
                        let clean = Handle.sanitizeTyping(v)
                        if clean != v { text = clean }
                        error = nil
                    }
            }
            .tlField()
            if let error { Text(error).font(.tlCaption).foregroundStyle(tk.danger) }
            Button {
                Task { await save() }
            } label: {
                Group {
                    if busy { ProgressView().tint(tk.accentInk) } else { Text(tr("저장", "Save", "保存", "保存")) }
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(TLButtonStyle(fill: true))
            .disabled(busy || !valid)
            // 처음 정하기라도 막아 세우지 않는다 — 나중에 내 설정에서 정할 수 있다
            Button(current == nil ? tr("나중에", "Later", "あとで", "稍后") : tr("취소", "Cancel", "キャンセル", "取消")) { dismiss() }
                .buttonStyle(TLButtonStyle(variant: .outline, fill: true))
                .disabled(busy)
        }
        .padding(20)
        .frame(maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium])
        .presentationBackground { tk.glassBgStrong.background(.regularMaterial) }
        .presentationDragIndicator(.visible)
        // 쓰는 게 목적인 시트라 열자마자 키보드를 띄운다
        .task { focused = true }
    }

    private func save() async {
        guard valid, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let p = try await Backend.shared.api.updateProfile(handle: text)
            onSaved(p)
            dismiss()
        } catch {
            self.error = BoardStore.message(error)
        }
    }
}
