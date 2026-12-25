import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" }
});

const allowedRoles = new Set([
  "manager",
  "photographer",
  "editor",
  "support_agent",
  "moderator",
  "finance"
]);

type StaffMembership = {
  id: string;
  user_id: string;
  brand: string;
  role: string;
  can_view_studio_photos: boolean;
  created_at: string;
};

async function findAuthUserByEmail(admin: SupabaseClient<any, "public", any>, email: string): Promise<User | undefined> {
  for (let page = 1; page <= 25; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error("Could not look up the invited account");
    const found = data.users.find(user => user.email?.toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 1000) break;
  }
  return undefined;
}

function confirmed(user: User | undefined): boolean {
  if (!user) return false;
  return Boolean(user.email_confirmed_at || (user as User & { confirmed_at?: string | null }).confirmed_at);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const authorization = req.headers.get("Authorization");
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!authorization || !url || !anonKey || !serviceKey) {
    return reply({ error: "Staff access service is not configured" }, 503);
  }

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  try {
    const { data: authData, error: authError } = await userClient.auth.getUser();
    const actor = authData?.user;
    if (authError || !actor) return reply({ error: "Authentication required" }, 401);

    const { data: ownerMembership, error: ownerError } = await admin.from("staff_memberships")
      .select("id")
      .eq("user_id", actor.id)
      .eq("brand", "studio")
      .eq("role", "owner")
      .maybeSingle();
    if (ownerError || !ownerMembership) return reply({ error: "Studio owner access required" }, 403);

    const input = await req.json().catch(() => null);
    const action = typeof input?.action === "string" ? input.action : "";

    if (action === "list") {
      const [{ data: memberships, error: membershipError }, { data: audit, error: auditError }] =
        await Promise.all([
          admin.from("staff_memberships")
            .select("id,user_id,brand,role,can_view_studio_photos,created_at")
            .eq("brand", "studio")
            .order("created_at", { ascending: false }),
          admin.from("staff_access_audit")
            .select("id,actor_user_id,target_user_id,target_email,action,role,details,created_at")
            .order("created_at", { ascending: false })
            .limit(50)
        ]);

      if (membershipError || auditError) return reply({ error: "Could not load the studio access register" }, 500);
      const members = await Promise.all(((memberships ?? []) as StaffMembership[]).map(async member => {
        const { data, error } = await admin.auth.admin.getUserById(member.user_id);
        const authUser = error ? undefined : data.user;
        return {
          ...member,
          email: authUser?.email ?? "Email unavailable",
          display_name: String(authUser?.user_metadata?.full_name ?? authUser?.user_metadata?.name ?? authUser?.email ?? "Studio staff"),
          invitation_pending: !confirmed(authUser)
        };
      }));
      return reply({ members, audit: audit ?? [] });
    }

    if (action === "invite") {
      const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
      const role = typeof input?.role === "string" ? input.role : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: "Enter a valid staff email address" }, 400);
      if (!allowedRoles.has(role)) return reply({ error: "Choose a supported studio staff role" }, 400);

      let target = await findAuthUserByEmail(admin, email);
      let newlyInvited = false;

      if (!target) {
        const redirectTo = Deno.env.get("DIGNIFIED_ADMIN_INVITE_REDIRECT_URL");
        const inviteResult = redirectTo
          ? await admin.auth.admin.inviteUserByEmail(email, { redirectTo })
          : await admin.auth.admin.inviteUserByEmail(email);
        if (inviteResult.error || !inviteResult.data.user) {
          return reply({ error: "The invitation email could not be sent. Check the Auth email and redirect configuration." }, 400);
        }
        target = inviteResult.data.user;
        newlyInvited = true;
      }

      const { data: changed, error: changeError } = await userClient.rpc("manage_studio_staff_membership", {
        p_action: "invite",
        p_target_user_id: target.id,
        p_target_email: email,
        p_role: role
      });

      if (changeError || !changed?.ok) {
        if (newlyInvited) {
          // Remove only the newly created, still-pending Auth user if role assignment fails.
          await admin.auth.admin.deleteUser(target.id);
        }
        return reply({ error: "The staff invitation could not be completed. No staff permission was granted." }, 400);
      }

      return reply({
        ok: true,
        action: "invited",
        email,
        role,
        invitation_sent: newlyInvited,
        message: newlyInvited ? "Invitation sent. Access is ready when the staff member accepts." : "Existing account added to the studio team."
      });
    }

    if (action === "change_role" || action === "deactivate") {
      const targetUserId = typeof input?.target_user_id === "string" ? input.target_user_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetUserId)) {
        return reply({ error: "Choose a valid staff account" }, 400);
      }
      if (targetUserId === actor.id) return reply({ error: "The owner account cannot remove or change its own access" }, 403);

      const { data: targetResult, error: targetError } = await admin.auth.admin.getUserById(targetUserId);
      if (targetError || !targetResult.user?.email) return reply({ error: "The selected staff account could not be found" }, 404);

      const role = typeof input?.role === "string" ? input.role : "";
      if (action === "change_role" && !allowedRoles.has(role)) {
        return reply({ error: "Choose a supported studio staff role" }, 400);
      }

      const { data: changed, error: changeError } = await userClient.rpc("manage_studio_staff_membership", {
        p_action: action === "change_role" ? "change_role" : "deactivate",
        p_target_user_id: targetUserId,
        p_target_email: targetResult.user.email,
        p_role: action === "change_role" ? role : null
      });
      if (changeError || !changed?.ok) {
        return reply({ error: "The staff access change was rejected. The existing permissions remain unchanged." }, 400);
      }

      return reply({
        ok: true,
        action: action === "change_role" ? "role_changed" : "deactivated",
        email: targetResult.user.email,
        role: action === "change_role" ? role : null
      });
    }

    return reply({ error: "Unsupported staff access action" }, 400);
  } catch {
    return reply({ error: "Unable to process the staff access request" }, 500);
  }
});
