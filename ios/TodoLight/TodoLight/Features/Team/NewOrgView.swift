import SwiftUI
import TodoLightKit

/// 새 조직 만들기 — 웹 `app/(app)/orgs/new`. 만든 사람이 방장이 된다.
struct NewOrgView: View {
    @Environment(\.tokens) private var tk
    @Environment(\.dismiss) private var dismiss
    let userId: String
    /// 만든 조직 id — 루트가 목록을 다시 읽고 그 조직으로 옮긴다
    let onCreated: (String) async -> Void

    private let pro = ProStore.shared
    @State private var proOpen = false

    @State private var name = ""
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        Group {
            // 무료로 속할 수 있는 조직이 꽉 찼다 — 서버도 같은 규칙으로 막는다(이름을 다 적고 나서 거절당하지 않게 먼저 알린다)
            if let status = pro.status, status.orgsFull, let limit = status.orgLimit {
                full(limit)
            } else {
                form
            }
        }
        .padding(20)
        .background(CanvasBackground())
        .task { await pro.refresh() }
        .sheet(isPresented: $proOpen) { ProSheet(userId: userId) }
    }

    private func full(_ limit: Int) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            if AppConfig.purchasesEnabled {
                Text(tr("무료로는 조직을 \(limit)개까지 쓸 수 있어요. Pro로 올리거나 쓰지 않는 조직에서 나가면 새로 만들 수 있어요.",
                        "On the free plan you can be in up to \(limit) orgs. Upgrade to Pro, or leave an org you no longer use, to create a new one.",
                        "無料プランで参加できるチームは\(limit)つまでです。Proにするか、使っていないチームを抜けると新しく作れます。",
                        "免费最多可使用 \(limit) 个团队。升级到 Pro，或退出不用的团队后即可新建。"))
                    .font(.tlBodySm).foregroundStyle(tk.inkSecondary)
                Button(tr("Pro 알아보기", "See Pro", "Proを詳しく見る", "了解 Pro")) { proOpen = true }
                    .buttonStyle(TLButtonStyle(variant: .primary, fill: true))
                    .padding(.top, 8)
            } else {
                Text(tr("조직은 \(limit)개까지 쓸 수 있어요. 쓰지 않는 조직에서 나가면 새로 만들 수 있어요.",
                        "You can be in up to \(limit) orgs. Leave an org you no longer use to create a new one.",
                        "参加できるチームは\(limit)つまでです。使っていないチームを抜けると新しく作れます。",
                        "最多可使用 \(limit) 个团队。退出不用的团队后即可新建。"))
                    .font(.tlBodySm).foregroundStyle(tk.inkSecondary)
            }
            Spacer()
        }
    }

    private var form: some View {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        return VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 6) {
                Text(tr("조직 이름", "Org name", "チーム名", "团队名称")).font(.tl(13, .medium)).foregroundStyle(tk.inkSecondary)
                TextField("", text: $name, prompt: placeholder(tr("예) 마케팅팀", "e.g. Marketing", "例）マーケティングチーム", "例）市场部"), tk))
                    .focused($focused)
                    .submitLabel(.done)
                    .onSubmit { Task { await create() } }
                    .tlField()
            }
            if let error { Text(error).font(.tlCaption).foregroundStyle(tk.danger) }
            Button(tr("만들기", "Create", "作成", "创建")) { Task { await create() } }
                .buttonStyle(TLButtonStyle(fill: true))
                .disabled(busy || trimmed.isEmpty)
                .padding(.top, 8)
            Spacer()
        }
        .onAppear { focused = true }
    }

    private func create() async {
        let trimmed = name.trimmingCharacters(in: .whitespaces)
        guard !trimmed.isEmpty, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let org = try await Backend.shared.api.createOrg(name: trimmed)
            dismiss()
            await onCreated(org.id)
        } catch {
            self.error = BoardStore.message(error)
        }
    }
}

/// 받은 초대 목록 — 프로필 시트 맨 위와 조직 0개 화면이 같이 쓴다.
/// 수락하면 그 조직으로 바로 옮긴다(웹과 같다).
struct ReceivedInvites: View {
    @Environment(\.tokens) private var tk
    let invites: [OrgInvite]
    /// 실패하면 이유를 돌려준다 — 이 목록 안에 적는다(바깥 토스트는 시트 뒤에 가려진다)
    let onRespond: (OrgInvite, Bool) async -> String?
    @State private var busyId: String?
    @State private var error: String?

    var body: some View {
        if !invites.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                Text(tr("받은 초대 \(invites.count)", "Invites (\(invites.count))", "届いた招待（\(invites.count)）", "收到的邀请 \(invites.count)"))
                    .font(.tl(13, .semibold)).foregroundStyle(tk.inkSecondary).padding(.horizontal, 4)
                ForEach(invites) { inv in
                    VStack(alignment: .leading, spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(inv.orgName ?? tr("이름 없는 조직", "Unnamed org", "名前のないチーム", "未命名团队")).font(.tl(15, .semibold)).foregroundStyle(tk.ink)
                            Text(tr("\(inv.inviterName ?? "누군가")님이 초대 · \(Due.relative(Due.format(inv.createdAt)))",
                                    "Invited by \(inv.inviterName ?? "someone") · \(Due.relative(Due.format(inv.createdAt)))", "\(inv.inviterName ?? "誰か")さんからの招待 · \(Due.relative(Due.format(inv.createdAt)))", "\(inv.inviterName ?? "某人") 邀请 · \(Due.relative(Due.format(inv.createdAt)))"))
                                .font(.tl(12)).foregroundStyle(tk.inkFaint)
                        }
                        HStack(spacing: 8) {
                            Button(tr("거절", "Decline", "断る", "拒绝")) { respond(inv, false) }
                                .buttonStyle(TLButtonStyle(variant: .outline, size: .sm, fill: true))
                            Button(tr("수락", "Accept", "参加する", "接受")) { respond(inv, true) }
                                .buttonStyle(TLButtonStyle(size: .sm, fill: true))
                        }
                        .disabled(busyId != nil)
                    }
                    .padding(14)
                    .background(tk.accentSoft, in: RoundedRectangle(cornerRadius: 14))
                }
                if let error { Text(error).font(.tlCaption).foregroundStyle(tk.danger).padding(.horizontal, 4) }
            }
        }
    }

    private func respond(_ inv: OrgInvite, _ accept: Bool) {
        Task {
            busyId = inv.id
            error = await onRespond(inv, accept)
            busyId = nil
        }
    }
}
