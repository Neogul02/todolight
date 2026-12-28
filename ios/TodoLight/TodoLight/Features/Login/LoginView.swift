import SwiftUI
import Supabase
import TodoLightKit

/// 이메일 + 비밀번호 — 웹 `app/login/LoginForm.tsx`와 같은 흐름.
struct LoginView: View {
    enum Mode: CaseIterable {
        case signIn, signUp
        var label: String { self == .signIn ? tr("로그인", "Sign in", "ログイン", "登录") : tr("회원가입", "Sign up", "新規登録", "注册") }
    }
    enum Field { case name, handle, email, password }

    @State private var mode: Mode = .signIn
    @State private var name = ""
    /// @아이디 — 방장이 이걸로 초대한다. 가입할 때 같이 정한다(handle_new_user 트리거가 넣는다)
    @State private var handle = ""
    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?
    @State private var notice: String?
    @FocusState private var focus: Field?

    @Environment(\.tokens) private var tk

    /// 웹 `app/login/LoginForm.tsx` — 카드 안에 워드마크 · 두 칸 탭 · 라벨 붙은 칸 · 큰 버튼.
    var body: some View {
        ZStack {
            CanvasBackground()
            VStack(spacing: 12) {
            // 이름 대신 로고 하나(웹과 같다) — 홈 화면 아이콘과 같은 그림이라 어디에 들어왔는지 바로 안다.
            // 작게 둔다: 카드를 그만큼 밀어 내리면 회원가입 칸이 키보드 밑으로 들어간다
            LogoMark(size: 40)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 0) {
                    ForEach(Mode.allCases, id: \.self) { m in
                        Button { mode = m } label: {
                            Text(m.label).font(.tl(14, .medium))
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .foregroundStyle(mode == m ? tk.accentInk : tk.inkMuted)
                                .background(mode == m ? tk.accent : tk.surface)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(tk.hairline))

                VStack(alignment: .leading, spacing: 12) {
                    if mode == .signUp {
                        labeled(tr("이름", "Name", "名前", "名称")) {
                            TextField("", text: $name, prompt: placeholder(tr("팀원에게 보일 이름", "Name your teammates will see", "メンバーに表示される名前", "成员看到的名字"), tk))
                                .textContentType(.name)
                                .focused($focus, equals: .name)
                                .submitLabel(.next)
                                .onSubmit { focus = .handle }
                                .tlField()
                        }
                        labeled(tr("아이디", "ID", "ID", "ID")) {
                            HStack(spacing: 4) {
                                Text("@").font(.tl(16, .medium)).foregroundStyle(tk.inkMuted)
                                TextField("", text: $handle, prompt: placeholder(tr("초대받을 때 쓰는 아이디", "Teammates invite you with this", "招待されるときのID", "被邀请时使用的 ID"), tk))
                                    .textInputAutocapitalization(.never)
                                    .autocorrectionDisabled()
                                    .keyboardType(.asciiCapable)
                                    .focused($focus, equals: .handle)
                                    .submitLabel(.next)
                                    .onSubmit { focus = .email }
                                    .onChange(of: handle) { _, v in
                                        let clean = Handle.sanitizeTyping(v)
                                        if clean != v { handle = clean }
                                    }
                            }
                            .tlField()
                        }
                    }
                    // iOS가 첫 글자를 대문자로 바꿔 로그인이 실패한다 — 웹과 같은 규칙(CLAUDE.md 「그 밖의 iOS 대응」)
                    labeled(tr("이메일", "Email", "メールアドレス", "邮箱")) {
                        TextField("", text: $email, prompt: placeholder("you@company.com", tk))
                            .keyboardType(.emailAddress)
                            .textContentType(.username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focus, equals: .email)
                            .submitLabel(.next)
                            .onSubmit { focus = .password }
                            .tlField()
                    }
                    labeled(tr("비밀번호", "Password", "パスワード", "密码")) {
                        SecureField("", text: $password, prompt: placeholder(tr("6자 이상", "6+ characters", "6文字以上", "至少 6 位"), tk))
                            .textContentType(mode == .signUp ? .newPassword : .password)
                            .focused($focus, equals: .password)
                            .submitLabel(.go)
                            .onSubmit { Task { await submit() } }
                            .tlField()
                    }

                    if let notice {
                        Text(notice).font(.tlCaption).foregroundStyle(tk.inkMuted)
                    }
                    if let error {
                        Text(error).font(.tlCaption).foregroundStyle(tk.danger)
                    }

                    Button {
                        Task { await submit() }
                    } label: {
                        Group {
                            if busy { ProgressView().tint(tk.accentInk) } else { Text(mode.label) }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(TLButtonStyle())
                    .disabled(busy || email.isEmpty || password.count < 6 || (mode == .signUp && !Handle.isValid(handle)))
                    .padding(.top, 8)

                    // 재설정은 웹 흐름 그대로 쓴다 — 메일 링크가 어차피 브라우저에서 열리고, 거기서 새 비밀번호를 정한다
                    if mode == .signIn {
                        Link(tr("비밀번호를 잊으셨나요?", "Forgot your password?", "パスワードをお忘れですか？", "忘记密码？"),
                             destination: AppConfig.apiBaseURL.appending(path: "reset"))
                            .font(.tlCaption).foregroundStyle(tk.inkMuted)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 4)
                    }
                    // 가입 전에 약관을 볼 길(웹과 같다). 체크박스로 한 번 더 누르게 하지 않는다 — 가입 버튼이 곧 동의다
                    if mode == .signUp {
                        Text(consent)
                            .font(.tlCaption).foregroundStyle(tk.inkMuted).tint(tk.inkMuted)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity)
                            .padding(.top, 4)
                    }
                }
                .padding(.top, 16)
            }
            .padding(24)
            .background(tk.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(tk.hairline))
            .shadow(color: .black.opacity(0.04), radius: 9, y: 4)
            .padding(.horizontal, 20)
            }
            // 가운데가 아니라 위쪽에 고정한다 — 가운데 정렬이면 키보드가 올라오고 내려갈 때마다
            // 남은 높이가 바뀌어 카드가 위아래로 튄다. 이 높이면 회원가입(칸 3개)도 키보드 위에 들어간다.
            .frame(maxHeight: .infinity, alignment: .top)
            .padding(.top, 12)
        }
        .ignoresSafeArea(.keyboard)
    }

