import Observation
import PhotosUI
import SwiftUI
import TodoLightKit

// 웹 components/ui.tsx · Avatar · DuePill · DuePicker와 1:1. 값은 웹 클래스에서 그대로 옮겼다.

// MARK: - 유리 카드 (웹 glass-card / glass-card-alt)

struct GlassCard: ViewModifier {
    @Environment(\.tokens) private var tk
    var alt = false
    var radius: CGFloat = 16
    /// 남은 일만 그림자로 뜬다(웹 `glass-card shadow-level-1`). 끝낸 일은 레인에 가라앉아 시선이 남은 일에 먼저 간다
    var lifted = false

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        // 웹 --shadow-1: 가까운 그림자가 모서리를 잡고, 넓고 옅은 그림자가 바닥에서 떠 있다는 감을 준다.
        // 검정이 아니라 잉크색으로 드리워야 회백색 바닥 위에서 탁해지지 않는다(어두운 테마는 그림자가 안 보여 테두리가 맡는다)
        let shade = Color(.sRGB, red: 23 / 255, green: 24 / 255, blue: 28 / 255, opacity: 1)
        content
            .background(alt ? tk.glassCardBgAlt : tk.glassCardBg, in: shape)
            .background {
                if lifted && !tk.isDark {
                    shape.fill(tk.surface)
                        .shadow(color: shade.opacity(0.04), radius: 1, y: 1)
                        .shadow(color: shade.opacity(0.05), radius: 12, y: 8)
                }
            }
            // inset 0 0 0 1px border — 테두리는 요소 크기에 더하지 않는다(웹이 border 대신 inset 그림자를 쓴 이유)
            .overlay(shape.strokeBorder(tk.glassBorder, lineWidth: 1))
            // inset 0 1px 0 0 sheen — 위쪽 모서리의 1px 하이라이트
            .overlay(alignment: .top) {
                shape.strokeBorder(
                    LinearGradient(colors: [tk.glassSheen, .clear], startPoint: .top, endPoint: .init(x: 0.5, y: 0.08)),
                    lineWidth: 1
                )
            }
    }
}

extension View {
    func glassCard(alt: Bool = false, radius: CGFloat = 16, lifted: Bool = false) -> some View {
        modifier(GlassCard(alt: alt, radius: radius, lifted: lifted))
    }
}

// MARK: - 캔버스 (유리가 흐릴 대상 — 웹 canvas + canvas-tint 두 색)

/// 시간대 — 위쪽 빛의 색을 정한다. 기기 시각 기준(웹 `lib/glow.ts`의 `daypartAt`과 같은 경계)
enum Daypart: Equatable {
    case morning, day, evening

    static func at(_ date: Date) -> Daypart {
        let h = Calendar.current.component(.hour, from: date)
        if (5..<11).contains(h) { return .morning }
        if (11..<17).contains(h) { return .day }
        return .evening
    }
}

/// 할 일을 끝낸 순간 위쪽 빛을 한 번 밝힌다(웹 `pulseGlow`). 가장 자주 하는 "좋은 일"에만 반응한다 —
/// 모든 동작이 빛나면 아무것도 빛나지 않는 것과 같다.
@MainActor
@Observable
final class CanvasGlow {
    static let shared = CanvasGlow()
    private(set) var pulses = 0
    func pulse() { pulses += 1 }
}

/// 화면 뒤 바닥 — 회백색 위, **위쪽에만** 시간대 빛이 번진다(아침 살구 · 낮 하늘 · 저녁과 밤 라벤더).
/// 웹 `CanvasGlow` + `canvas-tint`. 켜 둔 채로 시간대를 넘기면 2초에 걸쳐 색이 섞인다.
struct CanvasBackground: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var daypart = Daypart.at(Date())
    @State private var pulse: Double = 0

    var body: some View {
        let (a, b): (Color, Color) = switch daypart {
        case .morning: (tk.morningTintA, tk.morningTintB)
        case .day: (tk.canvasTintA, tk.canvasTintB)
        case .evening: (tk.eveningTintA, tk.eveningTintB)
        }
        tk.canvas
            .overlay {
                GeometryReader { geo in
                    let w = geo.size.width
                    ZStack {
                        // 두 빛을 위쪽 가장자리 바깥에 두고 납작하게 편다 — 화면 위로 비쳐 들어오는 빛처럼
                        // 원이 아니라 타원(0.5 = 프레임 끝)이라야 가장자리에서 정확히 사라진다. 원은 위아래가 잘려 띠가 보였다
                        EllipticalGradient(colors: [a, a.opacity(0)], center: .center, startRadiusFraction: 0, endRadiusFraction: 0.5)
                            .frame(width: w * 2.2, height: w * 1.1)
                            .position(x: w * 0.28, y: -20)
                        EllipticalGradient(colors: [b, b.opacity(0)], center: .center, startRadiusFraction: 0, endRadiusFraction: 0.5)
                            .frame(width: w * 2, height: w)
                            .position(x: w * 0.84, y: -36)
                        // 완료 펄스 — 같은 모양의 빛을 하나 더 얹었다 걷는다(틴트 자체는 건드리지 않는다)
                        EllipticalGradient(colors: [a, a.opacity(0)], center: .center, startRadiusFraction: 0, endRadiusFraction: 0.5)
                            .frame(width: w * 1.8, height: w * 0.9)
                            .position(x: w * 0.5, y: -24)
                            .opacity(pulse)
                    }
                }
            }
            .animation(reduce ? nil : .easeInOut(duration: 2), value: daypart)
            .ignoresSafeArea()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            // 시간대 경계를 넘었는지 1분마다 본다. 백그라운드에서 돌아온 순간에도 TimelineView가 다시 맞춘다
            .background {
                TimelineView(.everyMinute) { ctx in
                    Color.clear.onChange(of: Daypart.at(ctx.date), initial: true) { _, now in daypart = now }
                }
            }
            .onChange(of: CanvasGlow.shared.pulses) {
                guard !reduce else { return }
                withAnimation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.18)) { pulse = 1 }
                Task { @MainActor in
                    try? await Task.sleep(for: .milliseconds(180))
                    withAnimation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.42)) { pulse = 0 }
                }
            }
    }
}

