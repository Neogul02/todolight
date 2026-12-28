import { apiRoute } from "@/lib/api-v1";
import { fetchInviteLink } from "@/app/actions/invite-links";

export const POST = apiRoute<{ orgId: string }>((b) => fetchInviteLink(b.orgId));
