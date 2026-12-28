#!/usr/bin/env bash
# iOS 빌드를 확인하고 App Store Connect에 올린다. Mac에서만 돈다(Xcode · xcodegen).
#   scripts/ios-release.sh check    테스트 + 앱·위젯 시뮬레이터 빌드. 아무것도 올리지 않는다
#   scripts/ios-release.sh upload   main 그대로를 Archive해서 올린다. 심사 제출은 하지 않는다(그건 asc-submit.mjs)
# 언제 무엇을 돌리는지는 docs/weekly-cycle.md 「월요일」.
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$PWD"
OUT="${IOS_OUT:-$HOME/Library/Developer/todolight-release}"   # 저장소 밖 — 다음 주에도 빌드 캐시를 쓴다
mkdir -p "$OUT"

value() { sed -nE "s/^ *$1: *\"?([^\" ]+)\"?.*/\1/p" "$ROOT/ios/TodoLight/project.yml" | head -1; }
VERSION="$(value MARKETING_VERSION)"
BUILD="$(value CURRENT_PROJECT_VERSION)"

run() { # 이름, 명령… — 긴 xcodebuild 로그는 파일로, 실패하면 에러 줄만
  local name="$1"; shift
  if "$@" >"$OUT/$name.log" 2>&1; then echo "✓ $name"; else
    echo "✗ $name — $OUT/$name.log"; grep -E "error:|failed" "$OUT/$name.log" | head -20 || true; exit 1
  fi
}

(cd ios/TodoLight && xcodegen generate >/dev/null)
PROJECT=(-project ios/TodoLight/TodoLight.xcodeproj -scheme TodoLight -derivedDataPath "$OUT/DerivedData")

case "${1:-}" in
  check)
    run kit-test swift test --package-path ios/TodoLightKit
    run app-build xcodebuild build "${PROJECT[@]}" -destination 'generic/platform=iOS Simulator' -quiet
    echo "$VERSION ($BUILD) 확인 끝"
    ;;
  upload)
    git fetch -q origin main
    [ -z "$(git status --porcelain)" ] || { echo "커밋하지 않은 변경이 있어요"; exit 1; }
    [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "main과 같은 커밋이 아니에요"; exit 1; }
    ARCHIVE="$OUT/todolight-$VERSION-$BUILD.xcarchive"
    TEAM="$(value DEVELOPMENT_TEAM)"
    cat >"$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>teamID</key><string>$TEAM</string>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST
    run archive xcodebuild archive "${PROJECT[@]}" -destination 'generic/platform=iOS' \
      -archivePath "$ARCHIVE" -allowProvisioningUpdates -quiet
    run upload xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportPath "$OUT/export" \
      -exportOptionsPlist "$OUT/ExportOptions.plist" -allowProvisioningUpdates
    echo "$VERSION ($BUILD) 업로드 끝 — 처리까지 10~30분"
    ;;
  *) sed -n '2,5p' "$0"; exit 2 ;;
esac