// MARK: - 배지 (웹 Badge — rounded-full px-2 py-0.5 text-[11px] font-semibold)

struct BadgeView<Leading: View>: View {
    enum Tone { case neutral, success, warning, danger, accent }

    @Environment(\.tokens) private var tk
    let text: String
    var tone: Tone = .neutral
    @ViewBuilder var leading: Leading

    var body: some View {
        let (bg, fg): (Color, Color) = switch tone {
        case .neutral: (tk.canvasSoft, tk.inkMuted)
        case .success: (tk.successSoft, tk.success)
        case .warning: (tk.warningSoft, tk.warning)
        case .danger: (tk.dangerSoft, tk.danger)
        case .accent: (tk.accent, tk.accentInk)
        }
        HStack(spacing: 4) {
            leading
            Text(text).font(.tlBadge).lineLimit(1)
        }
        // 앞에 작은 아바타가 붙으면 왼쪽 여백을 줄인다(웹 pl-0.5)
        .padding(.leading, Leading.self == EmptyView.self ? 8 : 2)
        .padding(.trailing, 8)
        .padding(.vertical, 2)
        .foregroundStyle(fg)
        .background(bg, in: Capsule())
    }
}

extension BadgeView where Leading == EmptyView {
    init(_ text: String, tone: Tone = .neutral) {
        self.text = text
        self.tone = tone
        self.leading = EmptyView()
    }
}

// MARK: - 체크박스 (웹 TodoCard — size-5 rounded-md border, 완료면 accent 채움 + 12pt 체크)

struct CheckBox: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    let checked: Bool
    /// 할 일 체크는 원(웹 TodoCard `rounded-full`), 설정의 켜고 끄기는 둥근 네모
    var round = false
    /// 남이 끝낸 내 할 일 — 확인 전이라 "한 번 더 눌러야 하는 칸"으로 빈 칸을 초록으로 그린다
    var awaiting = false
    /// 체크 표시를 그린 정도. **이 칸에서 방금 끝냈을 때만** 0에서 그린다 —
    /// 이미 끝난 카드가 화면에 올라올 때마다 그리면 보드를 열 때마다 완료 목록이 번쩍인다
    @State private var drawn: CGFloat
    /// 방금 체크했을 때 한 번 톡 튀어 오른다 — 햅틱의 "퐁"과 같은 박자
    @State private var pops = 0

    init(checked: Bool, round: Bool = false, awaiting: Bool = false) {
        self.checked = checked
        self.round = round
        self.awaiting = awaiting
        _drawn = State(initialValue: checked ? 1 : 0)
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: round ? 10 : 6, style: .continuous)
        let filled = checked && !awaiting
        shape
            .fill(awaiting ? tk.successSoft : filled ? tk.accent : tk.surface)
            .overlay(
                shape.strokeBorder(awaiting ? tk.success : filled ? tk.accent : tk.hairlineStrong, lineWidth: round ? 1.5 : 1)
            )
            .overlay {
                if filled {
                    // 웹 path "M2.5 6.2 4.8 8.5 9.5 3.8" (12×12 상자)
                    CheckMark()
                        .trim(from: 0, to: drawn)
                        .stroke(tk.accentInk, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                        .frame(width: 12, height: 12)
                }
            }
            .frame(width: 20, height: 20)
            .keyframeAnimator(initialValue: CGFloat(1), trigger: pops) { view, scale in
                view.scaleEffect(scale)
            } keyframes: { _ in
                // 살짝 눌렸다가 크게 튀고(0.11초 — 햅틱의 둘째 박자 "퐁") 제자리로 출렁
                KeyframeTrack {
                    CubicKeyframe(0.88, duration: 0.05)
                    SpringKeyframe(1.22, duration: 0.1, spring: .snappy)
                    SpringKeyframe(1, duration: 0.3, spring: .bouncy(duration: 0.3, extraBounce: 0.15))
                }
            }
            .animation(.easeOut(duration: 0.15), value: filled)
            .onChange(of: checked) { _, now in
                guard now, !reduce else { drawn = now ? 1 : 0; return }
                pops += 1
                drawn = 0
                withAnimation(.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.22)) { drawn = 1 }
            }
    }
}

