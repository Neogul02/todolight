import { apiRoute } from "@/lib/api-v1";
import { previewInviteCode } from "@/app/actions/invite-links";

export const POST = apiRoute<{ code: string }>((b) => previewInviteCode(b.code));
