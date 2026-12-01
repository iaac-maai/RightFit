// The people of a project, edited where the team is shown (spec/features/rightfit_online.md, section 4): a consultant
// changes anyone's company and role, everyone their own company, and each person their own photo.
import { json, logged, membership, now, readBody, type Env, type User } from "./data";
import { photoType } from "./photo";
import { isRole, ROLE_LABEL, type Role } from "./roles";

const PHOTO_BYTES = 512 * 1024; // the page shrinks a photo to 256 px before it sends it

export async function peopleRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const m = path.match(/^\/api\/projects\/([\w-]+)\/members\/([\w-]+)\/edit$/);
  if (m && method === "POST") return editMember(request, env, user, m[1], m[2]);
  if (path === "/api/account/photo" && method === "POST") return setPhoto(request, env, user);
  if (path === "/api/account/photo/remove" && method === "POST") return removePhoto(env, user);
  const a = path.match(/^\/api\/photos\/([\w-]+)$/);
  if (a && method === "GET") return photo(env, a[1]);
  return null;
}

// POST /api/projects/<id>/members/<member>/edit {company, role}
async function editMember(request: Request, env: Env, user: User, projectId: string, memberId: string) {
  const me = await membership(env, projectId, user.id);
  if (!me) return json({ error: "No such project, or you are not in it." }, 404);
  const target = await env.DB.prepare("SELECT id, role, company FROM member WHERE id = ? AND project_id = ?").bind(memberId, projectId)
    .first<{ id: string; role: Role; company: string }>();
  if (!target) return json({ error: "No such person in this project." }, 404);
  const own = target.id === me.id;
  if (me.role !== "consultant" && !own) return json({ error: "Only a consultant edits other people in the project." }, 403);
  const body = await readBody(request);
  const company = typeof body.company === "string" ? body.company.trim().slice(0, 120) : target.company;
  const role = body.role === undefined ? target.role : body.role;
  if (!isRole(role)) return json({ error: "Pick a role." }, 400);
  if (role !== target.role) {
    if (me.role !== "consultant") return json({ error: "Only a consultant changes a role." }, 403);
    if (target.role === "consultant") {
      const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM member WHERE project_id = ? AND role = 'consultant'").bind(projectId).first<{ n: number }>();
      if ((left?.n ?? 0) <= 1) return json({ error: "A project keeps at least one consultant: make someone else consultant first." }, 409);
    }
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE member SET company = ?, role = ? WHERE id = ?").bind(company, role, memberId),
    logged(env, user.id, "member.edited", projectId, { member: memberId, from: ROLE_LABEL[target.role], to: ROLE_LABEL[role], company: company !== target.company }),
  ]);
  return json({ ok: true });
}

// POST /api/account/photo (the image itself): it replaces the person's photo, the Google one too
async function setPhoto(request: Request, env: Env, user: User) {
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > PHOTO_BYTES) return json({ error: "The photo is too large." }, 413);
  const type = photoType(bytes);
  if (!type) return json({ error: "Send a PNG or JPEG photo." }, 400);
  await env.BUCKET.put(`photos/${user.id}`, bytes, { httpMetadata: { contentType: type } });
  const url = `/api/photos/${user.id}?v=${Date.now()}`;
  await env.DB.batch([
    env.DB.prepare(`UPDATE "user" SET image = ?, "updatedAt" = ? WHERE id = ?`).bind(url, now(), user.id),
    logged(env, user.id, "account.photo", null, { set: true }),
  ]);
  return json({ image: url });
}

async function removePhoto(env: Env, user: User) {
  await env.BUCKET.delete(`photos/${user.id}`);
  await env.DB.batch([
    env.DB.prepare(`UPDATE "user" SET image = NULL, "updatedAt" = ? WHERE id = ?`).bind(now(), user.id),
    logged(env, user.id, "account.photo", null, { set: false }),
  ]);
  return json({ image: null });
}

// GET /api/photos/<user>: for anyone signed in, as a photo from Google would be
async function photo(env: Env, userId: string) {
  const object = await env.BUCKET.get(`photos/${userId}`);
  if (!object) return json({ error: "No photo." }, 404);
  return new Response(object.body, {
    headers: { "Content-Type": object.httpMetadata?.contentType ?? "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
