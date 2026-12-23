import { NextResponse, type NextRequest } from "next/server";
import { communityEnabled } from "@/lib/community/flag";
import { MESSAGES_PAGE, type Chat, type Thread } from "@/lib/community/messages";
import { getUserId, rpc } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * What the open messages screens ask for as they stay open: ?count=1 the badge, ?with=<user id>[&before=] one chat,
 * nothing: the inbox. Only reads; everything is answered as the signed-in person (the functions use auth.uid()).
 */
export async function GET(request: NextRequest) {
  if (!communityEnabled()) return answer(null, 404);
  if (!(await getUserId())) return answer(null, 401);
  const q = request.nextUrl.searchParams;
  const supabase = await createClient();
  try {
    if (q.has("count")) return answer({ unread: await rpc<number>(supabase, "unread_chats") });
    const other = q.get("with");
    if (other !== null) {
      const before = q.get("before");
      if (!UUID.test(other) || (before && Number.isNaN(Date.parse(before)))) return answer(null, 404);
      const thread = await rpc<Thread | null>(supabase, "get_chat", { p_user: other, p_limit: MESSAGES_PAGE, p_before: before });
      return thread ? answer(thread) : answer(null, 404);
    }
    const [chats, requests] = await Promise.all([rpc<Chat[]>(supabase, "my_chats", { p_requests: false }), rpc<Chat[]>(supabase, "my_chats", { p_requests: true })]);
    return answer({ chats, requests });
  } catch {
    return answer(null, 500);
  }
}
