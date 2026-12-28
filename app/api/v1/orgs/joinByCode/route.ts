import { apiRoute } from "@/lib/api-v1";
import { joinByCode } from "@/app/actions/invite-links";

export const POST = apiRoute<{ code: string }>((b) => joinByCode(b.code));
