/* BO AZ — the dovetail cube in real 3D.
   Hero: the cube turns to show BOAZ and comes apart.
   Down the page: each piece flies to the workshop card of its colour.
   Closer: three pieces rebuild the cube, the yellow one waits for the visitor. */
import * as THREE from './vendor/three.module.min.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const D = document, H = D.documentElement;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const still = () => RM || H.classList.contains('a11y-still');

const HX = D.getElementById('hero'), PIN = D.getElementById('hxPin'), STAGE = PIN && PIN.querySelector('.hx-stage');
const HOME = D.getElementById('pg-home');
function main() {
if (!HX || !STAGE || still()) return;

/* ---------- renderer ---------- */
const cv = D.createElement('canvas');
cv.className = 'gl-pieces'; cv.setAttribute('aria-hidden', 'true');
let R;
try { R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
catch (e) { return; }
if (!R.getContext()) return;
R.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
R.outputColorSpace = THREE.SRGBColorSpace;
R.toneMapping = THREE.NeutralToneMapping;
R.toneMappingExposure = 1.14;
D.body.appendChild(cv);

const scene = new THREE.Scene();
const pm = new THREE.PMREMGenerator(R);
scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
scene.environmentIntensity = .32;
const key = new THREE.DirectionalLight(0xfff2df, 2.7); key.position.set(-.75, .95, .55); scene.add(key);
const fill = new THREE.DirectionalLight(0xdfeeff, .28); fill.position.set(.9, -.1, .35); scene.add(fill);
const rim = new THREE.DirectionalLight(0xffffff, .55); rim.position.set(.3, .6, -1); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xffffff, 0x1c2220, .3));

const cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
cam.position.z = 1000;

/* ---------- geometry: 2×2×2 cube in four pieces ----------
   profile coords: a = depth from the back (front face at a=2), y = height. extruded along x. */
const BT = .035;
const piece = (pts, x0, x1) => {
  const s = new THREE.Shape(pts.map(([a, y]) => new THREE.Vector2(a, y)));
  const len = x1 - x0;
  const g = new THREE.ExtrudeGeometry(s, { depth: len - 2 * BT, steps: 1, curveSegments: 1, bevelEnabled: true, bevelThickness: BT, bevelSize: BT, bevelOffset: -BT, bevelSegments: 3 });
  g.translate(0, 0, BT);
  g.rotateY(-Math.PI / 2);            /* (a, y, e) → (−e, y, a) */
  g.translate(x0 + len, 0, 0);       /* x from x0 to x1 */
  g.translate(-1, -1, -1);           /* cube centred on the origin */
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  g.computeBoundingSphere();
  return { g, o: c };
};
const YEL = [[2, 1], [2, 2], [1.05, 2], [1.05, 1.8], [.8, 1.8], [.8, 1.45], [1.05, 1.45], [1.05, 1]];
const WHT = [[0, 1], [.75, 1], [.75, 1.3], [1.05, 1.3], [1.05, 1.45], [.8, 1.45], [.8, 1.8], [1.05, 1.8], [1.05, 2], [0, 2]];
const BOT = [[0, 0], [2, 0], [2, 1], [1.05, 1], [1.05, 1.3], [.75, 1.3], [.75, 1], [0, 1]];

const mat = hex => new THREE.MeshStandardMaterial({ color: hex, roughness: .58, metalness: 0 });
/* order = the workshop card each piece lands on */
const DEF = [
  { name: 'yellow', ...piece(YEL, 0, 2), m: mat(0xefbb5c), ex: [1.25, .8, .75], spin: [.3, 1, .2], card: 0 },
  { name: 'blue', ...piece(BOT, 1, 2), m: mat(0x93bfd3), ex: [1.2, -1.05, -.35], spin: [-.4, 1, .1], card: 1 },
  { name: 'terra', ...piece(BOT, 0, 1), m: mat(0xd0765f), ex: [-1.3, -.95, .85], spin: [.2, -1, .3], card: 2 },
  { name: 'white', ...piece(WHT, 0, 2), m: mat(0xdcd7cf), ex: [-1.25, .85, -.6], spin: [-.2, -1, -.3], card: 3 },
];
const P = DEF.map(d => { const mesh = new THREE.Mesh(d.g, d.m); scene.add(mesh); return { ...d, mesh, ext: d.g.boundingSphere.radius }; });

