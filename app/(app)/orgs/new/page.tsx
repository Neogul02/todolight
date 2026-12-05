import { fetchMyPro } from '@/app/actions/billing';
import NewOrgForm from './NewOrgForm';

export default async function NewOrgPage() {
  // 무료로 속할 수 있는 조직이 꽉 찼으면 이름을 다 적고 나서 거절당하지 않게 먼저 알린다.
  // 읽기에 실패하면 폼을 그대로 둔다 — 서버 액션이 같은 규칙으로 다시 막는다.
  const pro = await fetchMyPro();
  const limit =
    pro.success && pro.data.orgLimit !== null && pro.data.orgsUsed >= pro.data.orgLimit
      ? pro.data.orgLimit
      : null;

  return (
    <main className="mx-auto w-full max-w-[440px] px-4 py-8 pb-safe sm:py-10">
      <NewOrgForm fullAt={limit} />
    </main>
  );
}