private struct CheckMark: Shape {
    func path(in r: CGRect) -> Path {
        let s = r.width / 12
        var p = Path()
        p.move(to: CGPoint(x: 2.5 * s, y: 6.2 * s))
        p.addLine(to: CGPoint(x: 4.8 * s, y: 8.5 * s))
        p.addLine(to: CGPoint(x: 9.5 * s, y: 3.8 * s))
        return p
    }
}

// MARK: - 누르면 살짝 줄어드는 버튼 (웹 active:scale-90 / active:scale-[0.97])

struct PressScale: ButtonStyle {
    var scale: CGFloat = 0.9
    @Environment(\.accessibilityReduceMotion) private var reduce

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .contentShape(Rectangle())
            .scaleEffect(configuration.isPressed && !reduce ? scale : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

// MARK: - 버튼 (웹 Button — sm 40 / md 48, outline · primary · danger)

struct TLButtonStyle: ButtonStyle {
    enum Variant { case primary, outline, danger }
    enum Size { case sm, md }

    @Environment(\.tokens) private var tk
    @Environment(\.isEnabled) private var enabled
    var variant: Variant = .primary
    var size: Size = .md
    /// 폭을 꽉 채운다(웹 `w-full`). 바깥 `.frame(maxWidth:)`로는 버튼의 배경이 안 늘어난다.
    var fill = false

    func makeBody(configuration: Configuration) -> some View {
        /*
          모양은 전부 알약이다(웹 Button `rounded-full`). 주 버튼은 검정 알약 + 옅은 그림자,
          보조(outline)는 테두리 대신 연회색 알약 — 흰 카드 위에서 테두리 버튼은 카드 경계와 선이 두 겹으로 보였다.
          이름은 호출부를 건드리지 않으려고 그대로 둔다.
        */
        let (bg, fg): (Color, Color) = switch variant {
        case .primary: (tk.accent, tk.accentInk)
        case .outline: (tk.accentSoft, tk.ink)
        case .danger: (tk.danger, tk.dangerInk)
        }
        configuration.label
            .font(.tl(size == .sm ? 13 : 15, .medium))
            .foregroundStyle(fg)
            .padding(.horizontal, size == .sm ? 16 : 20)
            .frame(maxWidth: fill ? .infinity : nil, minHeight: size == .sm ? 40 : 48)
            .background(bg, in: Capsule())
            .shadow(color: variant == .primary && !tk.isDark ? .black.opacity(0.08) : .clear, radius: 6, y: 3)
            .opacity(enabled ? 1 : 0.4)
            .opacity(configuration.isPressed && variant == .primary ? 0.85 : 1)
            // 눌림은 빠르게 — 손가락이 닿은 순간 대답해야 눌렸다고 믿는다
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.14), value: configuration.isPressed)
    }
}

// MARK: - 입력 칸 (웹 Input — h-12 rounded-xl border-hairline bg-surface px-3.5 text-[16px])

struct TLField: ViewModifier {
    @Environment(\.tokens) private var tk
    var height: CGFloat = 48
    var trailingInset: CGFloat = 14

