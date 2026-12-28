import SwiftUI
import TodoLightKit

/// 초대 코드로 들어가기 — 웹 `/join`. 코드를 치거나 링크를 통째로 붙여넣으면 어느 조직인지 보여 주고,
/// 「참여하기」를 눌러야 들어간다. 링크를 연 것만으로 남의 조직에 들어가면 안 된다.
struct JoinView: View {
    @Environment(\.tokens) private var tk
    /// 들어간 조직 id — 루트가 목록을 다시 읽고 그 조직으로 옮긴다
    let onJoined: (String) async -> Void

    @State private var text = ""
    @State private var preview: InvitePreview?
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focused: Bool

    private var code: String? { InviteCode.normalize(text) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                Text(tr("받은 코드나 링크를 넣어 주세요.", "Type the code or paste the link you received.", "受け取ったコードかリンクを入れてください。", "请输入收到的邀请码或链接。"))
                    .font(.tlBodySm).foregroundStyle(tk.inkSecondary)
                TextField("", text: $text, prompt: placeholder("ABCD-2345", tk))
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .keyboardType(.asciiCapable)
                    .submitLabel(.done)
                    .focused($focused)
                    .tlField()
                if let error { Text(error).font(.tlCaption).foregroundStyle(tk.danger) }
                if let preview { card(preview).padding(.top, 8) }
            }
            .padding(20)
        }
        .background(CanvasBackground())
        .onAppear {
            receiveLink()
            // 링크로 왔으면 칠 것이 없다 — 손으로 치러 온 사람에게만 키보드를 띄운다
            if text.isEmpty { focused = true }
        }
        .onChange(of: JoinRequest.shared.code) { _, _ in receiveLink() }
        // 여덟 글자가 채워지는 순간 찾는다 — 「다음」을 누르게 하지 않는다
        .task(id: code) { await look() }
    }

    private func card(_ p: InvitePreview) -> some View {
        PageCard {
            VStack(spacing: 4) {
                OrgIconView(name: p.orgName, imageUrl: p.orgImageUrl, seed: p.orgId, size: 56).padding(.bottom, 8)
                Text(p.orgName).font(.tl(20, .bold)).foregroundStyle(tk.ink).multilineTextAlignment(.center)
                Text(detail(p)).font(.tlBodySm).foregroundStyle(tk.inkMuted).multilineTextAlignment(.center)
            }
            .frame(maxWidth: .infinity)
            Button(p.alreadyMember ? tr("보드 열기", "Open board", "ボードを開く", "打开看板") : tr("참여하기", "Join", "参加する", "加入")) {
                Task { await join() }
            }
            .buttonStyle(TLButtonStyle(fill: true))
            .disabled(busy)
            .padding(.top, 20)
        }
    }

    private func detail(_ p: InvitePreview) -> String {
        let members = tr("멤버 \(p.memberCount)명", plural(p.memberCount, "member"), "メンバー \(p.memberCount)人", "\(p.memberCount) 名成员")
        guard let inviter = p.inviterName else { return members }
        return tr("\(inviter)님이 초대", "Invited by \(inviter)", "\(inviter)さんからの招待", "\(inviter) 邀请") + " · " + members
    }

    private func receiveLink() {
        guard let code = JoinRequest.shared.consume() else { return }
        text = InviteCode.format(code)
        focused = false
    }

    private func look() async {
        preview = nil
        error = nil
        guard let code else { return }
        do {
            let found = try await Backend.shared.api.previewInviteCode(code)
            guard !Task.isCancelled else { return }
            preview = found
            focused = false
        } catch {
            if !Task.isCancelled { self.error = BoardStore.message(error) }
        }
    }

    private func join() async {
        guard let code, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let res = try await Backend.shared.api.joinByCode(code)
            await onJoined(res.orgId)
        } catch {
            self.error = BoardStore.message(error)
        }
    }
}
