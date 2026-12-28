import Foundation

/// 초대 코드 — 서버 `lib/invite-code.ts`와 같은 규칙. 링크(`/join/<code>`)와 손으로 치는 코드가 같은 값이다.
public enum InviteCode {
    /// 헷갈리는 글자(0·O, 1·I·L)가 없다
    private static let alphabet = Set("ABCDEFGHJKMNPQRSTUVWXYZ23456789")
    private static let length = 8

    /// 코드·`ABCD-2345`·링크 통째로 — 무엇을 붙여넣든 코드만 꺼낸다. 코드가 아니면 nil
    public static func normalize(_ input: String) -> String? {
        var raw = Substring(input)
        if let join = input.range(of: "/join/", options: .caseInsensitive) {
            raw = input[join.upperBound...].prefix { !"/?#".contains($0) && !$0.isWhitespace }
        }
        let code = raw.filter { !$0.isWhitespace && $0 != "-" }.uppercased()
        return code.count == length && code.allSatisfy(alphabet.contains) ? code : nil
    }

    /// 화면에 적을 때는 네 글자씩 끊는다
    public static func format(_ code: String) -> String {
        "\(code.prefix(4))-\(code.dropFirst(4))"
    }
}
