import { apiRoute } from "@/lib/api-v1";
import { fetchBootstrap } from "@/app/actions/bootstrap";

export const POST = apiRoute<{ orgId?: string | null }>((b) => fetchBootstrap(b.orgId));
