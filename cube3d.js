/* BO AZ — the dovetail cube in real 3D.
   Hero: the cube turns to show BOAZ, then comes apart the way the real puzzle does
         (the yellow piece slides out, the white lifts, the bottom pair parts).
   Table photo: the pieces drop onto the family table.
   Workshop cards: each piece is picked up and lands on the card of its colour.
   Closer: the cube rebuilds itself, the yellow piece waits for the visitor. */
import * as THREE from './vendor/three.module.min.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const D = document, H = D.documentElement;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

function main() {
const HX = D.getElementById('hero'), PIN = D.getElementById('hxPin'), STAGE = PIN && PIN.querySelector('.hx-stage');
const HOME = D.getElementById('pg-home');
if (!HX || !STAGE || !HOME || RM || H.classList.contains('a11y-still')) return;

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
   profile coords: a = depth from the back (front face at a=2), y = height; extruded along x. */
const BT = .035;
const piece = (pts, x0, x1) => {
  const s = new THREE.Shape(pts.map(([a, y]) => new THREE.Vector2(a, y)));
  const len = x1 - x0;
  const g = new THREE.ExtrudeGeometry(s, { depth: len - 2 * BT, steps: 1, curveSegments: 1, bevelEnabled: true, bevelThickness: BT, bevelSize: BT, bevelOffset: -BT, bevelSegments: 3 });
  g.translate(0, 0, BT);
  g.rotateY(-Math.PI / 2);
  g.translate(x0 + len, 0, 0);
  g.translate(-1, -1, -1);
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

/* slide: how the piece leaves the cube (cube units); win: when, inside the hero's take-apart;
   spot: where it rests on the table photo (fractions of the image, then its yaw);
   card: which workshop card; order: when it returns in the closer */
const DEF = [
  { name: 'yellow', ...piece(YEL, 0, 2), m: mat(0xefbb5c), slide: [-2.45, .5, .45], first: 'x', win: [0, .42], spin: [.3, 1, .2], spot: [.385, .15, .55], card: 0, order: 3 },
  { name: 'white', ...piece(WHT, 0, 2), m: mat(0xdcd7cf), slide: [.3, 1.7, -.35], first: 'y', win: [.3, .66], spin: [-.2, -1, -.3], spot: [.515, .25, -.75], card: 3, order: 2 },
  { name: 'terra', ...piece(BOT, 0, 1), m: mat(0xd0765f), slide: [-1.35, -.75, .55], first: 'x', win: [.56, .9], spin: [.2, -1, .3], spot: [.255, .23, 1.9], card: 2, order: 1 },
  { name: 'blue', ...piece(BOT, 1, 2), m: mat(0x93bfd3), slide: [1.4, -.7, -.3], first: 'x', win: [.6, .96], spin: [-.4, 1, .1], spot: [.645, .16, -.3], card: 1, order: 0 },
];

/* soft contact shadow, drawn under the pieces */
const shTex = (() => {
  const N = 64, d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot(x - N / 2 + .5, y - N / 2 + .5) / (N / 2), a = Math.max(0, 1 - r);
    const i = (y * N + x) * 4; d[i] = 22; d[i + 1] = 12; d[i + 2] = 4; d[i + 3] = Math.round(255 * a * a * (3 - 2 * a));
  }
  const t = new THREE.DataTexture(d, N, N); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
})();
const shGeo = new THREE.PlaneGeometry(1, 1);

const P = DEF.map((d, i) => {
  const mesh = new THREE.Mesh(d.g, d.m); mesh.renderOrder = 2; scene.add(mesh);
  const sh = new THREE.Mesh(shGeo, new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
  sh.renderOrder = 1; scene.add(sh);
  return { ...d, i, mesh, sh, ext: d.g.boundingSphere.radius, ax: new THREE.Vector3(...d.spin).normalize(), sv: new THREE.Vector3(...d.slide), t: 0, k: 0, c: 0, got: false };
});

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
  const dg = new THREE.PlaneGeometry(1.62, .61); dg.rotateY(Math.PI / 2);
  const blue = P[3], dec = new THREE.Mesh(dg, dm);
  dec.position.set(1.004 - blue.o.x, -.42 - blue.o.y, -.02 - blue.o.z);
  dec.renderOrder = 3;
  blue.mesh.add(dec);
}

/* ---------- helpers ---------- */
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const eOut = t => 1 - Math.pow(1 - t, 3);
const lerp = (a, b, t) => a + (b - a) * t;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const eul = new THREE.Euler(), qa = Q(), tv = V();
const cubeQ = (tilt, turn, out = Q()) => out.setFromEuler(eul.set(tilt, turn, 0, 'XYZ'));
const toW = (sx, sy, v = V()) => v.set(sx, -sy, 0);
const pose = () => ({ p: V(), q: Q(), s: 1 });
/* travel between two poses: an arc, one full turn, and a little pop on landing */
const mix = (A, B, t, out, arc = 0, ax = null, turns = 0) => {
  const e = ease(t);
  out.p.lerpVectors(A.p, B.p, e);
  if (arc) out.p.y += Math.sin(Math.PI * e) * arc;
  out.q.slerpQuaternions(A.q, B.q, e);
  if (ax && turns) out.q.premultiply(qa.setFromAxisAngle(ax, turns * Math.PI * 2 * e));
  out.s = lerp(A.s, B.s, e) * (1 + .14 * Math.sin(Math.PI * clamp((t - .82) / .18)));
  return out;
};
/* piece offset while leaving the cube: straight along its slide axis first, then free */
const slideOff = (pc, e, out) => {
  const a = eOut(clamp(e * 1.35)), b = e * e;
  const v = pc.sv;
  if (pc.first === 'x') out.set(v.x * a, v.y * b, v.z * b);
  else out.set(v.x * b, v.y * a, v.z * b);
  return out;
};
P.forEach(p => { p.H = pose(); p.T = pose(); p.L = pose(); p.A = pose(); p.m1 = pose(); p.m2 = pose(); p.out = pose(); });

/* ---------- DOM anchors ---------- */
let slots = [], cubeSlot = null, tblImg = null;
let want = 0, snap = 0, snapT = 0;
const grab = () => {
  slots = [...D.querySelectorAll('#pg-home .acts .slot')];
  cubeSlot = D.querySelector('#closer .cube-slot');
  tblImg = D.querySelector('#tbl img');
  const cta = D.querySelector('#closer .b-main');
  if (cta && !cta._bz) {
    cta._bz = 1;
    const on = () => { want = 1; };
    cta.addEventListener('pointerenter', on); cta.addEventListener('focus', on);
  }
};
const touch = matchMedia('(hover: none)').matches;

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
/* where a point of the table photo is on screen (object-fit: cover, object-position 58% 50%) */
const onPhoto = (img, fx, fy) => {
  const r = img.getBoundingClientRect(), nw = img.naturalWidth || 1914, nh = img.naturalHeight || 822;
  const sc = Math.max(r.width / nw, r.height / nh), dw = nw * sc, dh = nh * sc;
  const ox = (r.width - dw) * .58, oy = (r.height - dh) * .5;
  return { x: r.left + ox + fx * dw, y: r.top + oy + fy * dh, dw, r };
};

/* ---------- the frame ---------- */
const clock = new THREE.Clock();
let ps = -1, cleared = false, last = 0;
const hq = Q(), aq = Q();
const frame = () => {
  requestAnimationFrame(frame);
  if (!HOME.classList.contains('on') || D.hidden) { if (!cleared) { R.clear(); cleared = true; } cv.style.visibility = 'hidden'; return; }
  cv.style.visibility = '';
  if (!slots.length || !cubeSlot || !tblImg) grab();
  const t = clock.getElapsedTime(), dt = Math.min(.05, t - last || .016); last = t;
  const sm = 1 - Math.pow(1 - .14, dt * 60);       /* scroll inertia */
  mx += (tmx - mx) * .06; my += (tmy - my) * .06;
  const narrow = vw < 760;

  /* --- hero: turn, show BOAZ, take apart --- */
  const praw = heroProg();
  ps = ps < 0 ? praw : ps + (praw - ps) * sm;
  const p = ps;
  const sr = STAGE.getBoundingClientRect(), pr = PIN.getBoundingClientRect();
  const hcx = sr.left + sr.width / 2;
  const hcy = sr.top + sr.height / 2 - Math.min(0, pr.top);
  const e = clamp(+PIN.style.getPropertyValue('--e') || 0);
  const s0 = sr.width * ((narrow ? .13 : .145) + .03 * e);
  const tA = ease(clamp((p - .08) / .2));             /* turn to BOAZ */
  const tB = ease(clamp((p - .3) / .16));             /* turn back so the slides read */
  const d = clamp((p - .36) / .52);                   /* take-apart */
  const sway = Math.sin(t * .55) * .05 * (1 - d * .6);
  cubeQ(.5 - tB * .08 + my * .16, -.6 - tA * .6 + tB * .88 + mx * .3 + sway, hq);
  const C = toW(hcx, hcy + Math.sin(t * .9) * s0 * .04);
  const shift = .5 * ease(d);
  P.forEach(pc => {
    const ep = ease(clamp((d - pc.win[0]) / (pc.win[1] - pc.win[0])));
    slideOff(pc, ep, tv).add(pc.o);
    tv.x += shift; tv.y += Math.sin(t * 1.1 + pc.i * 1.7) * .06 * ep;
    tv.applyQuaternion(hq).multiplyScalar(s0);
    pc.H.p.copy(C).add(tv);
    pc.H.q.copy(hq).multiply(qa.setFromAxisAngle(pc.ax, ep * ep * .5 + Math.sin(t * .7 + pc.i) * .07 * ep));
    pc.H.s = s0;
  });

  /* --- table photo --- */
  if (tblImg) {
    const ph0 = onPhoto(tblImg, 0, 0);
    const tbl = clamp((vh - ph0.r.top) / (vh * .72));
    const sT = ph0.dw * (narrow ? .034 : .038);
    P.forEach(pc => {
      const ph = onPhoto(tblImg, pc.spot[0], pc.spot[1]);
      toW(ph.x, ph.y, pc.T.p);
      cubeQ(.6, pc.spot[2], pc.T.q);
      pc.T.s = sT;
      const tgt = clamp((tbl - pc.i * .07) / .79);
      pc.t += (tgt - pc.t) * sm;
    });
  }

  /* --- workshop cards --- */
  const desk = vw > 1060;
  P.forEach(pc => {
    const el = slots[pc.card];
    let tgt = 0;
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.width) {
        const cy = r.top + r.height / 2;
        toW(r.left + r.width / 2, cy + Math.sin(t * 1.4 + pc.i) * r.width * .03, pc.L.p);
        cubeQ(.42, -.75 + t * .35 + pc.i * 1.3, pc.L.q);
        pc.L.s = r.width / 2.45;
        const raw = clamp((vh * .97 - cy) / (vh * .42));
        tgt = desk ? clamp((raw - pc.card * .1) / .7) : raw;
      }
      const got = pc.k > .97;
      if (got !== pc.got) { pc.got = got; el.classList.toggle('got', got); }
    }
    pc.k += (tgt - pc.k) * sm;
  });

  /* --- closer: the cube rebuilds, yellow waits for the visitor --- */
  if (cubeSlot) {
    const r = cubeSlot.getBoundingClientRect();
    if (r.height) {
      const cy = r.top + r.height / 2, sA = r.height / 3.1;
      const cc = clamp((vh * 1.02 - cy) / (vh * .5));
      cubeQ(.45 + my * .12, -.36 + mx * .25 + Math.sin(t * .5) * .05, aq);
      const AC = toW(r.left + r.width / 2, cy);
      if (cc < .35) { want = 0; snapT = 0; }
      if (touch && cc >= 1) { snapT += dt; if (snapT > 1.1) want = 1; }
      snap += ((want ? 1 : 0) - snap) * (want ? .07 : .06);
      const pulse = 1 + .07 * Math.sin(Math.PI * clamp((snap - .82) / .18));
      P.forEach(pc => {
        const tgt = clamp((cc - pc.order * .07) / .79);
        pc.c += (tgt - pc.c) * sm;
        let si = ease(clamp((pc.c - .62) / .38));         /* the final slide home */
        if (pc.name === 'yellow') si = Math.min(si, ease(clamp(snap)));
        slideOff(pc, (1 - si) * .85, tv).add(pc.o);
        if (pc.name === 'yellow') tv.y += Math.sin(t * 1.6) * .1 * (1 - si);
        tv.applyQuaternion(aq).multiplyScalar(sA * pulse);
        pc.A.p.copy(AC).add(tv);
        pc.A.q.copy(aq);
        if (pc.name === 'yellow' && si < 1) pc.A.q.multiply(qa.setFromAxisAngle(pc.ax, (1 - si) * (.25 + Math.sin(t * 1.2) * .08)));
        pc.A.s = sA * pulse;
      });
    }
  }

  /* --- compose --- */
  let any = false;
  P.forEach(pc => {
    let o = pc.H;
    if (pc.t > .001) o = mix(o, pc.T, pc.t, pc.m1, Math.max(40, pc.H.p.distanceTo(pc.T.p) * .1), pc.ax, 1);
    if (pc.k > .001) o = mix(o, pc.L, pc.k, pc.m2, o.p.distanceTo(pc.L.p) * .12, pc.ax, 1);
    if (pc.c > .001) o = mix(o, pc.A, clamp(pc.c / .62), pc.out, 0, pc.ax, 1);
    pc.mesh.position.copy(o.p); pc.mesh.quaternion.copy(o.q); pc.mesh.scale.setScalar(o.s);
    /* shadow: on the table photo, and faintly in the card sockets */
    const onT = pc.t * (1 - pc.k), onC = pc.k * (1 - pc.c);
    const sh = onT * onT * .8 + onC * .35;
    pc.sh.material.opacity = sh;
    pc.sh.visible = sh > .01;
    if (pc.sh.visible) {
      const w = pc.ext * o.s;
      pc.sh.position.set(o.p.x + w * .42, o.p.y - w * .5, -500);
      pc.sh.scale.set(w * 2.5, w * 1.5, 1);
    }
    const rr = pc.ext * o.s, y = -o.p.y;
    if (y + rr > -40 && y - rr < vh + 40) any = true;
  });
  if (any) { R.render(scene, cam); cleared = false; }
  else if (!cleared) { R.clear(); cleared = true; }
};

grab();
H.classList.add('gl3d');
frame();
}
main();
