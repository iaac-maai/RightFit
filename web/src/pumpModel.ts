// A booster set drawn as one would recognise it (2 Dec 2026), for the 3D simulator and the AR page: vertical multistage
// pumps side by side on a frame, each with its inline base, its stack of stages, its coupling and its motor with fan
// cover and terminal box; the suction manifold behind, the discharge manifold in front with a valve on each pump, and the
// control cabinet at one end. It is a schematic at the set's real outer size (L × W × H) and with its number of pumps:
// the parts' proportions are generic, not the maker's drawing.
import * as THREE from "three";

const mat = (color: number, metal = 0.1, rough = 0.55) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough });

// L, W, H in metres; the set stands on the floor at the origin, its length along x, its front towards +z
export function pumpSet(L: number, W: number, H: number, pumps: number) {
  const n = Math.max(1, Math.min(8, Math.round(pumps)));
  const g = new THREE.Group();
  const steel = mat(0xc9ced3, 0.75, 0.28), cast = mat(0x5b6168, 0.3, 0.6), motor = mat(0x2f3438, 0.25, 0.5), fan = mat(0x454b50, 0.2, 0.6);
  const frame = mat(0x2b2f33, 0.3, 0.6), red = mat(0xc2402f, 0.1, 0.5), cabinet = mat(0xe4e6e8, 0.05, 0.6), blue = mat(0x2a6fb0, 0.2, 0.5);
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rot?: [number, number, number]) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rot) o.rotation.set(...rot); o.castShadow = true; o.receiveShadow = true; g.add(o); return o;
  };
  const cyl = (r: number, h: number, seg = 32) => new THREE.CylinderGeometry(r, r, h, seg);

  // sizes from the set's outer box: the pumps share the length, the manifolds take the front and back
  const cabW = Math.min(0.32, L * 0.22);
  const usable = n > 1 ? L - cabW * 0.2 : L;
  const step = usable / n;
  const rp = Math.max(0.035, Math.min(step / 5.2, W / 7.5)); // the pump's stages
  const rm = Math.min(rp * 1.45, step / 2.5); // the motor
  const frameH = Math.min(0.08, H * 0.08), baseH = Math.min(0.14, H * 0.14);
  const top = H * 0.97;
  const motorH = (top - frameH - baseH) * 0.42, stackH = (top - frameH - baseH) * 0.42, couplingH = (top - frameH - baseH) * 0.12;
  const zPump = -W * 0.06, zBack = -W / 2 + rp * 0.9, zFront = W / 2 - rp * 0.9;

  // the frame: two rails along the set, a foot plate under each pump
  for (const z of [-W * 0.32, W * 0.2]) add(new THREE.BoxGeometry(L * 0.98, frameH, 0.07), frame, 0, frameH / 2, z);

  const x0 = -L / 2 + step / 2;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * step;
    let y = frameH;
    add(new THREE.BoxGeometry(rp * 3, 0.02, rp * 3), frame, x, y + 0.01, zPump); y += 0.02;
    // the inline base, with its suction (behind) and discharge (in front) at the same height
    add(cyl(rp * 1.35, baseH * 0.9), cast, x, y + baseH * 0.45, zPump);
    const yPort = y + baseH * 0.45;
    add(cyl(rp * 0.55, Math.abs(zBack - zPump)), cast, x, yPort, (zBack + zPump) / 2, [Math.PI / 2, 0, 0]);
    add(cyl(rp * 0.55, Math.abs(zFront - zPump) * 0.55), cast, x, yPort, zPump + Math.abs(zFront - zPump) * 0.275, [Math.PI / 2, 0, 0]);
    y += baseH;
    // the stack of stages: a steel sleeve with a ring at each stage, and the tie bolts
    add(cyl(rp, stackH), steel, x, y + stackH / 2, zPump);
    const rings = Math.max(3, Math.round(stackH / 0.07));
    for (let k = 1; k < rings; k++) add(new THREE.TorusGeometry(rp * 1.01, rp * 0.05, 8, 32), steel, x, y + (stackH * k) / rings, zPump, [Math.PI / 2, 0, 0]);
    for (const a of [0.8, 2.4, 3.9, 5.5]) add(cyl(rp * 0.07, stackH, 8), steel, x + Math.cos(a) * rp * 1.2, y + stackH / 2, zPump + Math.sin(a) * rp * 1.2);
    y += stackH;
    // the pump head and the coupling guard
    add(cyl(rp * 1.25, couplingH * 0.35), cast, x, y + couplingH * 0.175, zPump); y += couplingH * 0.35;
    add(new THREE.CylinderGeometry(rp * 0.85, rp * 1.05, couplingH * 0.65, 24), motor, x, y + couplingH * 0.325, zPump); y += couplingH * 0.65;
    // the motor: a ribbed body, the fan cover on top, the terminal box on its side; kept as one group, "motor-<i>",
    // so a page can lift it out the way a technician would
    const before = g.children.length;
    add(cyl(rm, motorH * 0.8, 40), motor, x, y + motorH * 0.4, zPump);
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      add(new THREE.BoxGeometry(rm * 0.08, motorH * 0.7, rm * 0.16), motor, x + Math.cos(a) * rm * 1.02, y + motorH * 0.42, zPump + Math.sin(a) * rm * 1.02, [0, -a, 0]);
    }
    add(new THREE.CylinderGeometry(rm * 0.95, rm * 1.02, motorH * 0.2, 40), fan, x, y + motorH * 0.9, zPump);
    add(new THREE.BoxGeometry(rm * 0.8, motorH * 0.28, rm * 0.5), fan, x, y + motorH * 0.45, zPump + rm * 1.15);
    const motorGroup = new THREE.Group();
    motorGroup.name = `motor-${i}`;
    motorGroup.userData = { x, z: zPump, base: y, height: motorH, r: rm };
    for (const part of g.children.slice(before)) motorGroup.add(part);
    g.add(motorGroup);
    // the discharge valve on this pump, its red lever towards the front
    const zValve = zPump + Math.abs(zFront - zPump) * 0.6;
    add(new THREE.BoxGeometry(rp * 1.1, rp * 1.1, rp * 0.9), cast, x, yPort, zValve);
    add(new THREE.BoxGeometry(rp * 0.18, rp * 0.9, rp * 0.18), red, x, yPort + rp * 0.95, zValve);
    add(cyl(rp * 0.55, Math.abs(zFront - zValve)), cast, x, yPort, (zFront + zValve) / 2, [Math.PI / 2, 0, 0]);
  }

  // the manifolds along the set: suction behind, discharge in front, a little higher
  const yPortAll = frameH + 0.02 + baseH * 0.45;
  const rman = Math.min(rp * 0.95, W * 0.09);
  add(cyl(rman, L * 0.98), steel, 0, yPortAll, zBack, [0, 0, Math.PI / 2]);
  add(cyl(rman, L * 0.98), steel, 0, yPortAll, zFront, [0, 0, Math.PI / 2]);
  for (const side of [-1, 1]) {
    add(cyl(rman * 1.5, 0.025), steel, side * L * 0.49, yPortAll, zBack, [0, 0, Math.PI / 2]);
    add(cyl(rman * 1.5, 0.025), steel, side * L * 0.49, yPortAll, zFront, [0, 0, Math.PI / 2]);
  }
  // a small membrane tank on the discharge, and the pressure sensor
  const tank = Math.min(0.12, H * 0.12);
  add(new THREE.SphereGeometry(tank, 24, 16), blue, L * 0.38, yPortAll + rman + tank * 0.9, zFront);
  add(cyl(0.012, 0.08, 8), steel, -L * 0.3, yPortAll + rman + 0.04, zFront);

  // the control cabinet, on a post at one end, its door facing the front
  const cabH = Math.min(0.55, H * 0.4), cabD = Math.min(0.2, W * 0.22);
  const cx = L / 2 - cabW / 2, cz = W / 2 - cabD / 2 - 0.01;
  add(new THREE.BoxGeometry(0.05, H * 0.55, 0.05), frame, cx, H * 0.275, cz - cabD * 0.2);
  add(new THREE.BoxGeometry(cabW, cabH, cabD), cabinet, cx, Math.min(H - cabH / 2, H * 0.55 + cabH / 2 - 0.02), cz);
  const door = add(new THREE.BoxGeometry(cabW * 0.86, cabH * 0.86, 0.004), mat(0xd3d6d9, 0.05, 0.5), cx, Math.min(H - cabH / 2, H * 0.55 + cabH / 2 - 0.02), cz + cabD / 2 + 0.002);
  add(new THREE.BoxGeometry(cabW * 0.3, cabH * 0.18, 0.006), mat(0x1d2124, 0.1, 0.3), cx, door.position.y + cabH * 0.2, cz + cabD / 2 + 0.004);
  return g;
}