    /// 「가입하면 이용약관과 개인정보 처리방침에 동의하게 돼요」 — 두 이름만 웹 문서로 가는 링크
    private var consent: AttributedString {
        let terms = tr("이용약관", "Terms of Service", "利用規約", "服务条款")
        let privacy = tr("개인정보 처리방침", "Privacy Policy", "プライバシーポリシー", "隐私政策")
        var text = AttributedString(tr("가입하면 \(terms)과 \(privacy)에 동의하게 돼요.",
                                       "By signing up, you agree to the \(terms) and \(privacy).", "登録すると\(terms)と\(privacy)に同意したことになります。", "注册即表示你同意\(terms)和\(privacy)。"))
        for (word, path) in [(terms, "legal/terms"), (privacy, "legal/privacy")] {
            if let range = text.range(of: word) {
                text[range].link = AppConfig.legalURL(path)
                text[range].underlineStyle = .single
            }
        }
        return text
    }

    private func labeled<Field: View>(_ label: String, @ViewBuilder field: () -> Field) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.tl(13, .medium)).foregroundStyle(tk.inkSecondary)
            field()
        }
    }

    private func submit() async {
        guard !busy else { return }
        busy = true
        error = nil
        notice = nil
        defer { busy = false }
        let trimmed = email.trimmingCharacters(in: .whitespaces)
        do {
            let auth = Backend.shared.supabase.auth
            if mode == .signUp {
                let displayName = name.trimmingCharacters(in: .whitespaces)
                // handle_new_user 트리거가 이 메타데이터로 profiles를 만든다(웹과 같은 키)
                let res = try await auth.signUp(
                    email: trimmed,
                    password: password,
                    data: [
                        "display_name": .string(displayName.isEmpty ? String(trimmed.split(separator: "@").first ?? "") : displayName),
                        "locale": .string(AppLang.current.rawValue),
                        // 이미 누가 쓰고 있으면 트리거가 비워 두고 가입은 그대로 된다 — 로그인 뒤 다시 묻는다
                        "handle": .string(handle),
                    ],
                    // 메일 링크는 브라우저에서 열린다. 확인 자체는 링크를 누르는 순간 서버에서 끝나므로
                    // 거기서는 웹 로그인 화면만 보여 주고, 사용자는 앱으로 돌아와 로그인한다.
                    redirectTo: AppConfig.apiBaseURL.appending(path: "login")
                )
                // 이메일 확인이 켜져 있으면 세션 없이 돌아온다 — 아무 말 없이 화면이 그대로면 고장처럼 보인다
                if res.session == nil {
                    notice = tr("\(trimmed) 주소로 확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.", "We sent a confirmation email to \(trimmed). Tap the link in it, then sign in.", "\(trimmed) に確認メールを送りました。メールのリンクを開いてから、ログインしてください。", "确认邮件已发送到 \(trimmed)。请点击邮件中的链接后再登录。")
                    mode = .signIn
                }
            } else {
                try await auth.signIn(email: trimmed, password: password)
            }
        } catch {
            self.error = Self.message(for: error, signingUp: mode == .signUp)
            // "로그인해 주세요"라고 했으면 로그인 칸이 떠 있어야 한다(웹과 같다). 적은 값은 그대로 둔다
            if String(describing: error).lowercased().contains("already registered") { mode = .signIn }
        }
    }

    /// Supabase Auth의 영어 원문을 화면 문구로 옮긴다 — 웹 `lib/auth-errors.ts`와 같은 판정·같은 문구
    private static func message(for error: Error, signingUp: Bool) -> String {
        let m = String(describing: error).lowercased()
        if m.contains("already registered") {
            return tr("이미 가입한 이메일이에요. 로그인해 주세요.", "That email already has an account. Please sign in.", "すでに登録済みのメールアドレスです。ログインしてください。", "该邮箱已注册，请登录。")
        }
        if m.contains("email address") && m.contains("invalid") {
            return tr("이메일 주소를 다시 확인해 주세요. 받을 수 있는 주소여야 해요.", "Please check the email address. It needs to be one that can receive mail.", "メールアドレスをもう一度確認してください。受信できるアドレスである必要があります。", "请检查邮箱地址，需要是能收到邮件的地址。")
        }
        if m.contains("rate limit") {
            return tr("요청이 너무 많았어요. 잠시 뒤에 다시 시도해 주세요.", "Too many attempts. Please try again in a little while.", "リクエストが多すぎます。しばらくしてからもう一度お試しください。", "请求过多，请稍后再试。")
        }
        return signingUp
            ? tr("가입하지 못했어요. 잠시 뒤에 다시 시도해 주세요.", "Couldn't sign up. Please try again in a moment.", "登録できませんでした。しばらくしてからもう一度お試しください。", "注册失败，请稍后再试。")
            : tr("이메일이나 비밀번호가 맞지 않아요.", "That email or password isn't right.", "メールアドレスかパスワードが正しくありません。", "邮箱或密码不正确。")
    }
}
