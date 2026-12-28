import CoreGraphics
import Testing
@testable import TodoLightKit

/// 웹 `lib/photo-crop.test.ts`와 같은 경우
struct PhotoCropTests {
    private let wide = PhotoCrop(size: CGSize(width: 400, height: 200))

    @Test func 처음에는_가운데_정사각형() {
        #expect(wide.sourceSquare == CGRect(x: 100, y: 0, width: 200, height: 200))
    }

    @Test func 밀어도_동그라미_안이_비지_않는다() {
        var c = wide
        c.pan(9, 9)
        #expect(c.sourceSquare == CGRect(x: 0, y: 0, width: 200, height: 200))
        c.pan(-99, 0)
        #expect(c.sourceSquare.minX == 200)
    }

    @Test func 배율은_1에서_최대까지() {
        var c = wide
        c.zoom(to: 0.2)
        #expect(c.scale == 1)
        c.zoom(to: 99)
        #expect(c.scale == PhotoCrop.maxZoom)
    }

    @Test func 손가락_밑의_점은_키워도_제자리() {
        var c = wide
        c.zoom(to: 2, at: CGPoint(x: 0.25, y: 0.25))
        #expect([c.x, c.y] == [-0.25, -0.25])
        let s = c.sourceSquare
        #expect(CGPoint(x: s.minX + s.width * 0.75, y: s.minY + s.height * 0.75) == CGPoint(x: 250, y: 150))
    }

    @Test func 줄이면_벗어난_만큼_끌어온다() {
        var c = wide
        c.zoom(to: 4)
        c.pan(9, 9)
        c.zoom(to: 1)
        #expect([c.x, c.y] == [0.5, 0])
    }
}