/* BOAZ, embossed on the blue end face */
{
  const c = D.createElement('canvas'); c.width = 1024; c.height = 384;
  const x = c.getContext('2d');
  x.font = 'italic 800 230px Rubik, "Arial Rounded MT Bold", Arial, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const T = 'BOAZ', cx = 512, cy = 200;
  x.fillStyle = 'rgba(20,55,75,.42)'; x.fillText(T, cx + 7, cy + 8);
  x.fillStyle = 'rgba(255,255,255,.55)'; x.fillText(T, cx - 4, cy - 5);
  x.fillStyle = '#9dc8da'; x.fillText(T, cx, cy);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const dm = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: .55, depthWrite: false });
  const dg = new THREE.PlaneGeometry(1.62, .61);
  dg.rotateY(Math.PI / 2);
  const blue = P[1];
  const dec = new THREE.Mesh(dg, dm);
  /* cube coords: face x=+1, y around −.42, z around 0 → blue-local */
  dec.position.set(1.004 - blue.o.x, -.42 - blue.o.y, -.02 - blue.o.z);
  blue.mesh.add(dec);
}

/* ---------- helpers ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const eOut = t => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const eul = new THREE.Euler(), qa = Q(), qb = Q(), tv = V(), tv2 = V();
const cubeQ = (tilt, turn, roll = 0) => Q().setFromEuler(eul.set(tilt, turn, roll, 'XYZ'));
const toW = (sx, sy, v = V()) => v.set(sx, -sy, 0);

/* each pose: p (world position), q (quaternion), s (pixels per unit) */
const pose = () => ({ p: V(), q: Q(), s: 1 });
const mix = (A, B, t, out, arc = 0, spinAx = null, spins = 0) => {
  out.p.lerpVectors(A.p, B.p, t);
  if (arc) { const k = Math.sin(Math.PI * t) * arc; out.p.y += k; }
  out.q.slerpQuaternions(A.q, B.q, t);
  if (spinAx && spins) out.q.premultiply(qa.setFromAxisAngle(spinAx, spins * Math.PI * 2 * t));
  out.s = lerp(A.s, B.s, t);
  return out;
};
P.forEach(p => { p.H = pose(); p.L = pose(); p.A = pose(); p.T = pose(); p.out = pose(); p.ax = new THREE.Vector3(...p.spin).normalize(); });

/* ---------- DOM anchors ---------- */
let slots = [], cubeSlot = null, cta = null, closer = null;
const grab = () => {
  slots = [...D.querySelectorAll('#pg-home .acts .slot')];
  cubeSlot = D.querySelector('.cube-slot');
  closer = D.getElementById('closer');
  cta = closer && closer.querySelector('.b-main');
  if (cta && !cta._bz) {
    cta._bz = 1;
    const on = () => { want = 1; };
    cta.addEventListener('pointerenter', on); cta.addEventListener('focus', on);
  }
};
let want = 0, snap = 0, snapT = 0;
const touch = matchMedia('(hover: none)').matches;

/* ---------- input ---------- */
let mx = 0, my = 0, tmx = 0, tmy = 0;
addEventListener('pointermove', e => { tmx = e.clientX / innerWidth - .5; tmy = e.clientY / innerHeight - .5; }, { passive: true });

let vw = 0, vh = 0;
const size = () => {
  vw = innerWidth; vh = innerHeight;
  R.setSize(vw, vh, false);
  cam.left = 0; cam.right = vw; cam.top = 0; cam.bottom = -vh; cam.updateProjectionMatrix();
};
size(); addEventListener('resize', size);

const heroProg = () => { const r = HX.getBoundingClientRect(), span = r.height - vh; return span > 0 ? clamp(-r.top / span) : 0; };

