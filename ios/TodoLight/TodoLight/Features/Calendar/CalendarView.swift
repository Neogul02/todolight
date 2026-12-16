import SwiftUI
import TodoLightKit

/// 달력 — 웹 `app/(app)/calendar/CalendarView.tsx`. 보드가 "누가 무엇을 들고 있나"라면 이건
/// "언제 몰려 있나"다. 월 격자(담당자 색 점 + 일정 띠) 아래에 고른 날의 목록이 늘 붙어 있다.
struct CalendarView: View {
    @Environment(\.tokens) private var tk
    @Environment(\.accessibilityReduceMotion) private var reduce
    let board: BoardStore
    let store: CalendarStore
    let onHandoff: (Todo) -> Void

    @State private var month = String(Due.today().prefix(7))
    @State private var selected = Due.today()
    @State private var direction = 0
    /// 목록 높이(화면 비율). 2단 스냅 — 그보다 올리면 달력 칸이 숫자도 겨우 들어가는 높이가 된다
    @State private var ratio: CGFloat = 0.24
    @State private var dragStart: CGFloat?
    @State private var editing: OrgEvent?
    @State private var sheetOpen = false

    private static let snaps: [CGFloat] = [0.24, 0.5]
    private static let maxLanes = 3
    private static let gap: CGFloat = 4
    /// 주 줄 사이 간격
    private static let rowGap: CGFloat = 6
    /// 띠가 시작하는 높이 — 숫자(6 + 20) + 점 줄(4 + 5) 아래. 점이 없는 날도 같은 높이라 띠 줄이 주 안에서 들쭉날쭉하지 않다
    private static let barTop: CGFloat = 37
    private static let barH: CGFloat = 14
    private static let laneStep: CGFloat = 16
    private static let tabBarInset: CGFloat = 84
    private static var weekdaySymbols: [String] {
        var c = Calendar(identifier: .gregorian)
        c.locale = AppLang.locale
        return c.shortWeekdaySymbols
    }

    /// 목록을 크게 펴면 칸이 납작해진다 — 그때는 띠 대신 점으로 바꾼다
    private var expanded: Bool { ratio > Self.snaps[0] + 0.05 }

    /// 줄 높이에 실제로 들어가는 띠 줄 수. 예전엔 띠를 고정 3줄로 그려서, 칸이 그보다 낮은 기기·달
    /// (6주짜리 달, 작은 화면)에서 셋째 띠가 다음 주 줄 위로 흘러넘쳐 다음 주 날짜를 덮었다.
    private static func lanesThatFit(rowH: CGFloat) -> Int {
        let fit = Int(((rowH - barTop - 2) + (laneStep - barH)) / laneStep)
        return max(0, min(maxLanes, fit))
    }
    private var today: String { Due.today() }

    var body: some View {
        GeometryReader { geo in
            VStack(spacing: 0) {
                header
                weekdayRow
                monthGrid
                    .frame(maxHeight: .infinity)
                    .gesture(swipe)
                // 탭바 알약이 목록 아래를 덮으므로 그 높이만큼 더 준다 — 비율은 "보이는 목록"의 몫이다
                panel(height: geo.size.height * ratio + Self.tabBarInset)
            }
            .padding(.horizontal, 12)
        }
        // 처음 열릴 때는 패널이 미는 중이다 — 응답이 그 사이에 와서 격자를 다시 그리면 미는 게 끊긴다.
        // 미는 시간(0.24초)만큼 기다렸다 부른다
        .task {
            try? await Task.sleep(for: .milliseconds(260))
            await store.load()
        }
        .sheet(isPresented: $sheetOpen) {
            EventSheet(
                event: editing,
                defaultDate: selected,
                canDelete: editing.map { $0.createdBy == board.userId || board.isManager } ?? false,
                store: store
            )
        }
    }

    // MARK: 머리 — ‹ 2026년 10월 [오늘] ›

