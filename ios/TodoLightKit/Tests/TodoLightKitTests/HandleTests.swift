import Testing
@testable import TodoLightKit

@Suite("@아이디 규칙 — 서버 lib/handle.ts와 같아야 한다")
struct HandleTests {
    @Test func normalize() {
        #expect(Handle.normalize("@Neogul02") == "neogul02")
        #expect(Handle.normalize("  jin.h_1 ") == "jin.h_1")
        #expect(Handle.normalize("ab") == nil)
        #expect(Handle.normalize("_abc") == nil)
        #expect(Handle.normalize("한글아이디") == nil)
        #expect(Handle.normalize(String(repeating: "a", count: 21)) == nil)
    }

    @Test func sanitizeTyping() {
        #expect(Handle.sanitizeTyping("Neo Gul-02!") == "neogul02")
        #expect(Handle.sanitizeTyping(String(repeating: "a", count: 30)).count == 20)
    }

    @Test func looksLikeEmail() {
        #expect(Handle.looksLikeEmail("a@b.com"))
        #expect(!Handle.looksLikeEmail("@neogul02"))
        #expect(!Handle.looksLikeEmail("neogul02"))
    }
}
