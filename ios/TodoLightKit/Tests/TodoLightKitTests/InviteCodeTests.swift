import Foundation
import Testing
@testable import TodoLightKit

@Suite("초대 코드 규칙 — 서버 lib/invite-code.ts와 같아야 한다")
struct InviteCodeTests {
    @Test("코드·끊어 적은 코드·소문자·링크를 모두 받는다", arguments: [
        "ABCD2345",
        " abcd-2345 ",
        "ABCD 2345",
        "https://todolight.vercel.app/join/ABCD2345",
        "https://todolight.vercel.app/join/abcd-2345?utm=x",
        "todolight://open/join/ABCD2345",
        "우리 팀에서 같이해요\nhttps://todolight.vercel.app/join/ABCD2345\n코드 ABCD-2345",
    ])
    func accepts(_ input: String) {
        #expect(InviteCode.normalize(input) == "ABCD2345")
    }

    @Test("코드가 아니면 nil", arguments: [
        "", "ABCD234", "ABCD23456", "ABCD234O", "ABCD2341", "가나다라마바사아", "https://todolight.vercel.app/join",
    ])
    func rejects(_ input: String) {
        #expect(InviteCode.normalize(input) == nil)
    }

    @Test func format() {
        #expect(InviteCode.format("ABCD2345") == "ABCD-2345")
    }

    @Test("초대 응답을 읽는다 — 링크가 없으면 null이 온다")
    func decoding() throws {
        let decoder = TodoLightCoding.makeDecoder()
        let link = try decoder.decode(InviteLink.self, from: Data(#"{"code":"ABCD2345","expires_at":"2027-01-04T03:00:00.123+00:00"}"#.utf8))
        #expect(link.code == "ABCD2345")
        let none = try decoder.decode(APIResponse<InviteLink?>.self, from: Data(#"{"success":true,"data":null}"#.utf8))
        guard case .success(let value) = none else { Issue.record("성공이어야 한다"); return }
        #expect(value == nil)
        let preview = try decoder.decode(InvitePreview.self, from: Data(#"{"org_id":"o","org_name":"팀","org_image_url":null,"member_count":3,"inviter_name":null,"already_member":false}"#.utf8))
        #expect(preview.memberCount == 3 && !preview.alreadyMember && preview.inviterName == nil)
    }
}