    func body(content: Content) -> some View {
        content
            .font(.tl(16))
            .foregroundStyle(tk.ink)
            .padding(.leading, 16)
            .padding(.trailing, trailingInset)
            .frame(minHeight: height)
            // 테두리 없는 연회색 칸(웹 Input `bg-canvas-soft rounded-2xl`) — 흰 카드 위에서 테두리 칸은 카드 경계와 선이 겹쳤다
            .background(tk.canvasSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

extension View {
    func tlField(height: CGFloat = 48, trailingInset: CGFloat = 14) -> some View {
        modifier(TLField(height: height, trailingInset: trailingInset))
    }
}

/// 자리 표시 글자도 토큰 색으로 — 기본 placeholder는 시스템 회색이라 테마를 안 따른다.
func placeholder(_ text: String, _ tk: ThemeTokens) -> Text {
    Text(text).foregroundStyle(tk.inkFaint)
}

// MARK: - 아바타 (웹 Avatar — 사진, 없으면 첫 글자 + id 해시 색)

struct AvatarView: View {
    let member: MemberSummary?
    var size: CGFloat = 32

    var body: some View {
        let name = member?.displayName ?? "?"
        Group {
            if let url = member?.avatarUrl.flatMap(URL.init(string:)) {
                RemoteImage(url: url) { initial(name) }
            } else {
                initial(name)
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
    }

    private func initial(_ name: String) -> some View {
        let c = Self.color(key: member?.avatarColor, seed: member?.userId ?? "")
        return ZStack {
            c.bg
            Text(BoardRules.initial(of: name))
                .font(.tl(size * 0.42, .semibold))
                .foregroundStyle(c.ink)
        }
    }

    /// 웹 `getAvatarColor` — 고른 색이 없으면 id에서 결정적으로. 해시는 UTF-16 단위로 같게 돈다.
    static func color(key: String?, seed: String) -> (bg: Color, ink: Color) {
        let palette = AvatarPalette.colors
        if let key, let found = palette.first(where: { $0.key == key }) { return (found.bg, found.ink) }
        guard !seed.isEmpty else { return (palette[0].bg, palette[0].ink) }
        var hash: UInt32 = 0
        for unit in seed.utf16 { hash = hash &* 31 &+ UInt32(unit) }
        let picked = palette[Int(hash % UInt32(palette.count))]
        return (picked.bg, picked.ink)
    }
}

// MARK: - 마감 (웹 dueState · formatRelativeDay · DuePill · DuePicker)

enum Due {
    enum State { case none, overdue, today, upcoming }

    static var kst: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Seoul")!
        c.locale = Locale(identifier: "ko_KR")
        return c
    }

    static func format(_ date: Date) -> String {
        let d = kst.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", d.year!, d.month!, d.day!)
    }

    static func today() -> String { format(Date()) }

    static func date(_ day: String) -> Date? {
        let p = day.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return kst.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }

    static func add(_ day: String, _ n: Int) -> String {
        guard let base = date(day), let moved = kst.date(byAdding: .day, value: n, to: base) else { return day }
        return format(moved)
    }

    static func state(_ due: String?) -> State {
        guard let due else { return .none }
        let today = today()
        return due < today ? .overdue : due == today ? .today : .upcoming
    }

    /// 웹 `showDueBadge` — 카드에는 오늘·앞으로의 마감만 띄운다. 지난 마감("어제"·"N일 지남")은
    /// 못 한 사정이 있는 일에 꾸중처럼 읽혔다. 지난 마감은 정렬(컬럼 맨 위)로만 드러난다.
    static func showsBadge(_ due: String?) -> Bool {
        guard let due else { return false }
        return due >= today()
    }

    /// 웹 `formatDueDay` — 마감 알약(고치는 버튼)의 글자. 지난 마감은 늦었다고 말하지 않고 날짜만("12월 14일")
    static func label(_ day: String) -> String {
        guard day < today(), let target = date(day) else { return relative(day) }
        return monthDay(target)
    }

    /// 웹 `formatMonthDay` — "1월 4일". "~까지"처럼 앞뒤에 말이 붙는 자리는 상대 날짜("In 7 days")가 아니라 이걸 쓴다
    static func monthDay(_ date: Date) -> String { Formatters.monthDay(AppLang.current).string(from: date) }

    /// 웹 `formatRelativeDay` — 7일 안은 "오늘·내일·모레·3일 전", 그 밖은 "2026. 10. 25."
    static func relative(_ day: String) -> String {
        guard let target = date(day), let now = date(today()) else { return day }
        let diff = kst.dateComponents([.day], from: now, to: target).day ?? 0
        if abs(diff) <= 7 {
            let text = Formatters.relative(AppLang.current).localizedString(from: DateComponents(day: diff))
            return AppLang.current == .en ? text.prefix(1).uppercased() + text.dropFirst() : text
        }
        return Formatters.absolute(AppLang.current).string(from: target)
    }

    /// 날짜 글자를 만드는 포매터는 만드는 비용이 커서 카드마다·그릴 때마다 새로 만들면 보드 한 번 그리는 데
    /// 수십 개가 생겼다(Time Profiler에서 이 화면 앱 코드 중 가장 무거웠다). 언어마다 하나씩 두고 다시 쓴다.
    /// 캐시는 락 안에서만 만진다(`@unchecked Sendable`의 근거). 포매터 자체는 화면 코드(메인 스레드)만 쓴다.
    private final class Formatters: @unchecked Sendable {
        private static let shared = Formatters()
        private let lock = NSLock()
        private var relatives: [AppLang: RelativeDateTimeFormatter] = [:]
        private var absolutes: [AppLang: DateFormatter] = [:]
        private var monthDays: [AppLang: DateFormatter] = [:]

        static func relative(_ lang: AppLang) -> RelativeDateTimeFormatter {
            shared.lock.withLock {
                if let f = shared.relatives[lang] { return f }
                let f = RelativeDateTimeFormatter()
                f.locale = AppLang.locale
                f.dateTimeStyle = .named
                f.calendar = kst
                shared.relatives[lang] = f
                return f
            }
        }

        static func monthDay(_ lang: AppLang) -> DateFormatter {
            shared.lock.withLock {
                if let f = shared.monthDays[lang] { return f }
                let f = DateFormatter()
                f.locale = AppLang.locale
                f.calendar = kst
                f.timeZone = kst.timeZone
                f.setLocalizedDateFormatFromTemplate("MMMd")
                shared.monthDays[lang] = f
                return f
            }
        }

        static func absolute(_ lang: AppLang) -> DateFormatter {
            shared.lock.withLock {
                if let f = shared.absolutes[lang] { return f }
                let f = DateFormatter()
                f.locale = AppLang.locale
                f.calendar = kst
                f.timeZone = kst.timeZone
                f.dateFormat = switch lang {
                case .ko: "yyyy. M. d."
                case .en: "MMM d, yyyy"
                case .ja: "yyyy/M/d"
                case .zh: "yyyy年M月d日"
                }
                shared.absolutes[lang] = f
                return f
            }
        }
    }
}

/// 마감 알약 — 접혀 있을 땐 한 줄(28pt), 누르면 그 자리에서 날짜 레일이 펼쳐진다.
/// 날짜를 고르면 곧바로 접는다(고른 값은 알약에 적힌다).
struct DuePillView: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    let value: String?
    let onChange: (String?) -> Void
    @Binding var open: Bool
    var height: CGFloat = 28
    var allowNone = true

    var body: some View {
        let state = Due.state(value)
        let label = value.map(Due.label) ?? tr("마감 없음", "No due date", "期限なし", "无截止日期")
        // 지난 마감도 색으로 다그치지 않는다 — 날짜만 적힌 보통 알약(웹 DuePill과 같다)
        let (bg, fg, border): (Color, Color, Color) = switch state {
        case .overdue: (tk.surface, tk.inkSecondary, tk.hairlineStrong)
        case .none: (.clear, tk.inkFaint, tk.hairlineStrong)
        default: (tk.surface, tk.ink, tk.hairlineStrong)
        }
        Button {
            Motion.run(Motion.quick, reduce: reduce) { open.toggle() }
        } label: {
            HStack(spacing: 4) {
                Image(systemName: "calendar").font(.system(size: 12)).opacity(0.7)
                Text(label).font(.tl(12, .medium)).monospacedDigit()
                Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
                    .rotationEffect(.degrees(open ? 180 : 0))
            }
            .foregroundStyle(fg)
            .padding(.horizontal, 10)
            .frame(height: height)
            .background(bg, in: Capsule())
            .overlay(Capsule().strokeBorder(border, style: StrokeStyle(lineWidth: 1, dash: state == .none ? [3, 2] : [])))
        }
        .buttonStyle(PressScale(scale: 0.97))
        .accessibilityLabel(tr("마감 \(label) · 눌러서 바꾸기", "Due \(label) — tap to change", "期限 \(label) · タップして変更", "截止 \(label) · 点击修改"))
    }

    /// 펼쳐진 레일 — 알약과 따로 둬서 부모가 다음 줄 전체 폭에 놓을 수 있게 한다.
    @ViewBuilder func rail() -> some View {
        if open {
            DuePicker(value: value, allowNone: allowNone) { next in
                onChange(next)
                Motion.run(Motion.quick, reduce: reduce) { open = false }
            }
            .transition(.opacity)
        }
    }
}

/// 날짜를 가로로 늘어놓고 밀어서 고른다 — 네이티브 DatePicker는 화면 절반을 덮는다.
/// 오늘을 기준으로 뒤로 2주, 앞으로 석 달. 열릴 때 고른 날짜가 가운데 온다.
struct DuePicker: View {
    @Environment(\.tokens) private var tk
    let value: String?
    var allowNone = true
    /// 범위를 세는 기준일(없으면 오늘). "오늘/어제/내일" 라벨은 늘 실제 오늘 기준.
    var anchor: String? = nil
    var pastDays = 14
    var futureDays = 90
    let onChange: (String?) -> Void

    var body: some View {
        let today = Due.today()
        let from = anchor ?? today
        let dates = (-pastDays...futureDays).map { Due.add(from, $0) }
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    if allowNone {
                        Button { onChange(nil) } label: {
                            Text(tr("마감 없음", "No due date", "期限なし", "无截止日期")).font(.tl(13, .medium))
                                .padding(.horizontal, 12)
                                .frame(height: 44)
                                .foregroundStyle(value == nil ? tk.accentInk : tk.inkFaint)
                                .background(value == nil ? tk.accent : tk.surface, in: RoundedRectangle(cornerRadius: 12))
                                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(value == nil ? tk.accent : tk.hairline))
                        }
                        .buttonStyle(PressScale(scale: 0.94))
                        .id("none")
                    }
                    ForEach(dates, id: \.self) { date in cell(date, today: today) }
                }
                .padding(.vertical, 2)
            }
            .onAppear { proxy.scrollTo(value ?? today, anchor: .center) }
        }
    }

    private func cell(_ date: String, today: String) -> some View {
        let active = value == date
        let isToday = date == today
        let diff = date == today ? 0 : date == Due.add(today, 1) ? 1 : date == Due.add(today, -1) ? -1 : nil
        let parts = date.split(separator: "-").compactMap { Int($0) }
        let top = parts.count == 3 ? "\(parts[1])/\(parts[2])" : date
        let bottom: String = switch diff {
        case 0: tr("오늘", "Today", "今日", "今天")
        case 1: tr("내일", "Tomorrow", "明日", "明天")
        case -1: tr("어제", "Yesterday", "昨日", "昨天")
        default: Due.date(date).map { $0.formatted(.dateTime.weekday(.abbreviated).locale(AppLang.locale)) } ?? ""
        }
        return Button { onChange(date) } label: {
            VStack(spacing: 0) {
                Text(top).font(.tl(13, !active && isToday ? .semibold : .regular)).monospacedDigit()
                Text(bottom).font(.tl(10)).foregroundStyle(active ? tk.accentInk.opacity(0.7) : tk.inkFaint)
            }
            .foregroundStyle(active ? tk.accentInk : tk.ink)
            .frame(width: 56, height: 44)
            .background(active ? tk.accent : tk.surface, in: RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(active ? tk.accent : isToday ? tk.hairlineStrong : tk.hairline)
            )
        }
        .buttonStyle(PressScale(scale: 0.94))
        .id(date)
        .accessibilityLabel(date)
    }
}

