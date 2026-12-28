import SwiftUI
import TodoLightKit
import UIKit

/// 초대 링크 — 받은 사람이 누르면(또는 코드를 치면) 바로 조직에 들어온다. 웹 `app/(app)/team/InviteLink.tsx`.
struct InviteLinkSection: View {
    @Environment(\.tokens) private var tk
    let org: OrganizationSummary
    let onMessage: (String) -> Void

    @State private var link: InviteLink?
    @State private var loading = true
    @State private var busy = false

    private var api: APIClient { Backend.shared.api }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(tr("링크나 코드를 받은 사람은 바로 들어와요.", "Anyone with the link or code joins right away.", "リンクかコードを受け取った人はすぐに参加できます。", "收到链接或邀请码的人可以直接加入。"))
                .font(.tlCaption).foregroundStyle(tk.inkMuted)
            if loading {
                Capsule().fill(tk.canvasSoft).frame(height: 48).skeletonPulse()
            } else if let link {
                card(link)
            } else {
                Button(tr("초대 링크 만들기", "Create invite link", "招待リンクを作る", "创建邀请链接")) { create(renew: false) }
                    .buttonStyle(TLButtonStyle(fill: true))
                    .disabled(busy)
            }
        }
        .padding(.top, 4)
        .task {
            // 못 읽었으면 「만들기」가 남는다 — 이미 있으면 서버가 있는 링크를 그대로 준다
            link = (try? await api.fetchInviteLink(orgId: org.id)) ?? nil
            loading = false
        }
    }

    private func card(_ link: InviteLink) -> some View {
        VStack(spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                // 읽어 주거나 받아 적는 코드라 크게, 글자 폭을 맞춰 적는다. 꾹 눌러 복사할 수 있다
                Text(InviteCode.format(link.code))
                    .font(.system(size: 22, weight: .semibold, design: .monospaced)).foregroundStyle(tk.ink)
                    .lineLimit(1).minimumScaleFactor(0.7)
                    .textSelection(.enabled)
                Spacer(minLength: 0)
                Text(expires(link)).font(.tlCaption).foregroundStyle(tk.inkMuted)
            }
            HStack(spacing: 8) {
                ShareLink(item: message(link)) {
                    Text(tr("보내기", "Send", "送る", "发送"))
                }
                .buttonStyle(TLButtonStyle(fill: true))
                Button(tr("링크 복사", "Copy link", "リンクをコピー", "复制链接")) {
                    UIPasteboard.general.string = url(link)
                    onMessage(tr("초대 링크를 복사했어요.", "Invite link copied.", "招待リンクをコピーしました。", "已复制邀请链接。"))
                }
                .buttonStyle(TLButtonStyle(variant: .outline, fill: true))
            }
            HStack(spacing: 4) {
                quiet(tr("새로 만들기", "New link", "作り直す", "重新生成")) { create(renew: true) }
                quiet(tr("끄기", "Turn off", "オフにする", "关闭")) { revoke() }
            }
            .disabled(busy)
        }
        .padding(16)
        .background(tk.canvasSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }

    private func quiet(_ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(.tl(13, .medium)).foregroundStyle(tk.inkSecondary)
                .padding(.horizontal, 16).frame(minHeight: 44)
        }
        .buttonStyle(PressScale(scale: 0.97))
    }

    private func url(_ link: InviteLink) -> String {
        AppConfig.apiBaseURL.appending(path: "join/\(link.code)").absoluteString
    }

    private func message(_ link: InviteLink) -> String {
        let (url, code) = (url(link), InviteCode.format(link.code))
        return tr("\(org.name)에서 할 일을 같이 봐요.\n\(url)\n초대 코드 \(code)",
                  "Join \(org.name) so we can share our to-dos.\n\(url)\nInvite code \(code)",
                  "\(org.name)でタスクを一緒に見ましょう。\n\(url)\n招待コード \(code)",
                  "来 \(org.name) 一起看待办吧。\n\(url)\n邀请码 \(code)")
    }

    private func expires(_ link: InviteLink) -> String {
        let when = Due.label(Due.format(link.expiresAt))
        return tr("\(when)까지", "Until \(when)", "\(when)まで", "有效至\(when)")
    }

    private func create(renew: Bool) {
        run {
            link = try await api.createInviteLink(orgId: org.id, renew: renew)
            if renew {
                onMessage(tr("새 링크를 만들었어요. 예전 링크는 이제 안 열려요.", "New link created. The old one no longer works.", "新しいリンクを作りました。前のリンクはもう開けません。", "已生成新链接，旧链接不能再用了。"))
            }
        }
    }

    private func revoke() {
        run {
            try await api.revokeInviteLink(orgId: org.id)
            link = nil
            onMessage(tr("초대 링크를 껐어요.", "Invite link turned off.", "招待リンクをオフにしました。", "已关闭邀请链接。"))
        }
    }

    private func run(_ work: @escaping () async throws -> Void) {
        Task {
            busy = true
            defer { busy = false }
            do { try await work() } catch { onMessage(BoardStore.message(error)) }
        }
    }
}
