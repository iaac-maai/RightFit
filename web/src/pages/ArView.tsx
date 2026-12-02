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
function model(a: ArSet) {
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
  return g;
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
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"making" | "ready" | "failed">("making");
  useEffect(() => {
    if (!a || !host.current) return;
    let url = "", alive = true;
    (async () => {
      try {
        await import("@google/model-viewer"); // the viewer loads only on this page
        const scene = new THREE.Scene();
        scene.add(model(a));
        const glb = (await new GLTFExporter().parseAsync(scene, { binary: true })) as ArrayBuffer;
        if (!alive) return;
        url = URL.createObjectURL(new Blob([glb], { type: "model/gltf-binary" }));
        const v = document.createElement("model-viewer");
        Object.entries({ src: url, ar: "", "ar-modes": "webxr quick-look", "ar-scale": "fixed", "ar-placement": "floor",
          "camera-controls": "", "auto-rotate": "", "shadow-intensity": "1", alt: `${a.n} at real size, with its service space` })
          .forEach(([k, v2]) => v.setAttribute(k, v2));
        v.className = "ar-viewer";
        const btn = document.createElement("button");
        btn.slot = "ar-button"; btn.className = "btn p ar-go"; btn.textContent = "See it in your room";
        v.appendChild(btn);
        host.current?.replaceChildren(v);
        setState("ready");
      } catch { setState("failed"); }
    })();
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [window.location.hash]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!a) return <main className="ar-page"><h1>RightFit · AR</h1><p>This link does not hold a pump set. Open it from a project's Simulators page.</p></main>;
  return (
    <main className="ar-page">
      <header><span className="brand-tag">RightFit · AR</span><h1>{a.n}</h1>
        <p>{a.L} × {a.W} × {a.H} mm · {a.p} pumps · service space {a.f} mm in front, {a.s} mm at the sides{a.b ? `, ${a.b} mm behind` : ""}{a.t ? `, ${a.t} mm above` : ""}</p>
        <p className="ar-area"><b>{areas(a).all.toFixed(2)} m²</b> of floor with its service space · the set alone {areas(a).set.toFixed(2)} m²</p></header>
      <div className="ar-host">
        <div ref={host} className="ar-mount" />
        {state === "making" && <span className="spinner ar-wait" aria-label="Making the model" />}
      </div>
      {state === "failed" && <p className="err">This browser could not make the 3D model.</p>}
      <p className="ar-note">On a phone, tap <b>See it in your room</b> and point the camera at the floor: the set stands there at its real size, with the space a technician needs around it in see-through blue and the floor it takes marked in green. Pumps are drawn as a schematic at the set's real size. Whether it fits a room is the Fit check's answer, not this view's.</p>
    </main>
  );
}
