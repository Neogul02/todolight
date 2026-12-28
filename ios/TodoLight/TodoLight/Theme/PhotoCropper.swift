import SwiftUI
import TodoLightKit
import UIKit

/// 맞추는 중인 사진 — `fullScreenCover(item:)`에 넘긴다
struct PickedPhoto: Identifiable {
    let id = UUID()
    let image: UIImage

    /// 폰 원본(최대 4800만 화소)을 그대로 들고 손가락을 따라다니면 끊긴다. 4배로 키워도 640px가
    /// 거의 나오는 크기까지만 줄여 둔다.
    static func load(_ data: Data) async -> PickedPhoto? {
        guard let image = UIImage(data: data) else { return nil }
        let short = min(image.size.width, image.size.height)
        guard short > 0 else { return nil }
        guard short > 2048 else { return PickedPhoto(image: image) }
        let k = 2048 / short
        let small = await image.byPreparingThumbnail(ofSize: CGSize(width: image.size.width * k, height: image.size.height * k))
        return PickedPhoto(image: small ?? image)
    }
}

/// 프로필 사진 맞추기 — 고른 사진을 올리기 전에 동그라미 안에서 옮기고 키운다(웹 `PhotoCropper`).
///
/// 예전엔 가운데를 멋대로 잘라 올려서 얼굴이 한쪽에 있는 사진은 쓸 수가 없었다.
/// 시트가 아니라 `fullScreenCover`로 띄운다 — 시트는 사진을 아래로 끄는 손에 닫힌다.
struct PhotoCropper: View {
    let image: UIImage
    /// 원본에서 잘라 낼 정사각형
    let onDone: (CGRect) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var crop: PhotoCrop
    // 손짓은 시작부터의 누적값으로 온다 — 지난번 값과의 차이만 더해야 끌기와 벌리기가 같이 된다
    @State private var lastDrag: CGSize = .zero
    @State private var lastPinch: CGFloat = 1
    // 시스템이 손짓을 끊으면 onEnded가 안 온다. GestureState는 그때도 되돌아온다
    @GestureState private var dragging = false
    @GestureState private var pinching = false

    init(image: UIImage, onDone: @escaping (CGRect) -> Void) {
        self.image = image
        self.onDone = onDone
        _crop = State(initialValue: PhotoCrop(size: image.size))
    }

    var body: some View {
        VStack(spacing: 0) {
            VStack(spacing: 4) {
                Text(tr("사진 맞추기", "Adjust photo", "写真を調整", "调整照片")).font(.tl(17, .bold))
                    .accessibilityAddTraits(.isHeader)
                Text(tr("사진을 끌어서 옮기고 크기를 맞춰 주세요", "Drag to move, then set the size", "写真をドラッグして動かし、大きさを合わせてください", "拖动照片调整位置和大小"))
                    .font(.tl(13)).foregroundStyle(.white.opacity(0.7))
                    .multilineTextAlignment(.center)
            }
            .padding(.horizontal, 24)
            .padding(.top, 20)

            GeometryReader { geo in stage(geo.size) }
                .padding(.vertical, 16)

            VStack(spacing: 16) {
                Slider(value: Binding(get: { crop.scale }, set: { crop.zoom(to: $0) }), in: 1...PhotoCrop.maxZoom)
                    .tint(.white)
                    // 밝은 테마의 빈 막대는 검정 반투명이라 검은 바탕에서 안 보인다
                    .environment(\.colorScheme, .dark)
                    .frame(minHeight: 44)
                    .accessibilityLabel(tr("사진 크기", "Photo size", "写真の大きさ", "照片大小"))
                HStack(spacing: 8) {
                    Button { dismiss() } label: {
                        pill(tr("취소", "Cancel", "キャンセル", "取消"), .medium, .white, on: .white.opacity(0.15))
                    }
                    Button {
                        onDone(crop.sourceSquare)
                        dismiss()
                    } label: {
                        pill(tr("완료", "Done", "完了", "完成"), .semibold, .black, on: .white)
                    }
                }
                .buttonStyle(PressScale(scale: 0.97))
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 16)
        }
        // 바탕이 테마와 무관하게 늘 어둡다(PhotoViewer와 같다) — 글자·버튼도 늘 흰색 계열이다
        .foregroundStyle(.white)
        .background(Color.black.ignoresSafeArea())
        .presentationBackground(.black)
    }

    private func pill(_ label: String, _ weight: Font.Weight, _ ink: Color, on fill: Color) -> some View {
        Text(label).font(.tl(15, weight)).foregroundStyle(ink)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(fill, in: Capsule())
    }

    private func stage(_ area: CGSize) -> some View {
        let d = max(1, min(area.width - 48, area.height - 16, 360))
        let shown = crop.displaySize
        return ZStack {
            Color.black
            Image(uiImage: image).resizable()
                .frame(width: shown.width * d, height: shown.height * d)
                .offset(x: crop.x * d, y: crop.y * d)
            // 동그라미 밖은 어둡게만 — 잘려 나갈 부분이 보여야 어디로 옮길지 안다
            Color.black.opacity(0.6)
                .overlay { Circle().frame(width: d, height: d).blendMode(.destinationOut) }
                .compositingGroup()
            Circle().strokeBorder(.white, lineWidth: 2).frame(width: d, height: d)
        }
        .frame(width: area.width, height: area.height)
        .clipped()
        .contentShape(Rectangle())
        .gesture(drag(d).simultaneously(with: pinch(area, d)))
        .onChange(of: dragging) { _, on in if !on { lastDrag = .zero } }
        .onChange(of: pinching) { _, on in if !on { lastPinch = 1 } }
        .accessibilityHidden(true)
    }

    private func drag(_ d: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .updating($dragging) { _, on, _ in on = true }
            .onChanged { v in
                crop.pan((v.translation.width - lastDrag.width) / d, (v.translation.height - lastDrag.height) / d)
                lastDrag = v.translation
            }
    }

    private func pinch(_ area: CGSize, _ d: CGFloat) -> some Gesture {
        MagnifyGesture()
            .updating($pinching) { _, on, _ in on = true }
            .onChanged { v in
                let at = CGPoint(x: (v.startLocation.x - area.width / 2) / d, y: (v.startLocation.y - area.height / 2) / d)
                crop.zoom(to: crop.scale * v.magnification / lastPinch, at: at)
                lastPinch = v.magnification
            }
    }
}
