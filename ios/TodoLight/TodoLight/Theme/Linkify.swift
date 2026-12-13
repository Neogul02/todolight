import Foundation
import SwiftUI

/// 메모 안의 URL·전화번호를 눌러서 바로 열리게 한다 — 웹 `components/Linkify.tsx`와 같은 규칙.
///
/// - URL은 `http(s)://`로 시작하는 것만 잡는다. `www.`까지 잡으면 일반 글자를 잘못 링크한다.
/// - 전화번호는 0으로 시작하고 하이픈으로 나뉜 것만(010-1234-5678, 02-123-4567). "2024-2025" 같은
///   숫자 묶음을 전화로 잡지 않게.
/// - URL 끝의 문장 부호는 링크가 아니라 문장의 일부로 본다.
/// - 두 패턴이 겹치면 먼저 시작한 쪽을 살린다.
enum Linkify {
    struct Segment: Equatable {
        let text: String
        let url: URL?
    }

    private static let urlPattern = try! NSRegularExpression(pattern: #"https?://\S+"#)
    private static let phonePattern = try! NSRegularExpression(pattern: #"\b0\d{1,2}-\d{3,4}-\d{4}\b"#)
    private static let trailing = try! NSRegularExpression(pattern: #"[.,!?)\]}』」〉》"']+$"#)

    static func segments(_ text: String) -> [Segment] {
        let ns = text as NSString
        let whole = NSRange(location: 0, length: ns.length)
        var matches: [(range: NSRange, url: URL)] = []

        for m in urlPattern.matches(in: text, range: whole) {
            let raw = ns.substring(with: m.range)
            let cut = trailing.firstMatch(in: raw, range: NSRange(location: 0, length: (raw as NSString).length))
            let trimmed = cut.map { (raw as NSString).substring(to: $0.range.location) } ?? raw
            guard !trimmed.isEmpty, let url = URL(string: trimmed) else { continue }
            matches.append((NSRange(location: m.range.location, length: (trimmed as NSString).length), url))
        }
        for m in phonePattern.matches(in: text, range: whole) {
            let digits = ns.substring(with: m.range).replacingOccurrences(of: "-", with: "")
            guard let url = URL(string: "tel:\(digits)") else { continue }
            matches.append((m.range, url))
        }
        matches.sort { $0.range.location < $1.range.location }

        var out: [Segment] = []
        var cursor = 0
        for m in matches {
            if m.range.location < cursor { continue }
            if m.range.location > cursor {
                out.append(Segment(text: ns.substring(with: NSRange(location: cursor, length: m.range.location - cursor)), url: nil))
            }
            out.append(Segment(text: ns.substring(with: m.range), url: m.url))
            cursor = m.range.location + m.range.length
        }
        if cursor < ns.length { out.append(Segment(text: ns.substring(from: cursor), url: nil)) }
        return out
    }

    static func hasLinks(_ text: String) -> Bool {
        segments(text).contains { $0.url != nil }
    }

    /// `Text(_:)`에 그대로 넣는 글 — 링크 칸은 밑줄 + 강조색이고 누르면 Safari·전화로 간다
    static func attributed(_ text: String, linkColor: Color) -> AttributedString {
        var out = AttributedString()
        for s in segments(text) {
            var part = AttributedString(s.text)
            if let url = s.url {
                part.link = url
                part.underlineStyle = .single
                part.foregroundColor = linkColor
            }
            out += part
        }
        return out
    }
}
