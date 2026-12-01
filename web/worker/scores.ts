// The project's scoreboard (spec/features/scoreboard.md): who caught real problems, who reviewed and uploaded, who freed
// floor in the fit check, how often a second reviewer agreed with them, their badges and their active days. Counted
// from what RightFit already keeps (the activity log, the packages, the reviewers' decisions); nothing is typed in.
import { json, type Env, type User } from "./data";
import { access, keys } from "./project_data";
import { REVIEWERS } from "./roles";
import { BADGES, scores, type Person } from "./score_rules";

// GET /api/projects/<id>/scores
export async function scoresRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const m = path.match(/^\/api\/projects\/([\w-]+)\/scores$/);
  if (!m || method !== "GET") return null;
  const projectId = m[1];
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  // everyone in it by name and what they did: for the people who see the whole project (as the Fit check page)
  if (!(REVIEWERS.includes(me.role) || me.role === "contractor")) return json({ error: "Your role does not see the scoreboard." }, 403);
  const [people, log, ups, pkgs] = await Promise.all([
    env.DB.prepare(`SELECT u.id, u.name, m.role FROM member m JOIN "user" u ON u.id = m.user_id WHERE m.project_id = ? ORDER BY m.joined_at`)
      .bind(projectId).all<Person>(),
    env.DB.prepare("SELECT actor, action, at, detail FROM event WHERE project_id = ? AND actor IS NOT NULL AND action NOT LIKE 'admin.%'")
      .bind(projectId).all<{ actor: string; action: string; at: string; detail: string }>(),
    env.DB.prepare("SELECT uploaded_by AS id, COUNT(*) AS n FROM package WHERE project_id = ? AND uploaded_by IS NOT NULL GROUP BY uploaded_by")
      .bind(projectId).all<{ id: string; n: number }>(),
    env.DB.prepare("SELECT code FROM package WHERE project_id = ?").bind(projectId).all<{ code: string }>(),
  ]);
  // the findings kept in each package's answer, by the reviewer who kept them (the review keeps their name)
  const kept: Record<string, number> = {};
  await Promise.all(pkgs.results.map(async ({ code }) => {
    const state = await env.BUCKET.get(keys(projectId, code).state);
    const decisions = state ? ((await state.json<{ decisions?: Record<string, { decision?: string; decided_by?: string }> }>()).decisions ?? {}) : {};
    for (const d of Object.values(decisions)) if (d?.decision === "kept" && d.decided_by) kept[d.decided_by] = (kept[d.decided_by] ?? 0) + 1;
  }));
  const activity = log.results.map((e) => ({ ...e, detail: JSON.parse(e.detail || "{}") as Record<string, unknown> }));
  const uploads = Object.fromEntries(ups.results.map((r) => [r.id, r.n]));
  return json({ me: user.id, badges: BADGES, scores: scores(people.results, activity, uploads, kept, new Date().toISOString().slice(0, 10)) });
}
