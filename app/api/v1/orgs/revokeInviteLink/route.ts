import { apiRoute } from "@/lib/api-v1";
import { revokeInviteLink } from "@/app/actions/invite-links";

export const POST = apiRoute<{ orgId: string }>((b) => revokeInviteLink(b.orgId));
