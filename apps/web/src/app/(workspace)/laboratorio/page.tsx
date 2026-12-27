import {notFound, redirect} from "next/navigation";
import Lab from "@/features/model-lab/Lab";
import {labAllowed} from "@/features/model-lab/access";
import {createClient} from "@/lib/supabase/server";
import {isSupabaseConfigured} from "@/lib/supabase/config";

export const dynamic="force-dynamic";

export default async function ModelLabPage(){
  if(!isSupabaseConfigured()) redirect("/login?setup=missing");
  const client=await createClient();
  const {data,error}=await client.auth.getClaims();
  if(error||!data?.claims?.sub) redirect("/login");
  const uid=data.claims.sub;
  if(!labAllowed(uid,process.env.SIGNALINK_LAB_ADMIN_IDS)) notFound();
  const staff=await client.from("staff_access").select("user_id")
    .eq("user_id",uid).eq("is_active",true).maybeSingle();
  if(staff.error||!staff.data) notFound();
  const membership=await client.from("studio_members").select("user_id,can_review").eq("user_id",uid).maybeSingle();
  return <Lab studioEnabled={!membership.error && !!membership.data}
    canReview={!membership.error && membership.data?.can_review===true}
    membershipUnavailable={!!membership.error}/>;
}