    private var header: some View {
        HStack {
            arrow("chevron.left", label: tr("이전 달", "Previous month", "前の月", "上个月")) { shift(-1) }
            Spacer()
            HStack(spacing: 8) {
                Text(monthLabel).font(.tlTitle).foregroundStyle(tk.ink).monospacedDigit()
                if month != today.prefix(7) {
                    Button(tr("오늘", "Today", "今日", "今天"), action: goToday)
                        .font(.tl(12, .medium)).foregroundStyle(tk.inkMuted)
                        .padding(.horizontal, 8).frame(height: 28)
                        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(tk.hairline))
                        .buttonStyle(PressScale(scale: 0.95))
                }
            }
            Spacer()
            arrow("chevron.right", label: tr("다음 달", "Next month", "次の月", "下个月")) { shift(1) }
        }
        .padding(.bottom, 8)
    }

    private func arrow(_ icon: String, label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 16, weight: .medium)).foregroundStyle(tk.inkMuted)
                .frame(width: 40, height: 40)
        }
        .buttonStyle(PressScale())
        .accessibilityLabel(label)
    }

    /// 일요일만 붉게 — 한국 달력의 관습이라 배우지 않아도 읽힌다
    private var weekdayRow: some View {
        HStack(spacing: Self.gap) {
            // 요일 이름은 고른 언어의 달력에서 — 0 = 일요일
            ForEach(Array(Self.weekdaySymbols.enumerated()), id: \.offset) { i, w in
                Text(w).font(.tl(11, .medium))
                    .foregroundStyle(i == 0 ? tk.danger.opacity(0.7) : tk.inkFaint)
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(.vertical, 4)
    }

    // MARK: 월 격자

    private var monthGrid: some View {
        let days = CalendarMath.grid(month)
        let weeks = stride(from: 0, to: days.count, by: 7).map { Array(days[$0..<$0 + 7]) }
        let lanes = CalendarMath.lanes(store.events)
        let todosByDate = Dictionary(grouping: visibleTodos.filter { $0.dueDate != nil }, by: { $0.dueDate! })

        return GeometryReader { geo in
            let cellW = (geo.size.width - Self.gap * 6) / 7
            // 줄 높이를 직접 나눠 준다 — 띠는 offset으로 얹혀 레이아웃 크기에 안 잡히므로,
            // 줄 높이를 알아야 몇 줄까지 그려도 다음 주를 안 덮는지 셀 수 있다
            let rowH = max(0, (geo.size.height - Self.rowGap * CGFloat(weeks.count - 1)) / CGFloat(max(weeks.count, 1)))
            let laneCount = expanded ? 0 : Self.lanesThatFit(rowH: rowH)
            VStack(spacing: Self.rowGap) {
                ForEach(Array(weeks.enumerated()), id: \.offset) { _, week in
                    ZStack(alignment: .topLeading) {
                        HStack(spacing: Self.gap) {
                            ForEach(Array(week.enumerated()), id: \.offset) { _, day in
                                cell(day, todos: day.flatMap { todosByDate[$0] } ?? [],
                                     lanes: lanes, laneCount: laneCount)
                                    .frame(width: cellW)
                            }
                        }
                        // 띠는 칸 위에 따로 얹는다 — 칸의 자식으로 두면 다음 칸 배경에 가려지고,
                        // 클릭을 받으면 28일을 눌러도 띠가 시작한 23일이 선택된다(웹 pointer-events-none)
                        if laneCount > 0 {
                            bars(week: week, lanes: lanes, laneCount: laneCount, cellW: cellW)
                                .allowsHitTesting(false)
                                .padding(.top, Self.barTop)
                        }
                    }
                    .frame(height: rowH, alignment: .top)
                }
            }
            .id(month)
            .transition(reduce ? .opacity : .asymmetric(
                insertion: .opacity.combined(with: .offset(x: CGFloat(direction) * 32)),
                removal: .opacity.combined(with: .offset(x: CGFloat(direction) * -32))
            ))
        }
    }

    private func cell(_ day: String?, todos: [Todo], lanes: [String: Int], laneCount: Int) -> some View {
        Group {
            if let day {
                let isSel = day == selected
                let isToday = day == today
                let remaining = todos.filter { $0.status != .done }
                let dayEvents = store.events.filter { $0.startDate <= day && day <= $0.endDate }
                // 띠로 못 그린 일정(줄이 모자라거나 넷째 줄 이후)은 점으로 남긴다 — 조용히 사라지면 그 날이 비어 보인다
                let hidden = dayEvents.filter { (lanes[$0.id] ?? Self.maxLanes) >= laneCount }
                Button { selected = day } label: {
                    VStack(spacing: 4) {
                        // 고른 날만 채운 원 — 오늘은 색과 굵기로만(채운 원은 언제나 하나뿐이어야 헷갈리지 않는다)
                        Text("\(Int(day.suffix(2)) ?? 0)")
                            .font(.tl(13, isSel ? .semibold : isToday ? .bold : .regular)).monospacedDigit()
                            .foregroundStyle(isSel ? tk.accentInk : isToday ? tk.accent
                                             : CalendarMath.weekday(day) == 0 ? tk.danger.opacity(0.8) : tk.ink)
                            // 글자를 키우면 두 자리 수가 원 가장자리에 닿는다 — 좌우 여유를 둔다(기본 크기에선 20 안에 들어가 그대로다)
                            .padding(.horizontal, 3)
                            .frame(minWidth: 20, minHeight: 20)
                            .background(isSel ? tk.accent : .clear, in: Capsule())
                        // 남은 할 일을 담당자 색 점으로 — 점 개수가 곧 개수, 색이 곧 사람
                        // 띠가 그려지는 동안 못 그린 일정은 이 줄 끝에 붙인다 — 아래는 띠 자리라 새 줄을 열 수 없다
                        let inlineEvents = laneCount > 0 ? Array(hidden.prefix(2)) : []
                        if !remaining.isEmpty || !inlineEvents.isEmpty {
                            HStack(spacing: 3) {
                                ForEach(remaining.prefix(3)) { t in
                                    Circle().fill(AvatarView.color(key: board.member(t.ownerId)?.avatarColor, seed: t.ownerId).bg)
                                        .frame(width: 5, height: 5)
                                }
                                if remaining.count > 3 {
                                    Text("+\(remaining.count - 3)").font(.tl(8, .semibold)).foregroundStyle(tk.inkFaint)
                                }
                                ForEach(inlineEvents) { e in
                                    Circle().fill(Color(hex: EventColors.of(e.color).bar)).frame(width: 5, height: 5)
                                }
                            }
                            .frame(height: 5)
                        }
                        if laneCount == 0 && !hidden.isEmpty {
                            HStack(spacing: 3) {
                                ForEach(hidden.prefix(4)) { e in
                                    Circle().fill(Color(hex: EventColors.of(e.color).bar)).frame(width: 5, height: 5)
                                }
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(.top, 6)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(isSel ? tk.accentSoft : .clear, in: RoundedRectangle(cornerRadius: 12))
                    .contentShape(Rectangle())
                }
                // 칸을 줄이지 않고 배경만 깐다 — 칸이 줄면 위에 얹힌 띠(따로 그린다)와 어긋나 보인다
                .buttonStyle(RowPressStyle())
                .accessibilityLabel(describe(day, remaining: remaining.count, events: dayEvents))
                .accessibilityAddTraits(isSel ? .isSelected : [])
            } else {
                Color.clear
            }
        }
    }

    private func bars(week: [String?], lanes: [String: Int], laneCount: Int, cellW: CGFloat) -> some View {
        let segs = CalendarMath.segments(week: week, month: month, events: store.events, lanes: lanes)
        return ZStack(alignment: .topLeading) {
            ForEach(segs.filter { $0.lane < laneCount }) { s in
                let c = EventColors.of(s.event.color)
                let width = cellW * CGFloat(s.span) + Self.gap * CGFloat(s.span - 1)
                Text(s.event.title)
                    .font(.tl(9, .medium)).lineLimit(1)
                    .foregroundStyle(Color(hex: c.ink))
                    .padding(.horizontal, 6)
                    .frame(width: width, height: Self.barH, alignment: .leading)
                    .background(Color(hex: c.bar), in: UnevenRoundedRectangle(
                        topLeadingRadius: s.roundStart ? Self.barH / 2 : 0, bottomLeadingRadius: s.roundStart ? Self.barH / 2 : 0,
                        bottomTrailingRadius: s.roundEnd ? Self.barH / 2 : 0, topTrailingRadius: s.roundEnd ? Self.barH / 2 : 0
                    ))
                    .offset(x: CGFloat(s.column) * (cellW + Self.gap), y: CGFloat(s.lane) * Self.laneStep)
            }
        }
    }

    // MARK: 아래 목록 패널

    private func panel(height: CGFloat) -> some View {
        let dayTodos = (visibleTodosByDate[selected] ?? []).sorted { ($0.status == .done ? 1 : 0) < ($1.status == .done ? 1 : 0) }
        let dayEvents = store.events.filter { $0.startDate <= selected && selected <= $0.endDate }
        let undated = visibleTodos.filter { $0.dueDate == nil }

        return VStack(spacing: 0) {
            handle
            Rectangle().fill(tk.hairline).frame(height: 1)
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(selectedLabel).font(.tl(15, .semibold)).foregroundStyle(tk.ink)
                    Text(tr("일정 \(dayEvents.count) · 할 일 \(dayTodos.count)", "\(plural(dayEvents.count, "event")) · \(plural(dayTodos.count, "to-do"))", "予定 \(dayEvents.count) · タスク \(dayTodos.count)", "日程 \(dayEvents.count) · 待办 \(dayTodos.count)")).font(.tl(11)).foregroundStyle(tk.inkFaint)
                }
                Spacer()
                // 글자 버튼 대신 「+」 하나 — 날짜 머리줄 옆에서 자리를 덜 먹는다(웹과 같다)
                Button {
                    editing = nil
                    sheetOpen = true
                } label: {
                    Image(systemName: "plus").font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(tk.ink)
                        .frame(width: 40, height: 40)
                        .background(tk.surface, in: Circle())
                        .overlay(Circle().strokeBorder(tk.hairlineStrong))
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(PressScale(scale: 0.9))
                .accessibilityLabel(tr("일정 추가", "Add event", "予定を追加", "添加日程"))
            }
            .padding(.vertical, 10)

            ScrollView {
                VStack(spacing: 6) {
                    ForEach(dayEvents) { eventRow($0) }
                    if dayTodos.isEmpty && dayEvents.isEmpty {
                        Text(tr("이 날은 비어 있어요", "Nothing on this day", "この日は何もありません", "这一天没有安排")).font(.tlCaption).foregroundStyle(tk.inkFaint).padding(.vertical, 24)
                    }
                    ForEach(dayTodos) { todoRow($0) }
                    if !undated.isEmpty {
                        Rectangle().fill(tk.hairline).frame(height: 1).padding(.top, 14)
                        Text(tr("마감 없음 · \(undated.count)건", "No due date · \(undated.count)", "期限なし · \(undated.count)件", "无截止日期 · \(undated.count) 项")).font(.tl(13, .semibold)).foregroundStyle(tk.inkSecondary)
                            .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 6)
                        ForEach(undated) { todoRow($0) }
                    }
                }
                .padding(.bottom, 96)
            }
        }
        .frame(height: max(height, 160))
    }

    /// 손잡이 — 끌어서 2단 사이를 오가고, 누르기만 해도 다음 단으로 간다.
    /// 놓으면 **시작한 칸의 바로 옆 칸**으로 붙는다(가장 가까운 칸이면 크게 움직였을 때 두 칸을 뛴다).
    private var handle: some View {
        Capsule().fill(tk.canvasSoft)
            .overlay(Capsule().strokeBorder(tk.hairline))
            .overlay(Capsule().fill(tk.inkFaint.opacity(0.6)).frame(width: 28, height: 3))
            .frame(width: 56, height: 18)
            .frame(maxWidth: .infinity, minHeight: 44)
            .contentShape(Rectangle())
            .onTapGesture { snap(to: ratio < Self.snaps[1] ? Self.snaps[1] : Self.snaps[0]) }
            .gesture(
                DragGesture()
                    .onChanged { v in
                        let start = dragStart ?? ratio
                        dragStart = start
                        // 위로 끌면 목록이 커진다. 화면 높이 대략 800 기준 비율
                        ratio = min(max(start - v.translation.height / 800, Self.snaps[0]), Self.snaps[1])
                    }
                    .onEnded { v in
                        let start = dragStart ?? ratio
                        dragStart = nil
                        let up = v.translation.height < -8, down = v.translation.height > 8
                        snap(to: up ? Self.snaps[1] : down ? Self.snaps[0] : start)
                    }
            )
            .accessibilityLabel(tr("목록 크기 조절", "Resize the list", "リストの大きさを調整", "调整列表大小"))
            .accessibilityAddTraits(.isButton)
    }

    private func snap(to value: CGFloat) {
        Motion.run(.easeOut(duration: 0.3), reduce: reduce) { ratio = value }
    }

    private func eventRow(_ e: OrgEvent) -> some View {
        Button {
            editing = e
            sheetOpen = true
        } label: {
            HStack(spacing: 10) {
                Capsule().fill(Color(hex: EventColors.of(e.color).bar)).frame(width: 4, height: 32)
                VStack(alignment: .leading, spacing: 2) {
                    Text(e.title).font(.tl(14)).foregroundStyle(tk.ink).lineLimit(1)
                    Text(range(e)).font(.tl(11)).foregroundStyle(tk.inkFaint)
                }
                Spacer()
            }
            .padding(.horizontal, 12).padding(.vertical, 10)
            .background(tk.surface, in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(tk.hairline))
        }
        .buttonStyle(PressScale(scale: 0.98))
    }

    private func todoRow(_ t: Todo) -> some View {
        let done = t.status == .done
        let owner = board.member(t.ownerId)
        return HStack(spacing: 10) {
            Button {
                // 남의 할 일을 끝내는 건 대신 처리 — 메모를 반드시 받는다
                // 남이 끝낸 내 할 일의 체크는 "봤다" — 완료를 풀지 않는다(보드와 같다)
                if t.ownerId == board.userId && t.isAwaitingOwner { board.acknowledge(t) }
                else if !done && t.ownerId != board.userId { onHandoff(t) } else { board.toggle(t) }
            } label: { CheckBox(checked: done, round: true, awaiting: t.ownerId == board.userId && t.isAwaitingOwner) }
                .buttonStyle(PressScale())
                .accessibilityLabel(done ? tr("완료 취소", "Mark not done", "完了を取り消す", "取消完成") : tr("완료", "Mark done", "完了にする", "完成"))
            AvatarView(member: owner, size: 24)
            VStack(alignment: .leading, spacing: 1) {
                Text(t.title).font(.tl(14)).strikethrough(done, color: tk.inkFaint)
                    .foregroundStyle(done ? tk.inkFaint : tk.ink).lineLimit(1)
                Text(owner?.displayName ?? tr("알 수 없음", "Unknown", "不明", "未知")).font(.tl(11)).foregroundStyle(tk.inkFaint)
            }
            Spacer()
        }
        .padding(.horizontal, 12).padding(.vertical, 10)
        .background(tk.surface, in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(tk.hairline))
        .animation(reduce ? nil : Motion.quick, value: done)
    }

    // MARK: 계산·동작

    private var visibleTodos: [Todo] {
        board.showDone ? board.todos : board.todos.filter { $0.status != .done }
    }

    private var visibleTodosByDate: [String: [Todo]] {
        Dictionary(grouping: visibleTodos.filter { $0.dueDate != nil }, by: { $0.dueDate! })
    }

    private var monthLabel: String {
        let p = month.split(separator: "-")
        guard p.count == 2, let d = Due.date("\(month)-01") else { return month }
        return AppLang.current == .ko ? "\(p[0])년 \(Int(p[1]) ?? 0)월"
            : d.formatted(.dateTime.year().month(.wide).locale(AppLang.locale))
    }

    /// "10월 18일 (토) · 오늘" — 어제·오늘·내일만 상대 표현을 붙인다
    private var selectedLabel: String {
        guard let d = Due.date(selected) else { return selected }
        let base = d.formatted(.dateTime.month(.wide).day().weekday(.abbreviated).locale(AppLang.locale))
        let diff = CalendarMath.daysBetween(today, selected)
        return abs(diff) <= 1 ? "\(base) · \(Due.relative(selected))" : base
    }

    private func range(_ e: OrgEvent) -> String {
        func md(_ d: String) -> String {
            let p = d.split(separator: "-")
            return p.count == 3 ? "\(Int(p[1]) ?? 0)/\(Int(p[2]) ?? 0)" : d
        }
        return e.startDate == e.endDate ? md(e.startDate) : "\(md(e.startDate)) – \(md(e.endDate))"
    }

    private func describe(_ day: String, remaining: Int, events: [OrgEvent]) -> String {
        var parts = [Due.date(day)?.formatted(.dateTime.month(.wide).day().locale(AppLang.locale)) ?? day]
        if remaining > 0 { parts.append(tr("남은 할 일 \(remaining)개", "\(plural(remaining, "to-do")) left", "残りのタスク \(remaining)件", "剩余待办 \(remaining) 项")) }
        if !events.isEmpty { parts.append(tr("일정 ", "Events: ", "予定 ", "日程 ") + events.map(\.title).joined(separator: ", ")) }
        return parts.joined(separator: ", ")
    }

    /// 달을 넘길 때 고른 날짜도 같이 옮긴다 — 같은 일자, 없으면 말일(1/31 → 2/28)
    private func shift(_ delta: Int) {
        let next = CalendarMath.shift(month, delta)
        let end = CalendarMath.lastDay(of: next)
        let candidate = "\(next)-\(selected.suffix(2))"
        direction = delta
        Motion.run(.easeOut(duration: 0.16), reduce: reduce) {
            month = next
            selected = candidate > end ? end : candidate
        }
    }

    private func goToday() {
        direction = month < today.prefix(7) ? 1 : -1
        Motion.run(.easeOut(duration: 0.16), reduce: reduce) {
            month = String(today.prefix(7))
            selected = today
        }
    }

    /// 좌우로 밀어 달을 넘긴다. 세로가 더 크면 손을 뗀다(목록 스크롤이다).
    private var swipe: some Gesture {
        DragGesture(minimumDistance: 24)
            .onEnded { v in
                guard abs(v.translation.width) > abs(v.translation.height), abs(v.translation.width) > 50 else { return }
                shift(v.translation.width < 0 ? 1 : -1)
            }
    }
}

/// 일정 추가·고치기 — 이름 · 색 · 시작 · 끝. 취소 버튼은 없다(시트는 끌어 내리면 닫힌다).
struct EventSheet: View {
    @Environment(\.tokens) private var tk
    @Environment(\.dismiss) private var dismiss
    let event: OrgEvent?
    let defaultDate: String
    let canDelete: Bool
    let store: CalendarStore

    @State private var title = ""
    @State private var color = EventColors.all[0].key
    @State private var start = ""
    @State private var end = ""
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(event == nil ? tr("일정 추가", "Add event", "予定を追加", "添加日程") : tr("일정 편집", "Edit event", "予定を編集", "编辑日程")).font(.tlTitle).foregroundStyle(tk.ink)

                labeled(tr("이름", "Name", "名前", "名称")) {
                    TextField("", text: $title, prompt: placeholder(tr("예) 팝업 준비 기간", "e.g. Pop-up prep window", "例）ポップアップの準備期間", "例）快闪店筹备期"), tk)).tlField()
                }
                labeled(tr("색", "Color", "色", "颜色")) {
                    HStack(spacing: 8) {
                        ForEach(EventColors.all, id: \.key) { c in
                            Button { color = c.key } label: {
                                Circle().fill(Color(hex: c.bar)).frame(width: 24, height: 24)
                                    .padding(4)
                                    .overlay(Circle().strokeBorder(color == c.key ? tk.ink : .clear, lineWidth: 2))
                            }
                            .buttonStyle(PressScale())
                            .accessibilityLabel(c.name)
                            .accessibilityAddTraits(color == c.key ? .isSelected : [])
                        }
                    }
                }
                // 일정은 시작과 끝이 반드시 있다 — "마감 없음" 칸을 두지 않는다
                labeled(tr("시작", "Start", "開始", "开始")) {
                    DuePicker(value: start, allowNone: false) { next in
                        start = next ?? Due.today()
                        if start > end { end = start }
                    }
                }
                labeled(tr("끝", "End", "終了", "结束")) {
                    DuePicker(value: end, allowNone: false) { end = $0 ?? start }
                }

                HStack(spacing: 8) {
                    if let event, canDelete {
                        Button(tr("삭제", "Delete", "削除", "删除")) {
                            Task {
                                busy = true
                                if await store.remove(event) { dismiss() }
                                busy = false
                            }
                        }
                        .buttonStyle(TLButtonStyle(variant: .danger))
                    }
                    Button(event == nil ? tr("추가", "Add", "追加", "添加") : tr("저장", "Save", "保存", "保存")) {
                        Task {
                            busy = true
                            if await store.save(event, title: title.trimmingCharacters(in: .whitespaces),
                                                color: color, start: start, end: end) { dismiss() }
                            busy = false
                        }
                    }
                    .buttonStyle(TLButtonStyle(fill: true))
                    .disabled(busy || title.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .padding(20)
        }
        .onAppear {
            title = event?.title ?? ""
            color = event?.color ?? EventColors.all[0].key
            start = event?.startDate ?? defaultDate
            end = event?.endDate ?? defaultDate
        }
        .presentationDetents([.large])
        .presentationBackground(tk.glassBgStrong)
        .presentationDragIndicator(.visible)
    }

    private func labeled<C: View>(_ label: String, @ViewBuilder _ content: () -> C) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(label).font(.tl(13, .medium)).foregroundStyle(tk.inkSecondary)
            content()
        }
    }
}
