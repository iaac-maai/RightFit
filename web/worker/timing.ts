// GET /api/projects/<id>/timing: how long each package took, step by step (spec/features/package_timing.md), counted
// from the activity log by timing_rules.ts. The package page shows its own line, the Packages page the project's summary.
import { json, type Env, type User } from "./data";
import { access, seesForms } from "./project_data";
import { timings } from "./timing_rules";

export async function timingRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const m = path.match(/^\/api\/projects\/([\w-]+)\/timing$/);
  if (!m || method !== "GET") return null;
  const projectId = m[1];
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  if (!seesForms(me)) return json({ packages: [] });
  const [log, forms] = await Promise.all([
    env.DB.prepare("SELECT action, at, detail FROM event WHERE project_id = ? AND (action LIKE 'package.%' OR action LIKE 'review.%')")
      .bind(projectId).all<{ action: string; at: string; detail: string }>(),
    env.DB.prepare("SELECT code, form_no AS formNo FROM package WHERE project_id = ?").bind(projectId).all<{ code: string; formNo: string }>(),
  ]);
  const formNo = new Map(forms.results.map((f) => [f.code, f.formNo]));
  const rows = timings(log.results.map((e) => ({ ...e, detail: JSON.parse(e.detail || "{}") as Record<string, unknown> })));
  // a package deleted since keeps its events in the log; only the project's own packages are shown
  return json({ packages: rows.filter((t) => formNo.has(t.code)).map((t) => ({ ...t, formNo: formNo.get(t.code) })) });
}