// MARK: - 설정형 화면의 카드 (웹 Card — rounded-2xl border-hairline bg-surface p-5)

struct PageCard<Content: View>: View {
    @Environment(\.tokens) private var tk
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .padding(20)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(tk.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).strokeBorder(tk.hairline))
    }
}

// MARK: - 화면 아래 토스트 (3초 뒤 사라진다)

struct Toast: View {
    @Environment(\.tokens) private var tk
    @Binding var message: String?

    var body: some View {
        if let message {
            // 검정 알약(웹 sonner — 어두운 테마에선 accent가 뒤집혀 흰 알약). 엄지가 있는 화면 아래에서 올라온다
            Text(message).font(.tl(14, .medium)).foregroundStyle(tk.accentInk)
                .padding(.horizontal, 18).frame(minHeight: 44)
                .background(tk.accent, in: Capsule())
                .shadow(color: .black.opacity(tk.isDark ? 0 : 0.12), radius: 16, y: 8)
                .padding(.horizontal, 16).padding(.bottom, 24)
                .transition(.opacity)
                .task(id: message) {
                    try? await Task.sleep(for: .seconds(3))
                    if self.message == message { self.message = nil }
                }
        }
    }
}

// MARK: - 목록 행 — 누르는 동안만 canvas-soft (웹 active:bg-canvas-soft)

