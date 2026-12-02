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
  return g;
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
        <p>{a.L} × {a.W} × {a.H} mm · {a.p} pumps · service space {a.f} mm in front, {a.s} mm at the sides{a.b ? `, ${a.b} mm behind` : ""}{a.t ? `, ${a.t} mm above` : ""}</p></header>
      <div className="ar-host">
        <div ref={host} className="ar-mount" />
        {state === "making" && <span className="spinner ar-wait" aria-label="Making the model" />}
      </div>
      {state === "failed" && <p className="err">This browser could not make the 3D model.</p>}
      <p className="ar-note">On a phone, tap <b>See it in your room</b> and point the camera at the floor: the set stands there at its real size, with the space a technician needs around it in see-through blue. Pumps are drawn as a schematic at the set's real size. Whether it fits a room is the Fit check's answer, not this view's.</p>
    </main>
  );
}
