// A pump set at real size in augmented reality (2 Dec 2026). Public, with no account: everything the page shows is in
// its own link (the set's name, its size, its pumps and its service space in mm), written by the Simulators page of a
// project, so no project data is read here. The model is built in the browser and opened with model-viewer: on a phone
// it stands on the floor at real size (iPhone: Quick Look; Android: Chrome's AR), on a laptop it turns in 3D.
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { pumpSet } from "../pumpModel";

import type { ArSet } from "../ar";
function readLink(hash: string): ArSet | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  const n = (k: string, lo: number, hi: number) => { const v = Number(q.get(k)); return Number.isFinite(v) && v >= lo && v <= hi ? v : NaN; };
  const a = { n: (q.get("n") ?? "Pump set").slice(0, 80), L: n("L", 100, 6000), W: n("W", 100, 6000), H: n("H", 100, 4000), p: n("p", 1, 8),
    f: n("f", 0, 3000), s: n("s", 0, 3000), b: n("b", 0, 3000), t: n("t", 0, 3000) };
  return [a.L, a.W, a.H, a.p, a.f, a.s, a.b, a.t].some(Number.isNaN) ? null : a;
}

// The set as a model, in metres, standing on the floor at the origin, its front towards the viewer (pumpModel.ts), and
// the service space as see-through boxes around it
function model(a: ArSet, service: boolean) {
  const m = 0.001, g = new THREE.Group();
  const L = a.L * m, W = a.W * m, H = a.H * m;
  const mat = (c: number, o = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: .5, metalness: o < 1 ? 0 : .1, transparent: o < 1, opacity: o, depthWrite: o === 1 });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mt: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mt); b.position.set(x, y, z); g.add(b); return b;
  };
  g.add(pumpSet(L, W, H, a.p));
  // the service space: in front (towards the viewer), at the sides, behind and above
  const zone = mat(0x2a9d9a, .22);
  if (a.f) box(L, H, a.f * m, 0, H / 2, W / 2 + a.f * m / 2, zone);
  if (a.s) { box(a.s * m, H, W, -L / 2 - a.s * m / 2, H / 2, 0, zone); box(a.s * m, H, W, L / 2 + a.s * m / 2, H / 2, 0, zone); }
  if (a.b) box(L, H, a.b * m, 0, H / 2, -W / 2 - a.b * m / 2, zone);
  if (a.t) box(L, a.t * m, W, 0, H + a.t * m / 2, 0, zone);
  // the footprint on the floor: a mat under the set and its service space, the set's own footprint darker, and the two
  // areas written on the floor in front of it
  const fx = L + 2 * a.s * m, fz = W + (a.f + a.b) * m, cz = ((a.f - a.b) * m) / 2;
  const flat = (w: number, d: number, x: number, z: number, y: number, mt: THREE.Material) => {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mt); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); g.add(p); return p;
  };
  flat(fx, fz, 0, cz, 0.002, mat(0x2f7d4f, .28));
  flat(L, W, 0, 0, 0.003, mat(0x2f7d4f, .55));
  const rim = mat(0x2f7d4f), t = 0.012;
  box(fx, 0.004, t, 0, 0.004, cz + fz / 2, rim); box(fx, 0.004, t, 0, 0.004, cz - fz / 2, rim);
  box(t, 0.004, fz, fx / 2, 0.004, cz, rim); box(t, 0.004, fz, -fx / 2, 0.004, cz, rim);
  const lw = Math.max(0.6, Math.min(fx, 1.4)), lh = lw / 4;
  const label = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), new THREE.MeshBasicMaterial({ map: areaLabel(a), transparent: true }));
  label.rotation.x = -Math.PI / 2; label.position.set(0, 0.004, cz + fz / 2 + 0.04 + lh / 2);
  g.add(label);
  if (service && (a.t || a.f)) serviced(g, a, W, H, mat);
  return g;
}

