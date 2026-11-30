import { receiveWebsiteActivity } from "@/lib/website-activity";
import { createAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export async function POST(request: Request) {
  return receiveWebsiteActivity(request, {
    signingKeys: process.env.SAFAR_WEBSITE_ACTIVITY_SIGNING_KEYS,
    ingest: async (event, hash) => createAdmin().rpc("receive_website_activity", { p_event: event, p_body_hash: hash }),
  });
}
