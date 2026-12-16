import { apiRoute } from "@/lib/api-v1";
import { fetchFrequentTodos } from "@/app/actions/todos";

export const POST = apiRoute<{ orgId: string }>((b) => fetchFrequentTodos(b.orgId));
