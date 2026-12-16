import { apiRoute } from "@/lib/api-v1";
import { searchTodos } from "@/app/actions/todos";

export const POST = apiRoute<{ orgId: string; query?: string; ownerId?: string | null }>((b) =>
  searchTodos(b)
);
