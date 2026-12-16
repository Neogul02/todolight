import Foundation

/// 서버 주소와 공개 키.
///
/// anon(publishable) 키는 웹 번들에도 실려 나가는 **공개 키**라 앱에 넣어도 된다 — 권한은 RLS가 막는다.
/// service role(secret) 키는 절대 여기 두지 말 것. RLS를 통째로 우회한다.
enum AppConfig {
    static let supabaseURL = URL(string: "https://rscexhqsilstyogzatye.supabase.co")!
    static let supabaseAnonKey = "sb_publishable_fFDR8SYpfWojTJIwRStLYA_IpzKoP1T"
    /// `/api/v1`은 빼고 준다 — APIClient가 붙인다.
    static let apiBaseURL: URL = {
        #if DEBUG
        // 오프라인 동작 확인용 — 닿지 않는 주소를 주면 모든 API가 "연결 없음"으로 실패한다.
        //   SIMCTL_CHILD_TODOLIGHT_API_BASE=http://127.0.0.1:9 xcrun simctl launch …
        if let raw = ProcessInfo.processInfo.environment["TODOLIGHT_API_BASE"], let url = URL(string: raw) { return url }
        #endif
        return URL(string: "https://todolight.vercel.app")!
    }()
    /// 설정의 「의견 보내기 · 개인정보 문의」가 가는 곳 — 웹 `lib/legal.ts`의 `CONTACT_EMAIL` 기본값과 같아야 한다
    static let contactEmail = "neogul02@icloud.com"
    /// todolight Pro(앱 내 구독)를 앱에서 보여 줄지. 1.0은 유료 앱 계약 없이 무료로 내므로 끈다 —
    /// 끄면 Pro 카드·「Pro 알아보기」·구독 거래 감시가 모두 사라지고, 한도 안내에서 Pro 문구가 빠진다.
    /// 한도(조직 수·인원) 자체는 서버가 그대로 지킨다. 구독을 다시 열 때 true로.
    static let purchasesEnabled = false
    // 약관 주소(`legalURL`)는 앱 언어(AppLang)를 읽어서 Lang.swift에 있다 — 이 파일은 위젯도 같이 컴파일하므로
    // 여기서 AppLang을 부르면 위젯 타깃이 빌드되지 않는다.
}