// How the set is serviced: a technician kneeling in the front service space with a toolbox, and the first pump's motor
// lifted straight up into the space above (as a see-through ghost, with an arrow), the reason both spaces exist. On an
// Android phone the motor also rises and comes back; iPhone's AR shows the scene still.
function serviced(g: THREE.Group, a: ArSet, W: number, H: number, mat: (c: number, o?: number) => THREE.Material) {
  const m = 0.001, motor = g.getObjectByName("motor-0");
  if (motor && a.t) {
    const lift = Math.min(a.t * m * 0.85, 0.6);
    const ghost = motor.clone(true);
    ghost.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) mesh.material = mat(0x9fd3d1, .22); });
    ghost.position.y += lift; ghost.name = "motor-lifted";
    g.add(ghost);
    const { x, z, base, height } = motor.userData as { x: number; z: number; base: number; height: number };
    const arrow = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, lift * 0.7, 12), mat(0x14432a));
    shaft.position.set(0, base + height + lift * 0.35, 0);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.06, 16), mat(0x14432a));
    tip.position.set(0, base + height + lift * 0.7 + 0.03, 0);
    arrow.add(shaft, tip); arrow.position.set(x - 0.12, 0, z);
    g.add(arrow);
    // Android: the real motor rises into the ghost and comes back, over 4 s
    const t = [0, 1, 2, 3, 4], y0 = motor.position.y;
    const clip = new THREE.AnimationClip("lift the motor", 4, [
      new THREE.VectorKeyframeTrack("motor-0.position", t, [0, y0, 0, 0, y0, 0, 0, y0 + lift, 0, 0, y0 + lift, 0, 0, y0, 0]),
    ]);
    g.animations = [clip];
    g.userData.lift = lift;
  }
  if (a.f) person(g, a.f * m, W, H, mat);
}

// a technician kneeling in front of the set, facing it, with a toolbox: simple shapes at a person's real size
function person(g: THREE.Group, f: number, W: number, H: number, mat: (c: number, o?: number) => THREE.Material) {
  const p = new THREE.Group(), skin = mat(0xb9bec4), work = mat(0x5d6b78), boot = mat(0x2b2f33);
  const part = (geo: THREE.BufferGeometry, mt: THREE.Material, x: number, y: number, z: number, rx = 0) => {
    const o = new THREE.Mesh(geo, mt); o.position.set(x, y, z); o.rotation.set(rx, 0, 0); p.add(o); return o;
  };
  const limb = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 6, 12);
  // kneeling on the right knee, facing the set (towards -z): the right shin flat on the floor behind, the left foot
  // planted in front, the back leaning in and both hands reaching for the pump
  part(limb(0.05, 0.34), work, 0.1, 0.055, 0.2, Math.PI / 2);     // right shin, flat on the floor
  part(limb(0.065, 0.36), work, 0.1, 0.28, 0.01);                 // right thigh, upright from the knee
  part(new THREE.BoxGeometry(0.1, 0.07, 0.22), boot, 0.1, 0.035, 0.42); // right boot, behind
  part(limb(0.05, 0.36), work, -0.1, 0.27, -0.36);                // left shin, upright
  part(limb(0.065, 0.34), work, -0.1, 0.49, -0.17, Math.PI / 2);  // left thigh, level, knee forward
  part(new THREE.BoxGeometry(0.1, 0.07, 0.24), boot, -0.1, 0.035, -0.42); // left boot, in front
  const torso = part(limb(0.15, 0.34), work, 0, 0.8, -0.08, -0.28); // the body, leaning in
  torso.scale.set(1.25, 1, 0.85);
  part(new THREE.SphereGeometry(0.1, 24, 16), skin, 0, 1.17, -0.2);  // the head
  part(new THREE.CylinderGeometry(0.115, 0.115, 0.03, 24), mat(0xe6b422), 0, 1.24, -0.2); // a hard hat's brim
  part(new THREE.SphereGeometry(0.105, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe6b422), 0, 1.24, -0.2); // and its crown
  part(limb(0.045, 0.42), work, 0.19, 0.86, -0.34, 1.04);  // arms reaching for the pump
  part(limb(0.045, 0.42), work, -0.19, 0.86, -0.34, 1.04);
  p.position.set(-0.15, 0, W / 2 + Math.max(0.42, f * 0.62)); // in the front service space, facing the set (-z)
  g.add(p);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.2), mat(0xc2402f));
  box.position.set(0.45, 0.09, W / 2 + f * 0.55);
  g.add(box);
  void H;
}

