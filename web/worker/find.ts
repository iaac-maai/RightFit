// The finding agent (spec/features/rightfit_online.md section 12): a reviewer asks RightFit to look on the
// manufacturers' sites for what a package leaves out. Claude searches the web, and each thing it finds comes back as
// an AI suggestion with its link, in the review's "Suggested by the AI reviewer" list, where a reviewer accepts or
// rejects it. Nothing it finds changes a check (AGENTS.md rule 4).
import Anthropic from "@anthropic-ai/sdk";
import { json, logged, type Env, type User } from "./data";
import { access, keys, type Tables } from "./project_data";
import { mayChangeReview } from "./roles";
import { answerOf } from "./read_rules";
import { engine, publish } from "./review_edit";
import { question, SYSTEM, toFindings, type Item, type Result } from "./find_rules";

export const FINDER_MODEL = "claude-sonnet-5-5"; // the same model as the online reader (read.ts)
const SEARCHES = 15; // web searches one run may make, so one click has a known cost
const asJson = { httpMetadata: { contentType: "application/json" } };

interface State { pkg: { ai_findings?: { id: string }[] } & Record<string, unknown>; boq: unknown; decisions: Record<string, unknown>;
  settings?: { review: string | null; delivery: string | null } }

export async function findRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const m = path.match(/^\/api\/projects\/([\w-]+)\/packages\/(P\d+)\/find$/);
  if (!m || method !== "POST") return null;
  const [, projectId, code] = m;
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  if (!mayChangeReview(me.role)) return json({ error: "Only the reviewers send the agent." }, 403);
  if (!env.ENGINE) return json({ error: "The checks engine is not connected." }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The AI agent is not set up online yet." }, 503);
  const k = keys(projectId, code);
  const [stored, viewObj, tablesObj] = await Promise.all([env.BUCKET.get(k.state), env.BUCKET.get(k.view), env.BUCKET.get(k.tables)]);
  if (!stored || !viewObj || !tablesObj) return json({ error: "This package has no review yet." }, 404);
  const state = await stored.json<State>();
  const view = await viewObj.json<{ items: Item[]; results: Result[] }>();

  try {
    const ai = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: question(view.items, view.results) }];
    let message: Anthropic.Beta.BetaMessage | undefined;
    for (let turn = 0; turn < 4; turn++) { // a long search pauses; it goes on from where it stopped
      message = await ai.beta.messages.stream({
        model: FINDER_MODEL, max_tokens: 32000, system: SYSTEM, messages,
        betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        tools: [{ type: "web_search_20260318", name: "web_search", max_uses: SEARCHES }],
      }).finalMessage();
      if (message.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: message.content });
    }
    if (!message || message.stop_reason === "refusal") return json({ error: "The AI declined this search." }, 502);
    let found;
    try {
      const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      found = toFindings(answerOf(text.slice(text.indexOf("{"))), view.items, state.pkg.ai_findings ?? [], code);
    } catch {
      return json({ error: "The agent's answer was not a list of findings: try again." }, 502);
    }
    const pkg = { ...state.pkg, ai_findings: [...(state.pkg.ai_findings ?? []), ...found] };
    const project = await env.DB.prepare("SELECT country FROM project WHERE id = ?").bind(projectId).first<{ country: string }>();
    const answer = await engine(env, { ...state, pkg, tables: await tablesObj.json<Tables>(), location: project?.country ?? "RO",
      reviewer: user.name, ...(state.settings ?? {}) });
    if (answer.error || !answer.view) return json({ error: answer.error ?? "The checks engine did not answer." }, 400);
    const saved = await env.BUCKET.put(k.state, JSON.stringify({ ...state, pkg: answer.pkg, decisions: answer.decisions ?? state.decisions }),
      { ...asJson, onlyIf: { etagMatches: stored.etag } });
    if (!saved) return json({ error: "Someone changed this package meanwhile: send the agent again." }, 409);
    await publish(env, projectId, code, answer.view);
    await logged(env, user.id, "review.agent_found", projectId, { code, found: found.length, model: message.model }).run();
    return json({ review: answer.view, found: found.length });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "The agent could not search." }, 502);
  }
}
