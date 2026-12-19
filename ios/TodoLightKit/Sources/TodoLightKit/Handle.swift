import Foundation

/// @아이디 — 서버 `lib/handle.ts`와 같은 규칙(DB 체크 제약 `profiles_handle_format`과도 같다).
/// 영문 소문자·숫자·`_`·`.`, 3~20자, 첫 글자는 영문·숫자.
public enum Handle {
    public static let maxLength = 20

    /// 앞의 `@`·공백을 떼고 소문자로. 형식이 틀리면 nil
    public static func normalize(_ input: String) -> String? {
        var s = input.trimmingCharacters(in: .whitespacesAndNewlines)
        while s.hasPrefix("@") { s.removeFirst() }
        s = s.lowercased()
        return isValid(s) ? s : nil
    }

    public static func isValid(_ s: String) -> Bool {
        guard (3...maxLength).contains(s.count), let first = s.unicodeScalars.first,
              isAlnum(first) else { return false }
        return s.unicodeScalars.allSatisfy { isAlnum($0) || $0 == "_" || $0 == "." }
    }

    /// 입력하는 동안 고쳐 쓴다 — 대문자는 소문자로, 쓸 수 없는 글자는 버린다(20자에서 자른다)
    public static func sanitizeTyping(_ input: String) -> String {
        let lowered = input.lowercased()
        let kept = lowered.unicodeScalars.filter { isAlnum($0) || $0 == "_" || $0 == "." }
        return String(String.UnicodeScalarView(kept).prefix(maxLength))
    }

    /// 초대 칸 하나가 이메일과 아이디를 둘 다 받는다 — `@`가 맨 앞이 아니라 가운데 있으면 이메일
    public static func looksLikeEmail(_ input: String) -> Bool {
        let s = input.trimmingCharacters(in: .whitespaces)
        guard let at = s.firstIndex(of: "@") else { return false }
        return at != s.startIndex
    }

    private static func isAlnum(_ c: Unicode.Scalar) -> Bool {
        ("a"..."z").contains(c) || ("0"..."9").contains(c)
    }
}