struct RowPressStyle: ButtonStyle {
    @Environment(\.tokens) private var tk
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background(configuration.isPressed ? tk.canvasSoft : .clear, in: RoundedRectangle(cornerRadius: 12))
    }
}


// MARK: 스켈레톤

/// 불러오는 중인 자리 — 은은하게 깜빡여 "멈춘 게 아니라 오는 중"임을 알린다.
/// 앱 전체가 같은 박자를 쓴다(웹 `animate-pulse`와 같은 역할). 모션 줄이기를 켜면 깜빡이지 않는다.
///
/// **`withAnimation(.repeatForever)`로 만들지 말 것.** 그 트랜잭션이 스켈레톤이 빠지는 순간까지 따라가서,
/// 데이터가 왔는데도 스켈레톤이 바로 안 사라지고 깜빡이며 남아 있었다(실기기). 시계로 투명도를 직접 계산하면
/// 걸려 있는 애니메이션이 없으니 빠지는 순간 그대로 사라진다.
struct SkeletonPulse: ViewModifier {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// 한 번 밝아졌다 어두워지는 시간
    private static let period = 1.8

    func body(content: Content) -> some View {
        Group {
            if reduceMotion {
                content
            } else {
                TimelineView(.animation) { ctx in
                    let t = ctx.date.timeIntervalSinceReferenceDate
                    // 0.55 ↔ 1 사이를 부드럽게 오간다
                    content.opacity(0.775 + 0.225 * cos(2 * .pi * t / Self.period))
                }
            }
        }
        .transition(.identity)
        .accessibilityLabel(tr("불러오는 중", "Loading", "読み込み中", "正在加载"))
    }
}

extension View {
    func skeletonPulse() -> some View { modifier(SkeletonPulse()) }
}


/// todolight 로고 — 홈 화면 아이콘과 **같은 그림**(흰 판 위 검은 삼각형, 웹 `LogoMark`·`lib/app-icon.tsx`와 같은 좌표).
/// 테마 토큰을 쓰지 않는다: 어두운 테마에서도 흰 판이어야 홈 화면에서 본 그 아이콘으로 알아본다.
struct LogoMark: View {
    @Environment(\.tokens) private var tk
    let size: CGFloat

    var body: some View {
        RoundedRectangle(cornerRadius: size * 0.225, style: .continuous)
            .fill(Color.white)
            .overlay(RoundedRectangle(cornerRadius: size * 0.225, style: .continuous).strokeBorder(tk.hairline))
            .overlay(Triangle().fill(Self.ink).overlay(Triangle().stroke(Self.ink, style: .init(lineWidth: size * 0.56 * 0.13, lineCap: .round, lineJoin: .round)))
                .frame(width: size * 0.56, height: size * 0.56))
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }

    private static let ink = Color(red: 0x14 / 255, green: 0x12 / 255, blue: 0x0f / 255)

    /// 100×100 상자의 (19,53) (40,75) (83,25)
    private struct Triangle: Shape {
        func path(in r: CGRect) -> Path {
            func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + r.width * x / 100, y: r.minY + r.height * y / 100) }
            var path = Path()
            path.move(to: p(19, 53)); path.addLine(to: p(40, 75)); path.addLine(to: p(83, 25)); path.closeSubpath()
            return path
        }
    }
}

