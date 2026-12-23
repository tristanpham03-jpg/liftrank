import { redirectTo } from "@/lib/redirect";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const supabase = await createClient();
  // Signs out everywhere, so no device may keep showing this account's messages. (An error means the push schema isn't here.)
  await supabase.rpc("remove_push_subscription", { p_endpoint: null });
  await supabase.auth.signOut();
  return redirectTo("/");
}