// the areas, written on a picture that lies on the floor: with the service space, and the set alone
export const areas = (a: ArSet) => ({ all: ((a.L + 2 * a.s) * (a.W + a.f + a.b)) / 1e6, set: (a.L * a.W) / 1e6 });
function areaLabel(a: ArSet) {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256;
  const x = c.getContext("2d")!;
  x.fillStyle = "rgba(255,255,255,0.92)"; x.beginPath(); x.roundRect(8, 8, 1008, 240, 40); x.fill();
  x.fillStyle = "#14432a"; x.textAlign = "center"; x.textBaseline = "middle";
  x.font = "700 92px -apple-system, Helvetica, Arial, sans-serif";
  x.fillText(`${areas(a).all.toFixed(2)} m²`, 512, 100);
  x.fillStyle = "#3d4a42"; x.font = "500 46px -apple-system, Helvetica, Arial, sans-serif";
  x.fillText(`with its service space · the set alone ${areas(a).set.toFixed(2)} m²`, 512, 188);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function ArView() {
  const a = readLink(window.location.hash);
  // two scenes from the same link: the set on its own, to place it in a space, or with a technician servicing it
  const [mode, setMode] = useState<"place" | "service">("place");
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"making" | "ready" | "failed">("making");
  useEffect(() => {
    if (!a || !host.current) return;
    let url = "", usdzUrl = "", alive = true;
    (async () => {
      try {
        await import("@google/model-viewer"); // the viewer loads only on this page
        const scene = new THREE.Scene();
        scene.add(model(a, mode === "service"));
        scene.updateMatrixWorld(true); // every part's place worked out before export: the iPhone file reads them from here
        const set = scene.children[0] as THREE.Group;
        const glb = (await new GLTFExporter().parseAsync(scene, { binary: true, animations: set.animations })) as ArrayBuffer;
        // iPhone: our own USDZ, with the motor's lift written into it (usdzMotion.ts)
        const { USDZExporter } = await import("three/examples/jsm/exporters/USDZExporter.js");
        const { liftMotor } = await import("../usdzMotion");
        const still = await new USDZExporter().parseAsync(scene, { quickLookCompatible: true });
        const lift = (set.userData.lift as number | undefined) ?? 0;
        const usdz = lift ? liftMotor(new Uint8Array(still), lift) : new Uint8Array(still);
        if (!alive) return;
        url = URL.createObjectURL(new Blob([glb], { type: "model/gltf-binary" }));
        usdzUrl = URL.createObjectURL(new Blob([usdz as BlobPart], { type: "model/vnd.usdz+zip" }));
        const v = document.createElement("model-viewer");
        Object.entries({ src: url, "ios-src": usdzUrl, ar: "", "ar-modes": "webxr quick-look", "ar-scale": "fixed", "ar-placement": "floor",
          "camera-controls": "", autoplay: "", "shadow-intensity": "1", alt: `${a.n} at real size, with its service space` })
          .forEach(([k, v2]) => v.setAttribute(k, v2));
        v.className = "ar-viewer";
        const btn = document.createElement("button");
        btn.slot = "ar-button"; btn.className = "btn p ar-go"; btn.textContent = "See it in your room";
        v.appendChild(btn);
        host.current?.replaceChildren(v);
        setState("ready");
      } catch { setState("failed"); }
    })();
    return () => { alive = false; if (url) URL.revokeObjectURL(url); if (usdzUrl) URL.revokeObjectURL(usdzUrl); };
  }, [window.location.hash, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a) return <main className="ar-page"><h1>RightFit · AR</h1><p>This link does not hold a pump set. Open it from a project's Simulators page.</p></main>;
  return (
    <main className="ar-page">
      <header><span className="brand-tag">RightFit · AR</span><h1>{a.n}</h1>
        <p>{a.L} × {a.W} × {a.H} mm · {a.p} pumps · service space {a.f} mm in front, {a.s} mm at the sides{a.b ? `, ${a.b} mm behind` : ""}{a.t ? `, ${a.t} mm above` : ""}</p>
        <p className="ar-area"><b>{areas(a).all.toFixed(2)} m²</b> of floor with its service space · the set alone {areas(a).set.toFixed(2)} m²</p></header>
      <span className="fw-seg ar-modes" role="tablist" aria-label="What to see">
        <button type="button" role="tab" aria-selected={mode === "place"} onClick={() => { setState("making"); setMode("place"); }}>Place the set</button>
        <button type="button" role="tab" aria-selected={mode === "service"} onClick={() => { setState("making"); setMode("service"); }}>How it's serviced</button>
      </span>
      <div className="ar-host">
        <div ref={host} className="ar-mount" />
        {state === "making" && <span className="spinner ar-wait" aria-label="Making the model" />}
      </div>
      {state === "failed" && <p className="err">This browser could not make the 3D model.</p>}
      <p className="ar-note">On a phone, tap <b>See it in your room</b> and point the camera at the floor: the set stands there at its real size, with the space a technician needs around it in see-through blue and the floor it takes marked in green. <b>How it's serviced</b> adds a technician kneeling in the front space and the motor lifting out into the space above. To switch on a phone, close the AR view, pick the other scene and open it again. Pumps are drawn as a schematic at the set's real size. Whether it fits a room is the Fit check's answer, not this view's.</p>
    </main>
  );
}
