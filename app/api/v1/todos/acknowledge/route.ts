import { apiRoute } from "@/lib/api-v1";
import { acknowledgeHandled } from "@/app/actions/todos";

export const POST = apiRoute<{ todoId: string }>((b) => acknowledgeHandled(b.todoId));
