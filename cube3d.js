/* BO AZ — the dovetail cube in real 3D.
   Hero: the cube turns to show BOAZ, then comes apart the way the real puzzle does
         (the yellow piece slides out, the white lifts, the bottom pair parts).
   Table photo: the pieces close back into a cube on the way down, the cube settles on the
         empty spot of the table and melts into the photograph of the real one.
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
const key = new THREE.DirectionalLight(0xfff2df, 2.35); key.position.set(-.75, .95, .55); scene.add(key);
const fill = new THREE.DirectionalLight(0xdfeeff, .28); fill.position.set(.9, -.1, .35); scene.add(fill);
const rim = new THREE.DirectionalLight(0xffffff, .55); rim.position.set(.3, .6, -1); scene.add(rim);
const front = new THREE.DirectionalLight(0xfff6ea, .85); front.position.set(-.25, .15, 1); scene.add(front);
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
/* the real cube in the table photo: centre (fractions of the image), unit size (of the image width), tilt, turn */
const CUBE = [.6654, .652, .0476, .55, -.55];
const mat = hex => new THREE.MeshStandardMaterial({ color: hex, roughness: .58, metalness: 0, transparent: true });

/* slide: how the piece leaves the cube (cube units); win: when, inside the hero's take-apart;
   order: when it goes back in (on the way down, and in the closer) */
