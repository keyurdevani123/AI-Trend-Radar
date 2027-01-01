import { adminRequest, getAdminAccess, MIGRATION_MESSAGE, noStore } from "@/lib/server/admin";
import { parseAutopilotSettings } from "@/lib/server/admin-validation";

export const runtime = "nodejs";

export async function PATCH(request: Request) {
  const access = getAdminAccess(request);
  if (!access.ok) return access.response;
  const settings = parseAutopilotSettings(await request.json().catch(() => null));
  if (!settings) return Response.json({ error: "Check the autopilot settings and try again." }, { status: 400 });

  const result = await adminRequest(access.config, "autopilot_settings", {
    method: "PATCH",
    query: { id: "eq.true", select: "enabled,max_publish_per_run,min_stars,min_confidence" },
    body: { ...settings, updated_at: new Date().toISOString() },
    prefer: "return=representation",
  });
  if (!result.ok) return result.missing ? Response.json({ error: MIGRATION_MESSAGE }, { status: 409 }) : result.response;
  const [saved] = await result.response.json();
  return saved
    ? Response.json(saved, noStore)
    : Response.json({ error: MIGRATION_MESSAGE }, { status: 409 });
}