/// 누르면 사진을 바꾸는 사진 — 없으면 바로 고르기, 있으면 「다른 사진 고르기 · 사진 지우기」 — 프로필 사진과 조직 아이콘이 같이 쓴다(웹 `EditablePhoto`).
///
/// 예전엔 사진 옆에 「사진 바꾸기」·「삭제」 버튼 두 개를 늘어놓았다. 어쩌다 한 번 하는 일이 카드 한 줄을
/// 통째로 차지했고, 빨간 동작이 아닌데도 「삭제」가 늘 눈에 걸렸다. 사진 자체가 버튼이고 오른쪽 아래
/// 카메라 표시가 "누를 수 있다"를 알린다. 올리는 동안은 스피너 대신 사진이 은은하게 깜빡인다.
struct EditablePhoto<Photo: View>: View {
    @Environment(\.tokens) private var tk
    let hasPhoto: Bool
    let uploading: Bool
    /// 주면 메뉴 맨 위에 「사진 크게 보기」가 뜬다
    var viewUrl: URL? = nil
    var viewName = ""
    @Binding var item: PhotosPickerItem?
    let onRemove: () -> Void
    @ViewBuilder let photo: Photo

    @State private var menuOpen = false
    @State private var pickerOpen = false
    @State private var viewing = false

    var body: some View {
        // 사진이 없으면 고를 것뿐이니 바로 고르기를 연다 — 메뉴는 고를 게 둘일 때만
        Button { if hasPhoto { menuOpen = true } else { pickerOpen = true } } label: {
            photo
                .opacity(uploading ? 0.5 : 1)
                .modifier(PulseIf(active: uploading))
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: "camera.fill")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(tk.ink)
                        .frame(width: 22, height: 22)
                        .background(tk.surface, in: Circle())
                        .overlay(Circle().strokeBorder(tk.hairlineStrong))
                        .offset(x: 3, y: 3)
                }
        }
        .buttonStyle(PressScale(scale: 0.94))
        .disabled(uploading)
        .accessibilityLabel(hasPhoto ? tr("사진 바꾸기", "Change photo", "写真を変更", "更换照片") : tr("사진 올리기", "Upload photo", "写真をアップロード", "上传照片"))
        .confirmationDialog(tr("사진", "Photo", "写真", "照片"), isPresented: $menuOpen, titleVisibility: .hidden) {
            if viewUrl != nil {
                Button(tr("사진 크게 보기", "View photo", "写真を大きく表示", "查看大图")) { PhotoViewer.present($viewing) }
            }
            Button(tr("다른 사진 고르기", "Choose another photo", "別の写真を選ぶ", "选择其他照片")) { pickerOpen = true }
            Button(tr("사진 지우기", "Remove photo", "写真を削除", "删除照片"), role: .destructive, action: onRemove)
            Button(tr("취소", "Cancel", "キャンセル", "取消"), role: .cancel) {}
        }
        .photosPicker(isPresented: $pickerOpen, selection: $item, matching: .images)
        .fullScreenCover(isPresented: $viewing) {
            if let viewUrl { PhotoViewer(url: viewUrl, name: viewName) }
        }
    }

    private struct PulseIf: ViewModifier {
        let active: Bool
        func body(content: Content) -> some View {
            if active { content.skeletonPulse() } else { content }
        }
    }
}

// MARK: - 프로필 사진 크게 보기 (웹 PhotoViewer · PhotoZoomButton)

/// 어디를 눌러도 닫힌다. `fullScreenCover`로 띄운다 — 시트 안에서도 화면 전체를 덮어야 한다.
struct PhotoViewer: View {
    let url: URL
    let name: String

    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var shown = false

    /// 아래에서 올라오는 기본 전환을 끄고 연다 — 나타나는 모양은 이 뷰가 직접 그린다
    static func present(_ open: Binding<Bool>) {
        withoutAnimation { open.wrappedValue = true }
    }

    var body: some View {
        VStack(spacing: 20) {
            RemoteImage(url: url) { Color.white.opacity(0.12) }
                .aspectRatio(1, contentMode: .fit)
                .frame(maxWidth: 380)
                .clipShape(RoundedRectangle(cornerRadius: 32, style: .continuous))
                .scaleEffect(shown || reduce ? 1 : 0.86)
                .accessibilityElement()
                .accessibilityAddTraits(.isImage)
                .accessibilityLabel(name)
            // 바탕이 테마와 무관하게 늘 어둡다 — 글자도 늘 흰색이다
            Text(name).font(.tl(17, .bold)).foregroundStyle(.white).lineLimit(1)
            Button(action: close) {
                Text(tr("닫기", "Close", "閉じる", "关闭"))
                    .font(.tl(15, .medium)).foregroundStyle(.white)
                    .padding(.horizontal, 24).frame(minHeight: 48)
                    .background(.white.opacity(0.15), in: Capsule())
            }
            .buttonStyle(PressScale(scale: 0.97))
        }
        .padding(.horizontal, 24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black.opacity(0.8).ignoresSafeArea())
        .contentShape(Rectangle())
        .onTapGesture(perform: close)
        .opacity(shown ? 1 : 0)
        .presentationBackground(.clear)
        .accessibilityAction(.escape, close)
        .onAppear { Motion.run(Motion.cardSpring, reduce: reduce) { shown = true } }
    }