/* ---------- the frame ---------- */
const clock = new THREE.Clock();
let raf = 0, cleared = false;
const frame = () => {
  raf = requestAnimationFrame(frame);
  if (!HOME.classList.contains('on') || D.hidden) { if (!cleared) { R.clear(); cleared = true; } cv.style.visibility = 'hidden'; return; }
  cv.style.visibility = '';
  if (!slots.length || !cubeSlot) grab();
  const t = clock.getElapsedTime();
  mx += (tmx - mx) * .06; my += (tmy - my) * .06;

  /* --- hero --- */
  const p = heroProg();
  const sr = STAGE.getBoundingClientRect(), pr = PIN.getBoundingClientRect();
  const hcx = sr.left + sr.width / 2;
  const hcy = sr.top + sr.height / 2 - Math.min(0, pr.top);  /* after the pin lets go the pieces stay put */
  const s0 = sr.width * (.145 + .03 * clamp(+PIN.style.getPropertyValue('--e') || 0));
  const turn = ease(clamp((p - .12) / .26));                 /* turn to show BOAZ */
  const ex = ease(clamp((p - .36) / .42));                   /* come apart */
  const sway = Math.sin(t * .55) * .05 * (1 - ex * .5);
  const hq = cubeQ(.5 + my * .16, -.6 - turn * .55 + mx * .3 + sway, 0);
  const C = toW(hcx, hcy + Math.sin(t * .9) * s0 * .04, tv2);
  P.forEach((pc, i) => {
    const local = tv.copy(pc.o);
    local.x += pc.ex[0] * ex; local.y += pc.ex[1] * ex + Math.sin(t * 1.1 + i * 1.7) * .06 * ex; local.z += pc.ex[2] * ex;
    local.applyQuaternion(hq).multiplyScalar(s0);
    pc.H.p.copy(C).add(local);
    pc.H.q.copy(hq).multiply(qb.setFromAxisAngle(pc.ax, ex * .55 + Math.sin(t * .7 + i) * .08 * ex));
    pc.H.s = s0;
  });
  const g = ease(clamp(-pr.top / (vh * .75)));
  if (g > 0) {
    const narrow = vw < 760;
    P.forEach((pc, i) => {
      const side = pc.H.p.x < vw / 2 ? -1 : 1;
      const tx = vw / 2 + side * vw * (narrow ? .435 : .41);
      const ty = vh * (narrow ? [.2, .78, .62, .32][i] : [.3, .72, .66, .26][i]);
      const sg = Math.min(s0, narrow ? 20 : 46);
      pc.H.p.x = lerp(pc.H.p.x, tx, g); pc.H.p.y = lerp(pc.H.p.y, -ty, g);
      pc.H.s = lerp(s0, sg, g);
    });
  }

  /* --- workshop cards --- */
  const desk = vw > 1060;
  P.forEach((pc, i) => {
    const el = slots[pc.card];
    let k = 0;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width) {
        const cy = r.top + r.height / 2;
        toW(r.left + r.width / 2, cy + Math.sin(t * 1.4 + i) * r.width * .03, pc.L.p);
        pc.L.q.copy(cubeQ(.42, -.75 + t * .35 + i * 1.3, 0));
        pc.L.s = r.width / 2.45;
        const raw = clamp((vh * .97 - cy) / (vh * .42));
        k = desk ? clamp((raw - pc.card * .1) / .7) : raw;
      }
    }
    pc.k = k;
  });

  /* --- closer --- */
  let c = 0;
  if (cubeSlot) {
    const r = cubeSlot.getBoundingClientRect();
    if (r.height) {
      const cy = r.top + r.height / 2, sA = r.height / 3.1;
      c = clamp((vh * 1.02 - cy) / (vh * .5));
      const aq = cubeQ(.5 + my * .12, -.62 + mx * .25 + Math.sin(t * .5) * .06, 0);
      const AC = toW(r.left + r.width / 2, cy);
      if (c < .35) { want = 0; snapT = 0; }
      if (touch && c >= 1) { snapT += 1 / 60; if (snapT > .9) want = 1; }
      snap += ((want ? 1 : 0) - snap) * (want ? .09 : .06);
      const sn = eOut(clamp(snap));
      P.forEach((pc, i) => {
        const local = tv.copy(pc.o).applyQuaternion(aq).multiplyScalar(sA);
        pc.A.p.copy(AC).add(local);
        pc.A.q.copy(aq); pc.A.s = sA;
        if (pc.name === 'yellow') {
          /* waits beside the cube until the visitor reaches for the button */
          const hov = V().copy(pc.A.p); hov.x += sA * 2.55; hov.y += sA * (.55 + Math.sin(t * 1.6) * .12);
          const hq2 = Q().copy(aq).multiply(qb.setFromAxisAngle(pc.ax, .6 + Math.sin(t * 1.2) * .12));
          pc.A.p.lerpVectors(hov, pc.A.p, sn);
          pc.A.q.slerpQuaternions(hq2, aq, sn);
        }
      });
    }
  }

  /* --- compose --- */
  let any = false;
  P.forEach((pc, i) => {
    const k = ease(pc.k);
    const d = pc.H.p.distanceTo(pc.L.p);
    mix(pc.H, pc.L, k, pc.T, d * .12, pc.ax, 1);
    const kc = ease(clamp((c - i * .08) / .76));
    const o = kc > 0 ? mix(pc.T, pc.A, kc, pc.out, 0, pc.ax, 1) : pc.T;
    pc.mesh.position.copy(o.p); pc.mesh.quaternion.copy(o.q); pc.mesh.scale.setScalar(o.s);
    const rr = pc.ext * o.s, y = -o.p.y;
    if (y + rr > -40 && y - rr < vh + 40) any = true;
  });
  if (any) { R.render(scene, cam); cleared = false; }
  else if (!cleared) { R.clear(); cleared = true; }
};

grab();
H.classList.add('gl3d');
frame();
addEventListener('bz:route', grab);
}
main();
