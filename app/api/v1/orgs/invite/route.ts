import { apiRoute } from "@/lib/api-v1";
import { inviteMember } from "@/app/actions/orgs";

// `target`은 이메일 또는 @아이디. iOS 1.0·1.1은 `email`로 보낸다 — 둘 다 받는다
export const POST = apiRoute<{ orgId: string; target?: string; email?: string }>((b) =>
  inviteMember(b.orgId, b.target ?? b.email ?? ""),
);