    private func close() {
        guard !reduce else { return Self.withoutAnimation { dismiss() } }
        withAnimation(Motion.quick) { shown = false } completion: {
            Self.withoutAnimation { dismiss() }
        }
    }

    private static func withoutAnimation(_ body: () -> Void) {
        var t = Transaction()
        t.disablesAnimations = true
        withTransaction(t, body)
    }
}

/// 누르면 사진이 크게 뜨는 아바타. 사진이 없으면 그냥 아바타다 — 첫 글자는 키워 봐야 볼 것이 없다.
/// `pad`만큼 탭 영역을 넓히되 자리는 그대로 둔다.
struct ZoomableAvatar: View {
    let member: MemberSummary
    var size: CGFloat = 32
    var pad: CGFloat = 6
    @State private var viewing = false

    var body: some View {
        if let url = member.avatarUrl.flatMap(URL.init(string:)) {
            Button { PhotoViewer.present($viewing) } label: {
                AvatarView(member: member, size: size).padding(pad)
            }
            .buttonStyle(PressScale(scale: 0.94))
            .padding(-pad)
            .accessibilityLabel(tr("\(member.displayName)님의 사진 크게 보기", "View \(member.displayName)’s photo", "\(member.displayName)さんの写真を大きく表示", "查看 \(member.displayName) 的头像大图"))
            .fullScreenCover(isPresented: $viewing) { PhotoViewer(url: url, name: member.displayName) }
        } else {
            AvatarView(member: member, size: size)
        }
    }
}

// MARK: - 원격 사진 (아바타·조직 아이콘)

/// `AsyncImage` 대신 쓴다. AsyncImage는 받은 그림을 기억하지 않아서 다시 그려질 때마다 첫 글자로
/// 돌아갔다가 다시 받고, 받는 도중 뷰가 다시 만들어지면(보드는 실시간·낙관적 반영으로 자주 그렇다)
/// 요청이 취소된 채 **실패 상태로 굳어** 앱을 다시 켤 때까지 첫 글자만 보였다.
/// 여기서는 주소별로 메모리에 들고(`ImageMemo`), 주소가 바뀌면 `task(id:)`가 새로 받고,
/// 취소로 끝났으면 다음에 나타날 때 다시 받는다.
struct RemoteImage<Placeholder: View>: View {
    let url: URL
    @ViewBuilder var placeholder: () -> Placeholder
    @State private var loaded: (url: URL, image: UIImage)?

    var body: some View {
        let image = loaded?.url == url ? loaded?.image : ImageMemo.shared.image(for: url)
        Group {
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                placeholder()
            }
        }
        .task(id: url) {
            // 캐시에 이미 있어도 그냥 돌아가면 안 된다 — 이 뷰의 body가 캐시가 비어 있을 때 먼저 그려졌고
            // (LazyHStack이 옆 컬럼을 미리 그리는 동안 칩이 같은 사진을 받아 둔 경우) NSCache는 관찰되지
            // 않아서, state를 안 건드리면 다시 그려질 계기가 없어 이니셜이 영영 남는다.
            if let hit = ImageMemo.shared.image(for: url) {
                if loaded?.url != url { loaded = (url, hit) }
                return
            }
            if let image = await ImageMemo.shared.load(url), !Task.isCancelled { loaded = (url, image) }
        }
    }
}

/// 주소 → 그림. 사진 주소 끝에 `?v=시각`이 붙어 있어 바뀐 사진은 늘 새 주소다 — 무효화할 일이 없다.
@MainActor
final class ImageMemo {
    static let shared = ImageMemo()
    private let cache = NSCache<NSURL, UIImage>()
    private var inFlight: [URL: Task<UIImage?, Never>] = [:]

    init() { cache.countLimit = 200 }

    func image(for url: URL) -> UIImage? { cache.object(forKey: url as NSURL) }

    /// 방금 올린 사진처럼 이미 손에 든 그림 — 내려받기를 건너뛰고 바로 그린다
    func put(_ image: UIImage, for url: URL) { cache.setObject(image, forKey: url as NSURL) }

    /// 같은 주소를 여러 칸이 동시에 부르면 요청은 하나만 나간다.
    /// 요청 자체는 부른 뷰와 따로 돈다 — 뷰가 사라져도 끝까지 받아 두어 다음에 바로 그린다.
    func load(_ url: URL) async -> UIImage? {
        if let hit = image(for: url) { return hit }
        if let running = inFlight[url] { return await running.value }
        let task = Task<UIImage?, Never> {
            guard let (data, response) = try? await URLSession.shared.data(from: url),
                  (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true,
                  let image = UIImage(data: data) else { return nil }
            return image
        }
        inFlight[url] = task
        let image = await task.value
        inFlight[url] = nil
        if let image { cache.setObject(image, forKey: url as NSURL) }
        return image
    }
}
