// The project's floor plan online (spec/features/floor_plan.md): the consultant or the designer sends the plan made on the
// laptop from the project's drawing, it goes into the private bucket next to the packages, and the people who see the
// fit check see it on the project page and the Fit check page. It is the client's drawing: it never goes into Git.
import { json, logged, now, type Env, type User } from "./data";
import { access } from "./project_data";
import { checkPlan, MAX_PLAN_BYTES, mayAddPlan, maySeePlan } from "./plan_rules";

const key = (projectId: string) => `projects/${projectId}/plan.json`;

export async function planRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const m = path.match(/^\/api\/projects\/([\w-]+)\/plan$/);
  if (!m || (method !== "GET" && method !== "PUT")) return null;
  const projectId = m[1];
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  if (!maySeePlan(me.role)) return json({ error: "The plan reaches subcontractors once forms have their branch." }, 404);
  if (method === "GET") {
    const stored = await env.BUCKET.get(key(projectId));
    if (!stored) return json({ plan: null, mayAdd: mayAddPlan(me.role) });
    return json({ plan: await stored.json(), addedAt: stored.customMetadata?.addedAt ?? null, mayAdd: mayAddPlan(me.role) },
      200, { "Cache-Control": "private, max-age=300" });
  }
  if (!mayAddPlan(me.role)) return json({ error: "The consultant and the designer add the plan." }, 403);
  const size = Number(request.headers.get("Content-Length") ?? 0);
  if (size > MAX_PLAN_BYTES) return json({ error: "The plan is too large: keep walls and doors only." }, 413);
  const raw = await request.text();
  if (raw.length > MAX_PLAN_BYTES) return json({ error: "The plan is too large: keep walls and doors only." }, 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ error: "Send the plan made by ingest/floor_plan.py." }, 400); }
  const res = checkPlan(body);
  if ("error" in res) return json({ error: res.error }, 400);
  const at = now();
  await env.BUCKET.put(key(projectId), JSON.stringify(res.plan), {
    httpMetadata: { contentType: "application/json" }, customMetadata: { addedAt: at, addedBy: user.id },
  });
  await logged(env, user.id, "plan.added", projectId, { room: res.plan.room.name, walls: res.plan.wall.length }).run();
  return json({ ok: true, addedAt: at, room: res.plan.room.name });
}
