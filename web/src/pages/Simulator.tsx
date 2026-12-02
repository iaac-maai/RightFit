// The 3D simulator on the Fit check (2 Dec 2026): the room from the check that ran in Revit, with its walls, door and
// fixed equipment, and one pump set you can drag across the floor and turn. While it moves, a quick look on boxes says
// whether the set and its service space stay inside the room, clear of the equipment and of the door's swing. It is a
// simulator, not the check: it reads the same boxes the check sent, and the check in Revit (S1 to S4) decides.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { pumpSet } from "../pumpModel";
import { short, type Box, type Pt, type RFSet, type RightFit as RF } from "../rightfit";

const SNAP = 50; // mm: the set moves in 50 mm steps, as the smallest room's walls do
const M = 0.001; // mm to metres in the scene
const GREEN = 0x2f7d4f, RED = 0xc2402f, ZONE_OK = 0x2a9d9a;

type Rel = [number, number, number, number, number, number]; // a box around the set's centre: x0, y0, x1, y1, z0, z1
interface Shape { body: Rel; zones: [string, Rel][] }

// The set and its service space, around the set's centre, so they can move and turn together
function shapeOf(s: RFSet): { shape: Shape; at: Pt } {
  const b = s.body, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
  const rel = (z: Box): Rel => [z[0] - cx, z[1] - cy, z[2] - cx, z[3] - cy, z[4] ?? 0, z[5] ?? b[5] ?? 0];
  return { shape: { body: rel(b), zones: s.zones.filter(([w]) => w !== "above the motors").map(([w, z]) => [w, rel(z)]) }, at: [cx, cy] };
}
// a quarter turn at a time, about the centre
function turn(r: Rel, q: number): Rel {
  let [x0, y0, x1, y1] = r;
  for (let i = 0; i < q; i++) [x0, y0, x1, y1] = [-y1, x0, -y0, x1];
  return [x0, y0, x1, y1, r[4], r[5]];
}
const place = (r: Rel, at: Pt, q: number): Rel => { const t = turn(r, q); return [t[0] + at[0], t[1] + at[1], t[2] + at[0], t[3] + at[1], t[4], t[5]]; };

// plain geometry on boxes: inside the room's outline, and overlap with another box (plan, and height when both give it)
function inside(p: Pt, poly: Pt[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] <= ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const boxIn = (r: Rel, poly: Pt[]) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].every((p) => inside(p as Pt, poly));
const overlap = (a: Rel, b: Box) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1
  && (b.length < 6 || (a[4] < (b[5] ?? Infinity) && (b[4] ?? 0) < a[5]));

export interface SimResult { inRoom: boolean; clear: string[]; doorFree: boolean; through: boolean | null }
function look(shape: Shape, at: Pt, q: number, rf: RF, set: RFSet["set"]): SimResult {
  const all = [place(shape.body, at, q), ...shape.zones.map(([, z]) => place(z, at, q))];
  const clear = rf.room.things.filter((t) => all.some((r) => overlap(r, t.box))).map((t) => t.name ?? "equipment");
  const doorFree = !rf.room.doors.some((d) => d.swing && all.some((r) => overlap([r[0], r[1], r[2], r[3], 0, 1], [d.swing![0], d.swing![1], d.swing![2], d.swing![3]])));
  const widest = Math.max(0, ...rf.room.doors.map((d) => d.width ?? 0));
  const L = set.L ?? shape.body[2] - shape.body[0], W = set.W ?? shape.body[3] - shape.body[1];
  return { inRoom: all.every((r) => boxIn(r, rf.room.outline)), clear, doorFree, through: widest ? Math.min(L, W) < widest : null };
}

