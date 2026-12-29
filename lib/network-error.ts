/**
 * 연결이 끊겨 요청이 서버까지 못 갔을 때 브라우저가 던지는 영어 원문인지.
 * 브라우저마다 말이 다르다 — Chrome "Failed to fetch" · Safari "Load failed" · Firefox "NetworkError when…".
 */
export function isNetworkError(message: string): boolean {
  return /^(TypeError: )?(failed to fetch|load failed|networkerror when attempting|network request failed|the internet connection appears to be offline|the network connection was lost)/i.test(
    message.trim()
  );
}
