/**
 * 유니버설 링크 — iPhone에서 초대 링크(`/join/<code>`)를 누르면 사파리 대신 앱이 열린다.
 * Apple이 이 주소를 직접 읽어 간다. 확장자가 없는 파일이라 public/에 두면 JSON으로 나가지 않는다.
 * 짝은 ios/TodoLight/project.yml의 associated-domains — 도메인이나 앱 ID를 바꾸면 같이 고칠 것.
 */
export const dynamic = 'force-static';

export function GET() {
  return Response.json({
    applinks: {
      details: [
        { appIDs: ['Q5A38FPQ98.com.neogul02.todolight'], components: [{ '/': '/join/?*' }] },
      ],
    },
  });
}