export default function Simulator({ rf, s }: { rf: RF; s: RFSet }) {
  const host = useRef<HTMLDivElement>(null);
  const start = shapeOf(s);
  const [at, setAt] = useState<Pt>(start.at);
  const [q, setQ] = useState(0);
  const state = useRef({ at: start.at, q: 0 });
  const redraw = useRef<(at: Pt, q: number, ok: boolean) => void>(() => undefined);
  const res = look(start.shape, at, q, rf, s.set);
  const ok = res.inRoom && !res.clear.length && res.doorFree;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const width = el.clientWidth, height = Math.max(380, Math.round(width * 0.62));
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 200);
    // plan x to the right, plan y away from the viewer, height up
    const v = (x: number, y: number, z = 0) => new THREE.Vector3(x * M, z * M, -y * M);

    const ol = rf.room.outline, H = rf.room.height ?? 2800;
    const xs = ol.map((p) => p[0]), ys = ol.map((p) => p[1]);
    const mid: Pt = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * M;
    camera.position.copy(v(mid[0] - span * 600, mid[1] - span * 1100, span * 1900));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(v(mid[0], mid[1], 0));
    controls.maxPolarAngle = Math.PI / 2.05;
    controls.enableDamping = true;
    controls.update();

    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8dde0, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.copy(v(mid[0] - 4000, mid[1] - 6000, 9000));
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span });
    sun.target.position.copy(v(mid[0], mid[1], 0));
    scene.add(sun, sun.target);

    // the floor, the room's own shape
    const floorShape = new THREE.Shape(ol.map((p) => new THREE.Vector2(p[0] * M, p[1] * M)));
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(floorShape), new THREE.MeshStandardMaterial({ color: 0xf4f4f1, side: THREE.DoubleSide }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const grid = new THREE.GridHelper(span * 1.6, Math.round(span * 1.6 * 2), 0xd9d9d9, 0xeaeaea);
    grid.position.copy(v(mid[0], mid[1], 1));
    scene.add(grid);

    // the walls, cut low so the room can be seen into, and a thin line where they would rise to the ceiling
    const cut = Math.min(H, 1100);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9 });
    ol.forEach((p, i) => {
      const n = ol[(i + 1) % ol.length], len = Math.hypot(n[0] - p[0], n[1] - p[1]);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len * M + .2, cut * M, .2), wallMat);
      wall.position.copy(v((p[0] + n[0]) / 2, (p[1] + n[1]) / 2, cut / 2));
      wall.rotation.y = Math.atan2(n[1] - p[1], n[0] - p[0]);
      wall.castShadow = wall.receiveShadow = true;
      scene.add(wall);
    });

    // the door's swing on the floor, and the fixed equipment
    for (const d of rf.room.doors) {
      if (!d.swing) continue;
      const [x0, y0, x1, y1] = d.swing;
      const sw = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * M, (y1 - y0) * M), new THREE.MeshBasicMaterial({ color: 0xe0a33a, transparent: true, opacity: .25 }));
      sw.rotation.x = -Math.PI / 2;
      sw.position.copy(v((x0 + x1) / 2, (y0 + y1) / 2, 3));
      scene.add(sw);
    }
    for (const t of rf.room.things) {
      const [x0, y0, x1, y1, z0 = 0, z1 = 1000] = t.box;
      const round = /vessel/i.test(t.name ?? "");
      const geo = round ? new THREE.CylinderGeometry(Math.min(x1 - x0, y1 - y0) * M / 2, Math.min(x1 - x0, y1 - y0) * M / 2, (z1 - z0) * M, 32)
        : new THREE.BoxGeometry((x1 - x0) * M, (z1 - z0) * M, (y1 - y0) * M);
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xb9bec2, roughness: .8 }));
      m.position.copy(v((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    }

    // the pump set: its body, its pumps as cylinders, its service space as see-through boxes
    const set = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: GREEN, roughness: .5 });
    const edgeBody = new THREE.LineBasicMaterial({ color: GREEN });
    const [bx0, by0, bx1, by1, bz0, bz1] = start.shape.body;
    // the set as one would recognise it (pumpModel.ts), its front towards the room's front (plan y, the scene's -z),
    // on a floor plate and inside an outline of its box, both in the colour of the quick look
    const bodyGeo = new THREE.BoxGeometry((bx1 - bx0) * M, (bz1 - bz0) * M, (by1 - by0) * M);
    const centre = new THREE.Vector3((bx0 + bx1) / 2 * M, (bz0 + bz1) / 2 * M, -(by0 + by1) / 2 * M);
    const real = pumpSet((bx1 - bx0) * M, (by1 - by0) * M, (bz1 - bz0) * M, s.set.pumps ?? 2);
    real.rotation.y = Math.PI;
    real.position.set(centre.x, bz0 * M, centre.z);
    set.add(real);
    const plate = new THREE.Mesh(new THREE.BoxGeometry((bx1 - bx0) * M, 0.01, (by1 - by0) * M), bodyMat);
    plate.position.set(centre.x, bz0 * M + 0.005, centre.z);
    const hit = new THREE.Mesh(bodyGeo, new THREE.MeshBasicMaterial({ visible: false })); // what the mouse grabs
    hit.position.copy(centre);
    const bodyEdge = new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), edgeBody);
    bodyEdge.position.copy(centre);
    set.add(plate, hit, bodyEdge);
    const zoneMat = new THREE.MeshBasicMaterial({ color: ZONE_OK, transparent: true, opacity: .14, depthWrite: false });
    const edgeMat = new THREE.LineBasicMaterial({ color: ZONE_OK });
    for (const [, z] of start.shape.zones) {
      const g = new THREE.BoxGeometry((z[2] - z[0]) * M, (z[5] - z[4]) * M, (z[3] - z[1]) * M);
      const m = new THREE.Mesh(g, zoneMat);
      m.position.set((z[0] + z[2]) / 2 * M, (z[4] + z[5]) / 2 * M, -(z[1] + z[3]) / 2 * M);
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), edgeMat);
      e.position.copy(m.position);
      set.add(m, e);
    }
    scene.add(set);
    redraw.current = (p, turns, good) => {
      set.position.set(p[0] * M, 0, -p[1] * M);
      set.rotation.y = (turns * Math.PI) / 2;
      bodyMat.color.setHex(good ? GREEN : RED);
      edgeBody.color.setHex(good ? GREEN : RED);
      zoneMat.color.setHex(good ? ZONE_OK : RED);
      edgeMat.color.setHex(good ? ZONE_OK : RED);
    };
    redraw.current(state.current.at, state.current.q, true);

    // drag the set across the floor; drag anywhere else to turn the view, wheel to zoom
    const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let grab: Pt | null = null;
    const hitAt = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera);
    };
    const onDown = (e: PointerEvent) => {
      hitAt(e);
      if (!ray.intersectObject(set, true).length) return;
      const p = ray.ray.intersectPlane(ground, new THREE.Vector3());
      if (!p) return;
      grab = [p.x / M - state.current.at[0], -p.z / M - state.current.at[1]];
      controls.enabled = false;
      renderer.domElement.setPointerCapture(e.pointerId);
      renderer.domElement.style.cursor = "grabbing";
    };
    const onMove = (e: PointerEvent) => {
      hitAt(e);
      if (!grab) { renderer.domElement.style.cursor = ray.intersectObject(set, true).length ? "grab" : ""; return; }
      const p = ray.ray.intersectPlane(ground, new THREE.Vector3());
      if (!p) return;
      const next: Pt = [Math.round((p.x / M - grab[0]) / SNAP) * SNAP, Math.round((-p.z / M - grab[1]) / SNAP) * SNAP];
      state.current.at = next;
      setAt(next);
    };
    const onUp = () => { grab = null; controls.enabled = true; renderer.domElement.style.cursor = ""; };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointermove", onMove);
    renderer.domElement.addEventListener("pointerup", onUp);

    let alive = true;
    const frame = () => { if (!alive) return; controls.update(); renderer.render(scene, camera); requestAnimationFrame(frame); };
    frame();
    const resize = () => {
      const w = el.clientWidth, h = Math.max(380, Math.round(w * 0.62));
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", resize);
    return () => {
      alive = false;
      window.removeEventListener("resize", resize);
      controls.dispose();
      renderer.dispose();
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
      el.removeChild(renderer.domElement);
    };
  }, [rf, s]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { state.current = { at, q }; redraw.current(at, q, ok); }, [at, q, ok]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.key === "r" || e.key === "R") && !(e.target as HTMLElement).closest("input, textarea")) setQ((x) => (x + 1) % 4); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const moved = Math.round(Math.hypot(at[0] - start.at[0], at[1] - start.at[1]));
  const rows: [boolean | null, string][] = [
    [res.inRoom, res.inRoom ? "Inside the room with its service space" : "Out of the room: the set or its service space crosses a wall"],
    [!res.clear.length, res.clear.length ? `In the way of ${res.clear.join(", ")}` : "Clear of the fixed equipment"],
    [res.doorFree, res.doorFree ? "Clear of the door's swing" : "In the door's swing"],
    [res.through, res.through == null ? "No door width in the check" : res.through ? "Goes through the widest door" : "Wider than the widest door"],
  ];
  return (
    <div className="sim">
      <div ref={host} className="sim-view" aria-label={`3D room ${rf.room.name ?? ""} with ${s.label}; drag the set to move it, R to turn it`} />
      <div className="sim-hud">
        <b>{short(s.label)}</b>
        <ul>{rows.map(([good, text]) => <li key={text}><span className={`rf-mark ${good == null ? "q" : good ? "ok" : "no"}`} aria-hidden="true">{good == null ? "?" : good ? "✓" : "✕"}</span>{text}</li>)}</ul>
        <div className="sim-btns">
          <button type="button" className="btn small" onClick={() => setQ((x) => (x + 1) % 4)}>Turn 90°</button>
          <button type="button" className="btn small" disabled={!moved && !q} onClick={() => { setAt(start.at); setQ(0); }}>Back to the model</button>
        </div>
        <small>{moved || q ? `Moved ${(moved / 1000).toFixed(2)} m${q ? `, turned ${q * 90}°` : ""}. ` : ""}Drag the set, R to turn it, drag the room to look around. A quick look on the check's boxes: the check in Revit decides.</small>
      </div>
    </div>
  );
}
