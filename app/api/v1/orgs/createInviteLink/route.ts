import { apiRoute } from "@/lib/api-v1";
import { createInviteLink } from "@/app/actions/invite-links";

export const POST = apiRoute<{ orgId: string; renew?: boolean }>((b) =>
  createInviteLink(b.orgId, b.renew === true),
);
