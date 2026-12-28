import CoreGraphics

/// 프로필 사진 맞추기의 계산 — 웹 `lib/photo-crop.ts`와 같은 규칙, 같은 테스트.
/// 단위는 **동그라미 지름 = 1**이라 화면 크기와 무관하다.
public struct PhotoCrop: Equatable, Sendable {
    public static let maxZoom: CGFloat = 4

    public let size: CGSize
    /// 1이면 사진의 짧은 변이 동그라미에 꼭 맞는다
    public private(set) var scale: CGFloat = 1
    /// 동그라미 가운데에서 사진 가운데까지
    public private(set) var x: CGFloat = 0
    public private(set) var y: CGFloat = 0

    public init(size: CGSize) { self.size = size }

    private var short: CGFloat { min(size.width, size.height) }

    /// 지금 배율에서 그려질 크기
    public var displaySize: CGSize {
        CGSize(width: size.width / short * scale, height: size.height / short * scale)
    }

    public mutating func pan(_ dx: CGFloat, _ dy: CGFloat) {
        x += dx
        y += dy
        clamp()
    }

    /// `at`(손가락 사이) 밑의 점이 제자리에 남게 키운다
    public mutating func zoom(to next: CGFloat, at: CGPoint = .zero) {
        let next = min(Self.maxZoom, max(1, next))
        let k = next / scale
        x = at.x - (at.x - x) * k
        y = at.y - (at.y - y) * k
        scale = next
        clamp()
    }

    /// 사진이 동그라미를 늘 다 덮게 — 빈 자리가 생기면 그대로 저장된다
    private mutating func clamp() {
        let maxX = (displaySize.width - 1) / 2
        let maxY = (displaySize.height - 1) / 2
        x = min(maxX, max(-maxX, x))
        y = min(maxY, max(-maxY, y))
    }

    /// 동그라미를 감싸는 정사각형이 원본의 어디인지. 저장은 네모로 한다 — 크게 보기가 네모다
    public var sourceSquare: CGRect {
        let side = short / scale
        return CGRect(x: size.width / 2 - x * side - side / 2, y: size.height / 2 - y * side - side / 2, width: side, height: side)
    }
}