const DEF = [
  { name: 'yellow', ...piece(YEL, 0, 2), m: mat(0xefbb5c), slide: [-2.45, .5, .45], first: 'x', win: [0, .42], spin: [.3, 1, .2], order: 3 },
  { name: 'white', ...piece(WHT, 0, 2), m: mat(0xdcd7cf), slide: [.3, 1.35, -.35], first: 'y', win: [.3, .66], spin: [-.2, -1, -.3], order: 2 },
  { name: 'terra', ...piece(BOT, 0, 1), m: mat(0xd0765f), slide: [-1.35, -.75, .55], first: 'x', win: [.56, .9], spin: [.2, -1, .3], order: 1 },
  { name: 'blue', ...piece(BOT, 1, 2), m: mat(0x93bfd3), slide: [1.4, -.7, -.3], first: 'x', win: [.6, .96], spin: [-.4, 1, .1], order: 0 },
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
  return { ...d, i, mesh, ext: d.g.boundingSphere.radius, ax: new THREE.Vector3(...d.spin).normalize(), sv: new THREE.Vector3(...d.slide), c: 0 };
});
const shadow = new THREE.Mesh(shGeo, new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
shadow.renderOrder = 1; scene.add(shadow);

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
  P[3].dm = dm;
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
P.forEach(p => { p.H = pose(); p.T = pose(); p.A = pose(); p.m1 = pose(); p.out = pose(); });

/* ---------- DOM anchors ---------- */
let cubeSlot = null, tblImg = null, TBL = null;
let want = 0, snap = 0, snapT = 0;
/* once the closer cube is whole it holds still, then turns into a plain picture in the slot */
let still = 0, clDone = false, clBusy = false, clImg = null, capNow = null;
const grab = () => {
  TBL = D.getElementById('tbl');
  cubeSlot = D.querySelector('#closer .cube-slot');
  tblImg = D.querySelector('#tbl .t0');
  const cta = D.querySelector('#closer .b-main');
  if (cta && !cta._bz) {
    cta._bz = 1;
    const on = () => { want = 1; };
    cta.addEventListener('pointerenter', on); cta.addEventListener('focus', on);
  }
};
const touch = matchMedia('(hover: none)').matches;
const stick = touch || innerWidth < 900;

let mx = 0, my = 0, tmx = 0, tmy = 0;
addEventListener('pointermove', e => { tmx = e.clientX / innerWidth - .5; tmy = e.clientY / innerHeight - .5; }, { passive: true });

let vw = 0, vh = 0, vhS = 0, lastW = 0;
const size = () => {
  vw = innerWidth; vh = innerHeight;
  /* phones resize the viewport while the address bar hides; keep a stable height for scroll maths */
  if (vw !== lastW || !vhS) { vhS = vh; lastW = vw; }
  R.setSize(vw, vh, false);
  cam.left = 0; cam.right = vw; cam.top = 0; cam.bottom = -vh; cam.updateProjectionMatrix();
};
size(); addEventListener('resize', size);

const heroProg = () => { const r = HX.getBoundingClientRect(), span = r.height - vh; return span > 0 ? clamp(-r.top / span) : 0; };
/* where a point of the table photo is on screen (object-fit: cover, object-position 58% 50%) */
const onPhoto = (img, fx, fy) => {
  const r = img.getBoundingClientRect(), nw = img.naturalWidth || 1817, nh = img.naturalHeight || 866;
  const sc = Math.max(r.width / nw, r.height / nh), dw = nw * sc, dh = nh * sc;
  const ox = (r.width - dw) * .58, oy = (r.height - dh) * .5;
  return { x: r.left + ox + fx * dw, y: r.top + oy + fy * dh, dw, r };
};

/* ---------- the frame ---------- */
const clock = new THREE.Clock();
let ps = -1, Ls = 0, melt = 0, landed = false, cleared = false, last = 0;
const hq = Q(), aq = Q(), tq = Q(), gq = Q(), up = new THREE.Vector3(0, 1, 0);
const gC = V(), tC = V();
const frame = () => {
  requestAnimationFrame(frame);
  if (!HOME.classList.contains('on') || D.hidden) { if (!cleared) { R.clear(); cleared = true; } cv.style.visibility = 'hidden'; return; }
  cv.style.visibility = '';
  if (!cubeSlot || !tblImg) grab();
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
  const s0 = sr.width * ((narrow ? .115 : .145) + .03 * e);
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

  /* --- the way down: close up, fall softly, settle on the table, melt into the photo --- */
  let L = 0, sT = s0;
  if (tblImg) {
    const top = tblImg.getBoundingClientRect().top;
    const raw = clamp((vhS - top) / (vhS * .79));
    /* on phones, once the cube has settled into the photo it stays there until the photo leaves the screen */
    if (landed && top > vhS) landed = false;
    if (landed) Ls = 1; else Ls += (raw - Ls) * sm;
    L = Ls;
    const land = onPhoto(tblImg, CUBE[0], CUBE[1]);
    sT = land.dw * CUBE[2];
    toW(land.x, land.y, tC);
    cubeQ(CUBE[3], CUBE[4], tq);
  }
  melt += ((L > .985 ? 1 : 0) - melt) * (L > .985 ? .05 : .12);
  if (stick && melt > .97) landed = true;
  if (TBL) TBL.style.setProperty('--m', melt.toFixed(3));
  const g = ease(clamp((L - .12) / .88));              /* travel */
  const r = clamp(L / .55);                            /* pieces close back in */
  if (L > .001) {
    /* group pose */
    gC.lerpVectors(C, tC, g);
    gC.x += Math.sin(Math.PI * g) * Math.min(vw * .07, 90) * -1;
    gC.y += Math.sin(Math.PI * clamp((g - .86) / .14)) * sT * .1;   /* a soft settle */
    gq.slerpQuaternions(hq, tq, g).premultiply(qa.setFromAxisAngle(up, Math.sin(Math.PI * g) * .55));
    const gs = lerp(s0, sT, g);
    P.forEach(pc => {
      const ep = ease(clamp((d - pc.win[0]) / (pc.win[1] - pc.win[0])));
      const back = ease(clamp((r - pc.order * .16) / .52));
      slideOff(pc, ep * (1 - back), tv).add(pc.o);
      tv.x += shift * (1 - g);
      tv.applyQuaternion(gq).multiplyScalar(gs);
      pc.T.p.copy(gC).add(tv);
      pc.T.q.copy(gq).multiply(qa.setFromAxisAngle(pc.ax, ep * ep * .5 * (1 - back)));
      pc.T.s = gs;
    });
    /* shadow grows and sharpens as the cube nears the table */
    const w = sT * 2.9 * (1 + (1 - g) * 1.6);
    shadow.position.set(tC.x + sT * 1.05, tC.y - sT * .75, -500);
    shadow.scale.set(w * 1.15, w * .62, 1);
    shadow.material.opacity = Math.pow(g, 3) * .9 * (1 - melt);
    shadow.visible = shadow.material.opacity > .01;
  } else shadow.visible = false;

  /* --- closer: the cube rebuilds, yellow waits for the visitor --- */
  if (cubeSlot) {
    const r = cubeSlot.getBoundingClientRect();
    if (r.height) {
      const cy = r.top + r.height / 2, sA = r.height / 3.1;
      const cc = clamp((vh * 1.02 - cy) / (vh * .5));
      const k = 1 - ease(still);
      cubeQ(.45 + my * .12 * k, -.36 + (mx * .25 + Math.sin(t * .5) * .05) * k, aq);
      const AC = toW(r.left + r.width / 2, cy);
      if (cc < .35) { want = 0; snapT = 0; }
      if (clDone && r.top > vh) { clDone = false; still = 0; if (clImg) clImg.style.opacity = 0; }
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
      const whole = snap > .985 && P.every(pc => pc.c > .985);
      still = whole ? Math.min(1, still + dt / .7) : clDone ? 1 : Math.max(0, still - dt * 3);
      if (whole && still >= 1 && !clDone && !clBusy) {
        const S = Math.min(r.height * 1.7, vw);
        capNow = {x: r.left + r.width / 2 - S / 2, y: cy - S / 2, S};
      }
    }
  }

  /* --- compose --- */
  let any = false;
  P.forEach(pc => {
    let o = L > .001 ? pc.T : pc.H;
    if (pc.c > .001) o = mix(o, pc.A, clamp(pc.c / .62), pc.out, 0, pc.ax, 1);
    pc.mesh.position.copy(o.p); pc.mesh.quaternion.copy(o.q); pc.mesh.scale.setScalar(o.s);
    const op = clDone && pc.c > .9 ? 0 : 1 - melt * (1 - clamp(pc.c * 6));
    pc.m.opacity = op; pc.mesh.visible = op > .01;
    if (pc.dm) pc.dm.opacity = op;
    const rr = pc.ext * o.s, y = -o.p.y;
    if (pc.mesh.visible && y + rr > -40 && y - rr < vh + 40) any = true;
  });
  if (any) { R.render(scene, cam); cleared = false; }
  else if (!cleared) { R.clear(); cleared = true; }
  if (capNow && any) shoot(capNow);
  capNow = null;
};

function shoot(c) {
  const pr = R.getPixelRatio(), src = R.domElement, out = D.createElement('canvas');
  const sx = Math.max(0, c.x * pr), sy = Math.max(0, c.y * pr), sw = Math.min(src.width - sx, c.S * pr), sh = Math.min(src.height - sy, c.S * pr);
  if (sw < 10 || sh < 10) return;
  out.width = Math.round(sw); out.height = Math.round(sh);
  out.getContext('2d').drawImage(src, sx, sy, sw, sh, 0, 0, out.width, out.height);
  if (!clImg) { clImg = new Image(); clImg.alt = ''; clImg.className = 'cube-shot'; cubeSlot.append(clImg); }
  clBusy = true;
  clImg.style.width = (sw / pr) + 'px'; clImg.style.height = (sh / pr) + 'px';
  clImg.style.left = (c.x + (sx / pr - c.x)) - cubeSlot.getBoundingClientRect().left + 'px';
  clImg.style.top = (c.y + (sy / pr - c.y)) - cubeSlot.getBoundingClientRect().top + 'px';
  clImg.src = out.toDataURL('image/png');
  (clImg.decode ? clImg.decode() : Promise.resolve()).then(() => { clImg.style.opacity = 1; clDone = true; }).catch(() => {}).finally(() => { clBusy = false; });
}

grab();
H.classList.add('gl3d');
frame();
}
main();
