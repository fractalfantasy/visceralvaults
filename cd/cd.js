// visceralvaults.com/cd: the catalogue as CDs.
//
// A white studio (three's RoomEnvironment: a room with softbox lamps) lights everything. The jewel case is clear
// polystyrene (a transmissive physical material, so the disc and the page bend through its edges). The disc is a
// shader of its own: the cover printed on its label in inks thin enough to let the silver through, and the tracks
// underneath, a grating 1.6 microns a turn, which split each lamp into a rainbow spoke through the middle. The
// frame is drawn to a high-range buffer first, so the brightest glints can throw small star flares before it's
// brought down to the screen.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const $ = (id) => document.getElementById(id);
const PAGE = 0xf6 / 255; // the page's grey (#f6f6f4, near enough)

// ---------------------------------------------------------------- the releases
const releases = await fetch('../data/releases.json').then(r => r.json());
const todayISO = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
// JASHIM's two singles get CDs of their own here (covers and words from the press page), where the album goes; the
// album itself only comes up once it's out (November 6th)
const SINGLES = [
  { id: 'yo-se', of: 'jashim', song: 0, title: 'Yo Sé', artist: 'JASHIM', date: '2026-10-02', cover: 'jashim/img/single-yo-se.jpg',
    spotify: 'https://open.spotify.com/album/0uxljKvtHXzGjNgAJQk9Si', appleMusic: 'https://music.apple.com/album/6813068302',
    youtube: 'https://music.youtube.com/playlist?list=OLAK5uy_mbCP9RQ4ABvPM0XKX4BaGsalMnm5rdzvk' },
  { id: 'gistro', of: 'jashim', song: 3, title: 'Gistro (feat. Moonstar)', artist: 'JASHIM', date: '2026-10-16', cover: 'jashim/img/single-2.jpg',
    spotify: 'https://open.spotify.com/album/54ArdDL7uFfDbn0oxaI8rz', appleMusic: 'https://music.apple.com/album/6814929039',
    youtube: 'https://music.youtube.com/playlist?list=OLAK5uy_lbt4Vp0hb_SF-niFOeBKjQz9MUt0-d1T8' },
];
for (const single of SINGLES.slice().reverse()) {
  const album = releases.find(r => r.id === single.of);
  if (!album) continue;
  Object.assign(single, { audio: [album.audio[single.song]], tracks: [album.tracks[single.song]], lengths: [album.lengths?.[single.song]], credit: album.credit });
  releases.splice(releases.indexOf(album) + 1, 0, single);
}
const albumDates = Object.fromEntries(releases.map(r => [r.id, r.date]));
for (const id of new Set(SINGLES.map(s => s.of))) {
  const album = releases.find(r => r.id === id);
  if (album && album.date > todayISO) releases.splice(releases.indexOf(album), 1);
}

// ---------------------------------------------------------------- renderer, camera, studio
const canvas = document.createElement('canvas');
document.body.prepend(canvas);
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  $('fail').style.display = 'grid';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NoToneMapping; // the final pass does its own (see composite)
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.VSMShadowMap;

const scene = new THREE.Scene();
// the page colour, chosen so that after the final pass's shoulder it lands exactly on the CSS grey
const shoulderInverse = (y) => (y <= 0.86 ? y : 0.86 - 0.14 * Math.log(1 - (y - 0.86) / 0.14));
const pageLinear = shoulderInverse(Math.pow((PAGE + 0.055) / 1.055, 2.4));
scene.background = new THREE.Color().setRGB(pageLinear, pageLinear, pageLinear * 0.995, THREE.LinearSRGBColorSpace);

const camera = new THREE.PerspectiveCamera(26, 1, 20, 4000);
const cameraHome = new THREE.Vector3(0, 520, 360);
const cameraTarget = new THREE.Vector3(0, 0, 8);
camera.position.copy(cameraHome);
camera.lookAt(cameraTarget);
camera.updateMatrixWorld();
const cameraRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
const cameraUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
const panned = { x: 0, y: 0 };

const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
// one more softbox, a long strip high behind the case, near where the lid mirrors the room for the camera: as the
// case drifts and turns, its highlight sweeps across the lid
const STRIP = [2.2, 11.6, -8.6];
{
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(6), side: THREE.DoubleSide }));
  strip.position.set(...STRIP);
  strip.lookAt(0, 1.5, 0);
  room.add(strip);
}
scene.environment = pmrem.fromScene(room, 0.03).texture;
scene.environmentIntensity = 0.86;

// the same room as a plain cube map with mips, for the disc's own shader to look things up in
// (big, so a glint mirrored in the plastic stays sharp: 1024 a side, 512 on a phone; ROOM_BIAS keeps every
// soft lookup, given in mips of a 256 cube, as soft as it was)
const ROOM_SIZE = matchMedia('(pointer: coarse)').matches ? 512 : 1024;
const ROOM_BIAS = Math.log2(ROOM_SIZE / 256).toFixed(1);
const roomCube = new THREE.WebGLCubeRenderTarget(ROOM_SIZE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
const cubeCamera = new THREE.CubeCamera(0.1, 100, roomCube);
cubeCamera.position.set(0, 1.5, 0);
cubeCamera.update(renderer, room);
// What the plastic and the discs mirror: a real place (env/sky.jpg, one of WaterBall's 360s: sky, clouds, a sea
// and rocks, a low sun) round the studio's lamps, so a reflection is of something. The lamps still light it all.
new THREE.TextureLoader().load('env/sky.jpg', (sky) => {
  sky.colorSpace = THREE.SRGBColorSpace;
  const place = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 64, 32),
    new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, color: new THREE.Color().setScalar(1.15) }));
  dome.rotation.y = -0.9;   // the sun low behind the studio's main lamps, to the left
  place.add(dome);
  room.traverse((o) => { if (o.isMesh && o.material.color && o.material.color.r > 1.5) place.add(o.clone()); });
  cubeCamera.update(renderer, place);
});

// the lamps of that room, as directions from the middle (for the disc's rainbows) and how bright each is
const LAMPS = [
  [-16.116, 14.37, 8.208, 50], [-16.109, 18.021, -8.207, 50], [14.904, 12.198, -1.832, 17],
  [-0.462, 8.89, 14.52, 43], [3.235, 11.486, -12.541, 20], [...STRIP, 6],
].map(([x, y, z, p]) => ({ dir: new THREE.Vector3(x, y - 1.5, z).normalize(), power: p / 50 }));

// a key light for the shadow on the table (the room does the rest of the lighting)
const sun = new THREE.DirectionalLight(0xffffff, 0.5);
sun.position.set(-210, 430, -170);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -260, right: 260, top: 260, bottom: -260, near: 50, far: 1200 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.radius = 22;
sun.shadow.blurSamples = 20;
sun.shadow.bias = -0.0005;
scene.add(sun);

// the floor the shadow falls on: well below the case, so turning the case never cuts into it
const table = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.ShadowMaterial({ opacity: 0.12 }));
table.rotation.x = -Math.PI / 2;
table.position.y = -110;
table.receiveShadow = true;
scene.add(table);

// ---------------------------------------------------------------- the jewel case (millimetres)
const W = 142, H = 138, R = 5;       // outside of the case
const DISC = 60, HOLE = 7.5;         // a CD: 120 mm across, a 15 mm hole

function roundRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function circle(r, segments = 96) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  return s;
}
// a flat shape pulled up from z0 by depth, its edges softly rounded (that's where the glints live)
function slab(shape, depth, z0, bevel = 0.35) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 24 });
  g.translate(0, 0, z0 + bevel);
  return g;
}
function ring(inner, outer, depth, z0, bevel = 0.25) {
  const s = circle(outer);
  s.holes.push(circle(inner));
  return slab(s, depth, z0, bevel);
}

// Clear polystyrene, two ways. A sheet (the lid's face, the tray's floor) is nearly invisible face on and turns
// into a mirror of the room toward its edges. A rod (the walls, rails, lips, hinge, the rosette) is thick enough
// that light goes in, bounces off its far side and comes back out somewhere else in the room: that's what draws
// the dark and bright bands along a jewel case's edges, so a rod shows the room both reflected and bent through.
const plasticUniforms = {
  uRoom: { value: roomCube.texture },
  uGain: { value: 0.55 },    // the room's brightness, against the page
  uIor: { value: 1.59 },
};
function plasticMaterial(rod, boost = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { ...plasticUniforms, uRod: { value: rod ? 1 : 0 }, uBoost: { value: boost } },
    transparent: true,
    depthWrite: rod,
    side: THREE.DoubleSide,
    // premultiplied: what a sheet reflects adds to what's behind it, so a highlight brightens without greying
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      varying vec3 vN;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform samplerCube uRoom;
      uniform float uGain;
      uniform float uIor;
      uniform float uRod;
      uniform float uBoost;
      varying vec3 vWorld;
      varying vec3 vN;
      vec3 room(vec3 d, float lod) { return textureLod(uRoom, d, max(lod + ${ROOM_BIAS}, 0.0)).rgb * uGain; }
      float schlick(float c, float f0) { return f0 + (1.0 - f0) * pow(1.0 - c, 5.0); }

      // the room seen through a rod at one wavelength: in, off its far side, out (where it bends again)
      vec3 throughRod(vec3 V, vec3 N, vec3 R, float ior, float lod) {
        vec3 inside = refract(-V, N, 1.0 / ior);
        vec3 bounced = reflect(inside, normalize(N * 0.6 + R * 0.4));
        vec3 out1 = refract(bounced, -N, ior);
        if (dot(out1, out1) < 0.01) out1 = reflect(bounced, -N); // trapped: it bounces again
        return room(out1, lod);
      }

      void main() {
        vec3 N = normalize(vN);
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        float c = clamp(dot(N, V), 0.0, 1.0);
        float f0 = pow((uIor - 1.0) / (uIor + 1.0), 2.0);
        float F = schlick(c, f0);
        vec3 R = reflect(-V, N);
        // a direction across the surface, for splitting the colours apart a little (chromatic aberration)
        vec3 across = normalize(cross(N, V) + vec3(1e-4, 0.0, 0.0));
        vec3 mirrored = room(R, 0.1);
        // the studio's lamps reflected: each colour from a slightly different angle, so a highlight's edges
        // fringe red on one side and blue on the other. Read from the big cube's sharp end (twice the detail of
        // a 256 one; a lamp's edge from a small cube shows its texels as steps in the fringes)
        vec3 lamps = vec3(room(normalize(R + across * 0.006), -1.0).r, room(R, -1.0).g, room(normalize(R - across * 0.006), -1.0).b);
        vec3 glint = min(max(lamps - 1.1, 0.0) * 0.6, vec3(1.4));   // bright, but under the flares
        if (uRod < 0.5) {
          // both faces of a thin sheet reflect: face on, only the bright lamps show; at a slant it's a mirror
          float both = 2.0 * F / (1.0 + F);
          // (face on, the ~10% two faces reflect: enough to see the sky over the cover; more toward the edges)
          float edge = max(both - 2.0 * f0 / (1.0 + f0), 0.0);
          float a = clamp(edge + both * 0.55 + 0.02, 0.0, 1.0);
          gl_FragColor = vec4(mirrored * a * 1.5 + glint * both * 0.9 * uBoost, a);
          return;
        }
        // polystyrene bends red a little less than blue: the rods split the room into colour at their edges
        vec3 through = vec3(
          throughRod(V, N, R, uIor - 0.022, 0.25).r,
          throughRod(V, N, R, uIor, 0.25).g,
          throughRod(V, N, R, uIor + 0.022, 0.25).b
        ) * vec3(0.93, 0.96, 1.0);
        float a = 0.7 + 0.3 * F;
        gl_FragColor = vec4(mix(through, mirrored, F) * a + glint * F * 0.8, a);
      }`,
  });
}
const plastic = plasticMaterial(true);
const sheet = plasticMaterial(false);
const lidSheet = plasticMaterial(false, 1.0); // the front of the case: the highlight people look for

const caseRoot = new THREE.Group();   // dragged and turned
const content = new THREE.Group();    // slides over as the lid opens, so the open pair stays centred
const flat = new THREE.Group();       // the case is built in x, y with its face along +z: this lays it on the table
flat.rotation.x = -Math.PI / 2;
caseRoot.add(content);
content.add(flat);
scene.add(caseRoot);

const parts = []; // what a tap can hit
function part(geometry, material, shadow = false) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = shadow;
  parts.push(m);
  return m;
}

// the tray: floor, walls, the rails inside the walls, the rosette that holds the disc
const tray = new THREE.Group();
flat.add(tray);
tray.add(part(slab(roundRect(W, H, R), 1.1, -5), sheet));
{
  const wall = roundRect(W, H, R);
  wall.holes.push(roundRect(W - 3, H - 3, R - 1.5));
  tray.add(part(slab(wall, 6, -5, 0.4), plastic, true));
  for (const y of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(W - 22, 1.2, 3.2), plastic);
    rail.position.set(4, y * (H / 2 - 7.5), -2.3);
    rail.castShadow = true;
    tray.add(rail);
  }
  tray.add(part(ring(16.2, 18.6, 3.0, -3.9), plastic, true));
  tray.add(part(ring(HOLE, 9.6, 3.6, -3.9), plastic));
  const tooth = new THREE.BoxGeometry(2.6, 2.2, 3.4);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const t = new THREE.Mesh(tooth, plastic);
    t.position.set(Math.cos(a) * 11.6, Math.sin(a) * 11.6, -1.9);
    t.rotation.z = a;
    tray.add(t);
  }
  // the spine's hinge pins, at the tray's left corners
  const pin = new THREE.CylinderGeometry(1.8, 1.8, 9, 24);
  for (const y of [-1, 1]) {
    const p = new THREE.Mesh(pin, plastic);
    p.position.set(-W / 2 + 0.6, y * (H / 2 - 5.5), 1.5);
    tray.add(p);
  }
}

// the disc: label and data faces (one shader), a polished edge, a clear hub
// /holo: these discs' shapes are liquid; the others keep their own
const LIQUID = { ww4: 4, 'yea-hoe': 4, jashim: 5, 'worst-vocal-dub': 5, 'yea-hoe-mixes': 6, one: 6, 'yo-se': 7 };   // 4 pools, 5 beads, 6 marbled, 7 rings
const HOLO = !!window.VV_HOLO || new URLSearchParams(location.search).has('holo');
const discUniforms = {
  uArt: { value: null },
  uRelief: { value: null },
  uStickers: { value: 0 },                          // 1: the label is a sheet of stickers (an image with gaps)
  uTint: { value: new THREE.Color(1, 1, 1) },       // the disc's metal: silver, or gold
  uRoom: { value: roomCube.texture },
  uFace: { value: 1 },
  uLampDir: { value: LAMPS.map(l => l.dir) },
  uLampPower: { value: LAMPS.map(l => l.power) },
  uLight: { value: 0.32 },   // how much of the room's light falls on the print
  uMirror: { value: 0.9 },  // how bright the room looks in the silver
  uRainbow: { value: 2.0 },  // the tracks' colours
  uHolo: { value: HOLO ? 1 : 0 },   // /holo: the label is a parallax hologram of 3D shapes
  uShape: { value: 0 },             // which shapes (one set per release)
  uSeed: { value: 0 },
  uDepth: { value: 7.5 },
  uDepthMap: { value: null },       // discs/<id>-depth.webp: each sticker's depth          // how deep the hologram's scene is, in mm
};
const discShader = {
  vertexShader: /* glsl */`
    varying vec3 vWorld;
    varying vec3 vN;
    varying vec3 vRad;
    varying vec3 vTan;
    varying vec2 vLocal;
    varying vec3 vTx;
    varying vec3 vTy;
    void main() {
      vLocal = position.xy;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      mat3 m = mat3(modelMatrix);
      vN = normalize(m * normal);
      vTx = m * vec3(1.0, 0.0, 0.0);
      vTy = m * vec3(0.0, 1.0, 0.0);
      vec2 rd = normalize(position.xy + vec2(1e-6, 0.0));
      vRad = normalize(m * vec3(rd, 0.0));
      vTan = normalize(m * vec3(-rd.y, rd.x, 0.0));
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */`
    uniform sampler2D uArt;
    uniform sampler2D uRelief;
    uniform float uStickers;
    uniform vec3 uTint;
    uniform samplerCube uRoom;
    uniform float uFace;
    uniform vec3 uLampDir[6];
    uniform float uLampPower[6];
    uniform float uLight;
    uniform float uMirror;
    uniform float uRainbow;
    uniform float uHolo;
    uniform float uShape;
    uniform float uSeed;
    uniform float uDepth;
    uniform sampler2D uDepthMap;
    varying vec3 vWorld;
    varying vec3 vN;
    varying vec3 vRad;
    varying vec3 vTan;
    varying vec2 vLocal;
    varying vec3 vTx;
    varying vec3 vTy;

    vec3 room(vec3 d, float lod) { return textureLod(uRoom, d, max(lod + ${ROOM_BIAS}, 0.0)).rgb; }

    // a wavelength (nm) as a colour, from three overlapping bells (red with a violet tail, green, blue)
    vec3 hue(float nm) {
      float r = exp(-pow((nm - 605.0) / 48.0, 2.0)) + 0.32 * exp(-pow((nm - 430.0) / 22.0, 2.0));
      float g = exp(-pow((nm - 540.0) / 44.0, 2.0));
      float b = exp(-pow((nm - 455.0) / 32.0, 2.0));
      return vec3(r, g, b) * smoothstep(375.0, 395.0, nm) * (1.0 - smoothstep(700.0, 740.0, nm));
    }

    // The tracks are rings 1.6 microns apart. Light from a lamp leaves them toward the eye only where its
    // path keeps its sideways (along-the-track) direction, and its colour is set by the radial part:
    // (lamp + eye) . radial = order x wavelength / 1.6 microns. So each lamp paints a spectrum spoke
    // through the middle of the disc, its first, second and third orders one after another.
    vec3 rainbows(vec3 V, vec3 radial, vec3 along) {
      vec3 c = vec3(0.0);
      for (int i = 0; i < 6; i++) {
        vec3 s = uLampDir[i] + V;
        float a = dot(s, along);
        float spoke = exp(-a * a / 0.028); // the lamps are softboxes, not points: a broad spoke
        float x = abs(dot(s, radial)) * 1600.0;
        c += (hue(x) + 0.6 * hue(x / 2.0) + 0.35 * hue(x / 3.0)) * spoke * uLampPower[i];
      }
      return c;
    }

    // --- /holo: a hologram of 3D shapes, after Hans Chiu's burned DVDs (image + depth -> a view per angle) ---
    float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float stairs(float x, float n) { float v = x * n; return (floor(v) + smoothstep(0.0, 0.22, fract(v))) / n; }
    // the scene's height (0 deep .. 1 near) at a point of the disc, in mm
    float shapes(vec2 p) {
      if (uShape > 3.5) {            // liquids, all still: one texture per kind
        vec2 q = p / 16.0 + uSeed * 3.7;
        if (uShape < 4.5) {          // pools of mercury, folding into each other
          q = p / 10.0 + uSeed * 3.7;
          for (int i = 0; i < 3; i++) q += 0.6 * sin(q.yx * 1.6 + float(i) * 1.9 + uSeed);
          float w = 0.5 + 0.25 * sin(q.x * 1.25 + sin(q.y * 1.1)) + 0.25 * sin(q.y * 1.4 + 1.7 + sin(q.x * 0.9));
          float pool = smoothstep(0.3, 0.62, w);               // a rounded meniscus at each pool's edge
          return pool * (0.55 + 0.45 * w);
        }
        if (uShape < 5.5) {          // beads of water, big and small, running together where they touch
          float f = 0.0, top = 0.0;
          for (int s = 0; s < 2; s++) {
            float cell = s == 0 ? 15.0 : 6.5;
            vec2 g = p / cell + uSeed * 1.3 + float(s) * 17.0, id = floor(g), fr = fract(g);
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
              vec2 c = vec2(float(x), float(y)), k = id + c;
              vec2 o = c + 0.5 + 0.7 * (vec2(hash2(k), hash2(k + 7.7)) - 0.5);
              float rr = (0.16 + 0.3 * hash2(k + 3.1)) * step(0.4, hash2(k + 5.3));
              float d = length(fr - o) / max(rr, 0.001);
              float e = exp(-2.2 * d * d);
              f += e; top = max(top, e * (s == 0 ? 1.0 : 0.55) * (0.5 + rr * 1.2));
            }
          }
          return smoothstep(0.22, 0.5, f) * (0.3 + 0.7 * min(top * 1.3, 1.0));
        }
        if (uShape < 6.5) {          // marbled: thin trails of syrup, combed into swirls
          for (int i = 0; i < 4; i++) q += 0.85 * sin(q.yx * (1.2 + 0.35 * float(i)) + float(i) * 2.3 + uSeed);
          float w = sin(q.x * 2.6 + q.y * 1.4);
          float vein = 1.0 - abs(w);
          return 0.12 + 0.88 * vein * vein * (3.0 - 2.0 * vein);
        }
        {                            // rings from drops landing, crossing each other
          float h = 0.0;
          for (int i = 0; i < 3; i++) {
            float fi = float(i) + uSeed * 5.0;
            vec2 c = (vec2(hash2(vec2(fi, 1.0)), hash2(vec2(fi, 2.0))) - 0.5) * 95.0;
            float d = length(p - c);
            h += cos(d * (0.62 + 0.25 * hash2(vec2(fi, 3.0)))) * exp(-d * 0.022);
          }
          return clamp(0.5 + 0.42 * h, 0.0, 1.0);
        }
      }
      if (uShape < 0.5) {            // stepped temples, with stairs up each side
        vec2 g = p / 27.0 + 0.5; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
        float k = hash2(id);
        float d = clamp(1.0 - 2.15 * max(abs(f.x), abs(f.y)), 0.0, 1.0);
        float h = stairs(d, 3.0 + floor(k * 3.0));
        float ramp = (1.0 - smoothstep(0.035, 0.05, min(abs(f.x), abs(f.y)))) * stairs(d, 12.0);
        return max(h, ramp * 0.98) * (0.5 + 0.5 * k);
      } else if (uShape < 1.5) {     // domes: two sizes of bubbles, packed
        float h = 0.0;
        for (int i = 0; i < 2; i++) {
          float sc = i == 0 ? 21.0 : 9.5;
          vec2 g = p / sc + float(i) * 0.37; vec2 id = floor(g);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 c = id + vec2(float(x), float(y));
            vec2 o = c + 0.5 + 0.3 * (vec2(hash2(c), hash2(c + 7.7)) - 0.5);
            float rr = 0.34 + 0.22 * hash2(c + 3.1);
            float d = length(g - o) / rr;
            h = max(h, sqrt(max(1.0 - d * d, 0.0)) * rr * (i == 0 ? 1.55 : 1.0));
          }
        }
        return h;
      } else if (uShape < 2.5) {     // a twisted shell: spiral ridges round the disc, rippled
        float r = length(p), a = atan(p.y, p.x);
        float w = sin(r * 0.42 - a * 3.0) * 0.5 + 0.5;
        float rib = sin(a * 24.0 + r * 0.25) * 0.5 + 0.5;
        return pow(w, 1.6) * (0.75 + 0.25 * rib) * smoothstep(20.0, 30.0, r);
      }
      // crystals: facets from folded planes
      vec2 q = p / 17.0; float h = 0.0;
      for (int i = 0; i < 5; i++) {
        float a = float(i) * 1.2566 + 0.3;
        vec2 dv = vec2(cos(a), sin(a));
        h = max(h, 1.0 - abs(fract(dot(q, dv) * 0.5 + hash2(vec2(float(i), 3.0))) - 0.5) * 2.0 - 0.18 * float(i));
      }
      return clamp(h, 0.0, 1.0);
    }
    // The scene is two things. Behind: the shapes, a height field. In front: the release's elements, each a
    // thin relief floating on its own over the shapes (nothing joins it to them: where its depth map is black
    // there is no wall down, the eye passes under its edge). Its depth is Depth Anything's, run on it alone
    // (docs/vv-cd-art/depth.py).
    const float FLOAT_AT = 0.6, RELIEF = 0.4, THICK = 0.075;
    float bgH(vec2 p) { return shapes(p) * 0.4; }
    float stickH(vec2 p) { return FLOAT_AT + RELIEF * textureLod(uDepthMap, p / (2.0 * ${DISC.toFixed(1)}) + 0.5, 0.5).r; }
    float surf(vec2 p, float kind) { return kind > 0.5 ? stickH(p) : bgH(p); }
    bool inside(vec2 p, float z, out float kind) {
      kind = 0.0;
      if (uStickers > 0.5 && z > FLOAT_AT - THICK - 0.01) {
        float hs = stickH(p);
        if (z <= hs && z >= hs - THICK && textureLod(uArt, p / (2.0 * ${DISC.toFixed(1)}) + 0.5, 1.0).a > 0.5) { kind = 1.0; return true; }
        return false;
      }
      return z <= bgH(p);
    }

    void main() {
      vec3 N = normalize(vN);
      vec3 V = normalize(cameraPosition - vWorld);
      vec3 radial = normalize(vRad);
      vec3 along = normalize(vTan);
      float r = length(vLocal);
      float aa = fwidth(r) * 1.25 + 0.02;
      float cosv = clamp(dot(N, V), 0.0, 1.0);
      vec3 R = reflect(-V, N);

      // polished aluminium under the polycarbonate: the room, smeared a little across the tracks
      vec3 mirror = (room(R + radial * 0.05, 1.2) + 2.0 * room(R, 0.6) + room(R - radial * 0.05, 1.2)) * 0.25 * uMirror;
      float data = smoothstep(22.0 - aa, 22.0 + aa, r) * (1.0 - smoothstep(58.8 - aa, 58.8 + aa, r));
      vec3 colours = rainbows(V, radial, along) * uRainbow;
      vec3 silver = (mirror * 0.9 + colours * (0.25 + 0.75 * data) * 1.4) * uTint;

      // the stacking ring near the hub: moulded, frosted
      float stack = smoothstep(17.0 - aa, 17.0 + aa, r) * (1.0 - smoothstep(19.2 - aa, 19.2 + aa, r));
      vec3 col = mix(silver, room(N, 5.0) * uLight * 0.8 + room(R, 2.5) * 0.12 * uMirror, stack * 0.9);

      if (uFace > 0.5 && uHolo > 0.5) {
        // Each point of a burned disc sends a different picture to each angle, so the scene has parallax: here a
        // ray from the eye is walked down through a height field under (and a little over) the disc's face.
        vec3 Tx = normalize(vTx), Ty = normalize(vTy);
        vec3 vt = vec3(dot(V, Tx), dot(V, Ty), max(dot(V, N), 0.22));
        vec2 slope = -vt.xy / vt.z * uDepth;
        const float LIFT = 0.42;     // the plane of the disc sits this far down the scene: the tops float over it
        float d = 0.0, pd = 0.0, kind = 0.0, k2 = 0.0; vec2 hp = vLocal;
        for (int i = 0; i < 40; i++) {
          d = float(i) / 39.0;
          hp = vLocal + slope * (d - LIFT);
          if (inside(hp, 1.0 - d, kind)) break;
          pd = d;
        }
        for (int i = 0; i < 5; i++) {   // refine between the last two steps
          float md = 0.5 * (pd + d);
          if (inside(vLocal + slope * (md - LIFT), 1.0 - md, k2)) { d = md; kind = k2; } else pd = md;
        }
        hp = vLocal + slope * (d - LIFT);
        float h0 = surf(hp, kind);
        float e = 0.7;
        float hx = surf(hp + vec2(e, 0.0), kind), hy = surf(hp + vec2(0.0, e), kind);
        vec3 n = normalize(vec3(-(hx - h0) / e * uDepth, -(hy - h0) / e * uDepth, 1.0));
        vec3 Ns = normalize(Tx * n.x + Ty * n.y + N * n.z);
        // the picture is made of light the gratings throw from the lamps: each lamp shades the shapes, in the
        // colour its angle picks from the spectrum, so the whole scene slides through the rainbow as it turns
        vec3 img = vec3(0.0);
        for (int i = 0; i < 6; i++) {
          vec3 s = uLampDir[i] + V;
          // burned gratings are tuned so some colour always reaches the eye: which one slides with the angle
          // across the tracks, and with the shape's height
          float nm = 425.0 + 250.0 * fract(dot(s, radial) * 1.15 + dot(s, along) * 0.4 + h0 * 0.3 + float(i) * 0.17);
          vec3 tintc = mix(vec3(0.8, 0.86, 1.0), hue(nm) * 1.5, 0.85);
          float lit = pow(max(dot(Ns, normalize(s)), 0.0), 3.0) + 0.3 * max(dot(Ns, uLampDir[i]), 0.0);
          img += tintc * lit * uLampPower[i];
        }
        // the colours part at the edges, as each wavelength leaves at its own angle
        vec2 fr = normalize(slope + vec2(1e-4)) * 0.9;
        float fringe = surf(hp + fr, kind) - surf(hp - fr, kind);
        img += vec3(max(fringe, 0.0), 0.0, max(-fringe, 0.0)) * 1.6 * (0.4 + dot(img, vec3(0.33)));
        float depthShade = 0.35 + 0.65 * h0;                       // the deep parts dimmer
        if (kind > 0.5) {                                          // the picture itself, in tones of the light
          vec4 art = texture(uArt, hp / (2.0 * ${DISC.toFixed(1)}) + 0.5);
          depthShade *= 0.6 + 0.9 * dot(art.rgb, vec3(0.299, 0.587, 0.114));
        } else if (uStickers > 0.5) {                              // the elements' soft shadows on the shapes below
          depthShade *= 1.0 - 0.45 * textureLod(uArt, (hp + vec2(1.2, -1.6)) / (2.0 * ${DISC.toFixed(1)}) + 0.5, 3.5).a;
        }
        float grain = 0.85 + 0.3 * hash2(floor(hp * 9.0));         // the burn's speckle
        vec3 pastel = mix(vec3(0.55, 0.62, 0.95), vec3(1.0, 0.6, 0.72), h0) * min(room(Ns, 4.0) * uMirror * 0.3, vec3(0.3));
        vec3 holoCol = (min(img * 0.2 * grain, vec3(0.95)) + pastel) * depthShade * uTint + mirror * 0.18;
        float onLabel = smoothstep(23.0 - aa, 23.0 + aa, r) * (1.0 - smoothstep(58.6 - aa, 58.6 + aa, r));
        col = mix(col, holoCol, onLabel);
      } else if (uFace > 0.5 && uStickers > 0.5) {
        // the label is stickers: die-cut, standing up off the metal, which shows (and glistens) between them
        vec2 uv = vLocal / (2.0 * ${DISC.toFixed(1)}) + 0.5;
        vec4 art = texture(uArt, uv);
        // their soft shadow on the metal, from the studio's main lamps above and to the left
        float under = textureLod(uArt, uv + vec2(0.004, -0.005), 4.0).a;
        col *= 1.0 - 0.4 * under;
        // the sticker's own surface: flat on top, rounded over at its edge (the relief map), lit by the room
        float e = 1.5 / 1024.0;
        float hl = textureLod(uRelief, uv - vec2(e, 0.0), 0.5).r;
        float hr = textureLod(uRelief, uv + vec2(e, 0.0), 0.5).r;
        float hd = textureLod(uRelief, uv - vec2(0.0, e), 0.5).r;
        float hu = textureLod(uRelief, uv + vec2(0.0, e), 0.5).r;
        float k = 0.55 / (2.0 * e * 2.0 * ${DISC.toFixed(1)});   // 0.55 mm high, over the gap in mm
        vec3 n = normalize(vec3(-(hr - hl) * k, -(hu - hd) * k, 1.0));
        vec3 Ns = normalize(normalize(vTx) * n.x + normalize(vTy) * n.y + N * n.z);
        vec3 Rs = reflect(-V, Ns);
        float cs = clamp(dot(Ns, V), 0.0, 1.0);
        float Fs = 0.05 + 0.95 * pow(1.0 - cs, 5.0);
        float shine = texture(uRelief, uv).g;
        // Printed as a hologram, as the Windows 2000 discs were: no inks, the picture struck into the foil as
        // tones of silver, and its only colour what the foil's gratings throw back. Each region of the picture
        // (its tones, in blocks) has its grating at its own angle, so it flashes its rainbow at its own moment as
        // the disc turns, with fine streaks along the grooves.
        float lum = dot(art.rgb, vec3(0.299, 0.587, 0.114));
        float band = floor(lum * 5.0);
        vec2 cell = floor(uv * 7.0);
        float pick = fract(sin(dot(cell + band * 1.37, vec2(12.9898, 78.233))) * 43758.5453);
        float ang = (band * 0.61 + pick * 0.9) * 3.14159;
        vec3 across = normalize(normalize(vTx) * cos(ang) + normalize(vTy) * sin(ang));
        vec3 groove = normalize(cross(Ns, across));
        vec3 holo = vec3(0.0);
        for (int i = 0; i < 6; i++) {
          vec3 s = uLampDir[i] + V;
          float a = dot(s, groove);
          float x = abs(dot(s, across)) * 1050.0;   // a grating about a micron apart
          holo += (hue(x) + 0.5 * hue(x / 2.0)) * exp(-a * a / 0.09) * uLampPower[i];
        }
        vec2 q = vec2(dot(uv, vec2(cos(ang), sin(ang))), dot(uv, vec2(-sin(ang), cos(ang))));
        // streaks along the grooves: smooth ones (a hash between neighbouring lines, blended), so they don't fizz
        float sx = q.x * 220.0;
        float h0 = fract(sin(floor(sx) * 91.7 + floor(q.y * 9.0) * 17.3) * 43758.5453);
        float h1 = fract(sin((floor(sx) + 1.0) * 91.7 + floor(q.y * 9.0) * 17.3) * 43758.5453);
        float streak = 0.5 + 0.8 * mix(h0, h1, smoothstep(0.0, 1.0, fract(sx)));
        // the tones: the room in the foil, a dark grey silver where the picture is dark
        // (a softbox mirrored in it stays a bright grey, not a blaze: foil and laminate kept under the flares)
        vec3 foil = min(room(Rs, 1.0) * uMirror, vec3(1.25)) * mix(0.16, 0.78, smoothstep(0.04, 0.96, lum));
        vec3 laminate = min(room(Rs, 0.25) * (Fs * 0.6 + 0.02) * shine, vec3(0.9));
        // the rainbow kept under the flares' threshold: a hologram glows, it doesn't blaze
        vec3 flash = min(holo * streak * (0.3 + 0.7 * lum) * 0.5, vec3(1.3));
        vec3 sticker = (foil + flash) * uTint + laminate;
        float onLabel = smoothstep(23.0 - aa, 23.0 + aa, r);
        col = mix(col, sticker, art.a * onLabel);
      } else if (uFace > 0.5) {
        // the label: the cover, printed from just outside the mirror band to just inside the rim
        float printed = smoothstep(23.5 - aa, 23.5 + aa, r) * (1.0 - smoothstep(58.0 - aa, 58.0 + aa, r));
        vec3 art = texture(uArt, vLocal / (2.0 * ${DISC.toFixed(1)}) + 0.5).rgb;
        vec3 light = room(N, 6.5) * uLight + 0.04;            // the room's light falling on it
        vec3 ink = art * light * 0.92;
        // the silver showing through thin inks: the room tinted by them, and the tracks' colours, which show
        // even through the dark inks (as on a metallic print)
        vec3 sheen = art * mirror * 0.3 + colours * (0.13 + 0.45 * art);
        float F = 0.04 + 0.96 * pow(1.0 - cosv, 5.0);
        vec3 gloss = room(R, 0.7) * F * 0.9;                  // the lacquer on top
        col = mix(col, ink + sheen + gloss, printed);
      }
      gl_FragColor = vec4(col, 1.0);
    }`,
};
const labelMaterial = new THREE.ShaderMaterial({ ...discShader, uniforms: discUniforms });
const dataMaterial = new THREE.ShaderMaterial({ ...discShader, uniforms: { ...discUniforms, uFace: { value: 0 } } });

const disc = new THREE.Group();
disc.position.z = -1.0;
tray.add(disc);
{
  const label = part(new THREE.RingGeometry(16.4, DISC, 192, 8), labelMaterial, true);
  label.position.z = 1.2;
  const under = part(new THREE.RingGeometry(16.4, DISC, 192, 8), dataMaterial);
  under.rotation.x = Math.PI;
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(DISC, DISC, 1.2, 192, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xdfe3e8, metalness: 1, roughness: 0.18 }));
  edge.rotation.x = Math.PI / 2;
  edge.position.z = 0.6;
  disc.add(label, under, edge, part(ring(HOLE, 16.6, 1.2, 0, 0.15), plastic));
}

// the lid: a sheet with lips along top and bottom and the hinge's knuckles; it turns about the left edge
const hinge = new THREE.Group();
hinge.position.set(-W / 2 + 0.6, 0, 1.5);
flat.add(hinge);
const lid = new THREE.Group();
lid.position.set(W / 2 - 0.6, 0, -1.5);
hinge.add(lid);
{
  lid.add(part(slab(roundRect(W, H, R), 1.3, 1.1), lidSheet));
  for (const y of [-1, 1]) {
    const lip = part(new THREE.BoxGeometry(W - 14, 1.3, 4.2), plastic, true);
    lip.position.set(5, y * (H / 2 - 0.65), -0.6);
    lid.add(lip);
    const tab = part(new THREE.BoxGeometry(4, 9, 1.3), plastic);
    tab.position.set(W / 2 - 4, y * (H / 2 - 9), 0.2);
    lid.add(tab);
  }
  const knuckle = new THREE.CylinderGeometry(2.1, 2.1, 12, 24);
  for (const y of [-1, 1]) {
    const k = part(knuckle, plastic);
    k.position.set(-W / 2 + 0.6, y * (H / 2 - 18), 1.5);
    lid.add(k);
  }
}

// the booklet, held in the lid under its face as in a real case: it fills the front edge to edge (between the
// rails top and bottom, from the hinge strip to the far side), the clips holding it from inside; the cover on the
// front, the release's notes inside. The square art is cropped a hair to the opening rather than stretched.
const BOOK_W = 130, BOOK_H = 131.5;   // a hair short of the rails all round
const BOOK = Math.max(BOOK_W, BOOK_H);
const BOOK_AT = new THREE.Vector3(2.75, 0, 0.92);
function bookletPlane() {
  const g = new THREE.PlaneGeometry(BOOK_W, BOOK_H);
  const uv = g.attributes.uv;
  const sx = Math.min(1, BOOK_W / BOOK_H), sy = Math.min(1, BOOK_H / BOOK_W);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * sx, 0.5 + (uv.getY(i) - 0.5) * sy);
  return g;
}
const booklet = new THREE.Group();
booklet.position.copy(BOOK_AT);
lid.add(booklet);
const bookletFront = part(bookletPlane(),
  new THREE.MeshPhysicalMaterial({ roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.2, envMapIntensity: 0.42 }));
bookletFront.position.z = 0.12;
const bookletInside = part(bookletPlane(), new THREE.MeshPhysicalMaterial({ roughness: 0.75, specularIntensity: 0.15, envMapIntensity: 0.3 }));
bookletInside.rotation.y = Math.PI; // facing into the case
booklet.add(bookletFront, bookletInside);
// /holo: a stapled booklet, as most CDs came with: two wire staples round the fold (the front's left edge, so on
// the right of the page inside)
if (HOLO) {
  const wire = new THREE.MeshPhysicalMaterial({ color: 0x8d939b, metalness: 1, roughness: 0.42, envMapIntensity: 0.6 });
  for (const y of [-1, 1]) {
    const staple = part(new THREE.CapsuleGeometry(0.3, 11, 4, 10), wire);
    staple.scale.set(1, 1, 0.8);
    staple.position.set(-BOOK_W / 2 + 0.25, y * BOOK_H * 0.25, 0.06);
    booklet.add(staple);
  }
}

// ---------------------------------------------------------------- the frame: high range, then flares, then the screen
const hdr = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
const quarterA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
const quarterB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
const quarterQ = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });

// what's bright enough to flare: the glints, well above the white of the page
const brightPass = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { tSource: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 2.2 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tSource;
    uniform vec2 uTexel;
    uniform float uThreshold;
    varying vec2 vUv;
    vec3 over(vec2 uv) {
      vec3 c = texture2D(tSource, uv).rgb;
      return c * max(max(c.r, max(c.g, c.b)) - uThreshold, 0.0) / max(max(c.r, max(c.g, c.b)), 1e-3);
    }
    void main() {
      vec2 h = uTexel * 0.5;
      vec3 c = over(vUv + vec2(-h.x, -h.y)) + over(vUv + vec2(h.x, -h.y)) + over(vUv + vec2(-h.x, h.y)) + over(vUv + h);
      gl_FragColor = vec4(c * 0.25, 1.0);
    }`,
}));

// eight thin arms from each glint, like a lens's star filter
const starPass = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { tHalf: { value: null }, tQuarter: { value: null }, uTexelQ: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tHalf;      // the bright parts at half the screen's resolution
    uniform sampler2D tQuarter;   // and at a quarter, smoother
    uniform vec2 uTexelQ;         // a quarter-size texel
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tHalf, vUv).rgb;
      // each arm: its bright root sampled densely from the sharp copy, one half-size texel apart (crisp, and no
      // beads); its long faint tail from the smooth one. Distances in quarter-size texels.
      for (int a = 0; a < 4; a++) {
        float ang = float(a) * 0.7853982 + 0.26;
        float step = a % 2 == 0 ? 1.6 : 1.0;
        float amp = a % 2 == 0 ? 0.55 : 0.3;
        vec2 dir = vec2(cos(ang), sin(ang)) * uTexelQ;
        for (int j = 1; j <= 10; j++) {
          float x = float(j) * 0.5;
          float w = exp(-0.24 * x / step) * amp * 0.5 / step;
          c += (texture2D(tHalf, vUv + dir * x).rgb + texture2D(tHalf, vUv - dir * x).rgb) * w;
        }
        for (int k = 6; k <= 22; k++) {
          float x = float(k);
          if (x > 14.0 * step) break;
          float w = exp(-0.24 * x / step) * amp / step;
          c += (texture2D(tQuarter, vUv + dir * x).rgb + texture2D(tQuarter, vUv - dir * x).rgb) * w;
        }
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
}));
// the sharp copy boxed down to the smooth one
const halve = new FullScreenQuad(brightPass.material.clone());
halve.material.uniforms.uThreshold.value = 0;

// onto the screen: the flares (on a white page added light can't show, so they cool what they cross a little,
// with white-hot middles), a soft shoulder over the brightest values, then sRGB
const composite = new FullScreenQuad(new THREE.ShaderMaterial({
  uniforms: { tScene: { value: null }, tStars: { value: null }, uDark: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tScene;
    uniform sampler2D tStars;
    uniform float uDark;
    varying vec2 vUv;
    vec3 shoulder(vec3 x) {
      return mix(x, 0.86 + 0.14 * (1.0 - exp(-(x - 0.86) / 0.14)), step(0.86, x));
    }
    vec3 toSRGB(vec3 c) {
      c = clamp(c, 0.0, 1.0);
      return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    }
    void main() {
      vec3 c = texture2D(tScene, vUv).rgb;
      // the flares split a little by colour toward the frame's edges, as a lens's do
      vec2 ca = (vUv - 0.5) * 0.006;
      vec3 s = vec3(texture2D(tStars, vUv + ca).r, texture2D(tStars, vUv).g, texture2D(tStars, vUv - ca).b) * 0.5;
      float k = clamp(dot(s, vec3(0.3333)), 0.0, 1.0);
      c = mix(c, vec3(0.5, 0.66, 1.0) * c, k * 0.55 * (1.0 - uDark)) + s; // (on black, added light shows as it is)
      gl_FragColor = vec4(toSRGB(shoulder(c)), 1.0);
    }`,
}));

let portrait = false;
let baseFov = 26;
let openFov = 26;
function resize() {
  const w = innerWidth, h = innerHeight, dpr = renderer.getPixelRatio();
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // A case opens sideways, the lid to the left, on every screen. On a tall one the closed case fills the width,
  // and the camera pulls back as the lid opens so both halves fit across.
  portrait = camera.aspect < 0.85;
  const distance = cameraHome.distanceTo(cameraTarget);
  const fit = (halfWidth) => THREE.MathUtils.radToDeg(2 * Math.atan(halfWidth / (distance * camera.aspect)));
  baseFov = portrait ? fit(84) : THREE.MathUtils.clamp(26 * Math.max(1, 1.25 / camera.aspect), 26, 52);
  openFov = portrait ? fit(158) : baseFov;
  camera.fov = baseFov;
  camera.updateProjectionMatrix();
  hdr.setSize(w * dpr, h * dpr);
  const flare = Math.min(0.5, 1600 / (w * dpr));   // the flares: half the screen's resolution (at most 1600 wide)
  const qw = Math.max(1, Math.round(w * dpr * flare)), qh = Math.max(1, Math.round(h * dpr * flare));
  quarterA.setSize(qw, qh);
  quarterB.setSize(qw, qh);
  brightPass.material.uniforms.uTexel.value.set(1 / (w * dpr), 1 / (h * dpr));
  const sw = Math.max(1, Math.round(w * dpr / 4)), sh = Math.max(1, Math.round(h * dpr / 4));
  quarterQ.setSize(sw, sh);
  halve.material.uniforms.uTexel.value.set(1 / qw, 1 / qh);
  starPass.material.uniforms.uTexelQ.value.set(1 / sw, 1 / sh);
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- covers
const loader = new THREE.TextureLoader();
// The discs' designs (discs/<id>.webp: a ring of die-cut stickers drawn from the cover, see-through between them;
// discs/<id>-relief.webp: how each sticker stands up), and the metal each is pressed on. A release without one
// has its cover printed on a silver disc.
const DISCS = {
  'jashim': { metal: [0.93, 0.97, 1.0] },          // icy silver
  'yo-se': { metal: [0.8, 0.96, 1.0] },            // icy cyan
  'gistro': { metal: [0.62, 0.92, 0.92] },         // teal
  'ww4': { metal: [0.76, 0.85, 1.0] },             // blue-lit chrome
  'worst-vocal-dub': { metal: [0.6, 0.74, 1.0] },  // the blue smoke
  'yea-hoe-mixes': { metal: [0.42, 0.43, 0.46] },  // gunmetal, for the dark rock
  'how-we-rock': { metal: [0.7, 0.8, 1.0] },       // night blue
  'one': { metal: [1.0, 1.0, 1.0] },               // bright silver
  'yea-hoe': { metal: [1.0, 0.86, 0.93] },         // rose silver, for the chrome and the pink
};
const texture = (url, srgb) => {
  const t = loader.load(url);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
};
// A release's pictures (covers/: the booklet's front, 1024 px; JASHIM's with its parental advisory label), loaded
// when it first comes up, so the one on screen isn't kept waiting behind the rest; the others follow, one at a
// time, once it's in.
const BOOKLETS = { jashim: 'booklets/jashim.jpg' };
const V = '?v=8';   // bump when a picture changes, so browsers don't keep the old one
const loaded = new Map();
function releaseTextures(i) {
  if (!loaded.has(i)) {
    const r = releases[i];
    const cover = texture(`covers/${r.id}.webp${V}`, true);
    loaded.set(i, DISCS[r.id]
      ? { cover, art: texture(`discs/${r.id}.webp${V}`, true), relief: texture(`discs/${r.id}-relief.webp${V}`, false),
          depth: HOLO ? texture(`discs/${r.id}-depth.webp${V}`, false) : null, metal: DISCS[r.id].metal }
      : { cover, art: cover, relief: null, metal: [1, 1, 1] });
  }
  return loaded.get(i);
}
function prefetchAll(after = 1500) {
  let j = 0;
  const next = () => {
    while (j < releases.length && loaded.has(j)) j++;
    if (j >= releases.length) return;
    releaseTextures(j);
    insidePage(releases[j]);
    setTimeout(next, 250);
  };
  setTimeout(next, after);
}

// ---------------------------------------------------------------- the booklet's inside page
// Set like the label's press pages: the wordmark and the date, the title in Impact stretched 180% wide, the
// artists, the tracklist, the credits; for a release with a press release, its opening paragraphs too.
const NOTES = {
  // the singles: set as a page of the press kit, a press photo beside the release's words (the first paragraph large)
  'yo-se': {
    cat: 'Single', caption: 'The first single from ‘JASHIM’', photo: 'cd/press/jashim-1.webp',
    text: ['JASHIM’s first single introduces the world of his self-titled debut: a hazy, sensual Latin club track built around beautiful micromelodies, a rolling dembow rhythm, and the intimate chemistry of a summer night.',
      'Smooth rhodes chords float above a deep UK bassline, creating a contrast between warmth and low-end pressure.',
      'Lyrically, the song captures the charged feeling of two people caught up in the same late-night frequency: flirting, desire, intoxication.'],
  },
  gistro: {
    cat: 'Single', caption: 'The second single from ‘JASHIM’', photo: 'cd/press/jashim-3.webp',
    text: ['“GISTRO” is the second single from JASHIM’s self-titled LP, pushing the project deeper into JASHIM’s club universe with a high-energy Neoperreo track produced by Sinjin Hawke.',
      'A sidechained electro bassline drives the track with a powerful, elastic pulse, colliding with crunk energy and hard-hitting club percussion.',
      'Legendary Montreal Vogue commentator Moonstar delivers cunty ballroom vocals that turn the track into a call-to-action for baddies.'],
  },
  // the catalogue, from the press at the time (no press photo: the cover takes its place)
  ww4: {
    cat: 'Single', caption: 'A Halloween drop · 2018',
    text: ['Chicago drill meets sci-fi black metal: two pioneers of the sound, King Louie and Mikey Dollaz, over a beat by Zora Jones and Drippin, let out of the vault for Halloween 2018.',
      'The production is Fractal Fantasy’s bass-heavy, mutant dancehall: heavy drums and warped, chromatic stabs, a menacing backdrop for the pair’s hard delivery.',
      'The beat first surfaced in Zora Jones’s 2017 FACT mix. Famous Eno, of Manchester’s Swing Ting crew, turns it into a driving club remix that keeps the original’s aggressive percussion.'],
    credits: ['Vocals: King Louie & Mikey Dollaz', 'Produced by Zora Jones & Drippin', 'Remix: Famous Eno'],
  },
  'worst-vocal-dub': {
    cat: 'Single', caption: 'From Hyperdub to First Opus',
    text: ['It began as Sinjin Hawke’s remix of “Worst”, from DVA’s Take It All EP on Hyperdub, and grew into a full grime vocal with Killa P.',
      'Hawke kept the original’s warbling bass and piled on brass and 8-bit flourishes; Killa P, the voice beside Flowdan on The Bug’s “Skeng”, rides it.',
      'Released in spring 2017 with a video, it was the first taste of Hawke’s debut album, First Opus.'],
    credits: ['Original by DVA', 'Remix by Sinjin Hawke', 'Vocals: Killa P'],
  },
  'yea-hoe-mixes': {
    cat: 'EP', caption: 'Yea Hoe, four ways', chromeNames: true, photo: 'cd/press/gangsta-boo.webp',
    title: ['cd/press/yea-hoe-title.webp', 'cd/press/mixes-title.webp'],
    text: ['“Yea Hoe”, four ways. First the Devil’s Daughter Mix: Sinjin’s own early, ruthlessly stripped-back cut, named for the alter-ego Gangsta Boo rapped under in Three 6 Mafia’s early years.',
      'Then Richelle’s “Virtual Geisha” remix, from the Brussels producer behind Pelican Fly, and Vjuan Allure, the Washington D.C. ballroom DJ behind the classic 2000 edit of “The Ha Dance”, taking it to the ballroom; and the instrumental.',
      'Both Gangsta Boo and Vjuan Allure have since passed. This EP keeps them together.'],
    credits: ['Vocals: Gangsta Boo', 'Produced by Sinjin Hawke', 'Devil’s Daughter Mix: Sinjin Hawke', 'Remixes: Richelle, Vjuan Allure', 'In memory of Gangsta Boo, 1979–2023'],
  },
  'how-we-rock': {
    cat: 'Single', caption: 'Chicago bop · Montreal · Bergen',
    text: ['Chicago’s Sicko Mobb, the bop duo of Lil Ceno and Lil Trav, over a beat by Montreal’s Sinjin Hawke and Bergen’s Drippin.',
      'As “This Is How We Rock” it opened Mulah, the 17-track tape Sicko Mobb put out with Red Bull Sound Select and Fake Shore Drive in May 2015.',
      'Fast, Auto-Tuned and euphoric: Noisey heard “a triumphant, gleeful cartoon world of Auto-Tune”.'],
    credits: ['Vocals: Sicko Mobb', 'Produced by Sinjin Hawke & Drippin'],
  },
  one: {
    cat: 'Single', caption: 'Made in New York',
    text: ['Made in New York in 2013, “One” brought together Just Blaze, the producer behind a generation of Roc-A-Fella classics, and Sinjin Hawke.',
      'Blaze reaches back to the pitched-up “chipmunk soul” he made his name with, over an epic, slow-building intro and a bassline that never lets go.',
      'FACT premiered it as a free download in January 2014. There’s no big drop; in Complex’s words, it runs on “just copious amounts of feels”.'],
    credits: ['Produced by Just Blaze & Sinjin Hawke'],
  },
  'yea-hoe': {
    cat: 'Single', caption: 'Memphis meets Montreal · 2013', chromeNames: true, photo: 'cd/press/gangsta-boo-pink.webp',
    title: ['cd/press/yea-hoe-title.webp'],
    text: ['A mutual friend linked them at a show in Atlanta. Three 6 Mafia’s Gangsta Boo cut “Yea Hoe” with Sinjin Hawke in two takes, and it went out as a free download in September 2013.',
      'Hawke built it as orchestral crunk, horns and strings swelling under Boo’s bouncing Memphis flow; the title is her signature ad-lib.',
      'It landed weeks after her long-awaited mixtape It’s Game Involved. FACT called the two “surprisingly apt collaborators”.'],
    credits: ['Vocals: Gangsta Boo', 'Produced by Sinjin Hawke', 'In memory of Gangsta Boo, 1979–2023'],
  },
  jashim: {
    cat: 'VV007',
    text: [
      'JASHIM releases his self-titled debut album ‘JASHIM’, an exploration of courtship and love in Montreal’s latinx underground.',
      'The record moves between euphoria and vulnerability: beautiful micromelodies, guaracha, and the tension of two people caught on the same late-night frequency. It feels like a melancholic perreo on a mid-summer night.',
      'Guests include vskz, Moonstar, Xlow, KIDDEIN and Sinjin Hawke, who also executive-produced the record.',
    ],
  },
};
const fontsReady = (async () => {
  try {
    const impact = new FontFace('Impact VV', 'url(https://fractalfantasy.net/signature/impact.woff)');
    document.fonts.add(await impact.load());
  } catch (e) { /* Impact itself, or a fallback */ }
  await Promise.all(['400 20px Inter', '600 20px Inter', '700 20px Inter'].map(f => document.fonts.load(f)));
})();
const wordmark = new Image();
wordmark.src = '../assets/img/site/visceral-vaults-wordmark-grey.png';
// A title as the label sets Impact on white: stretched 180% wide and hollow, an even outline all round. The
// letters are drawn solid and stretched, then hollowed: grown by half the line's width (copies all round) less
// shrunk by the same (where all those copies still overlap), so the line is as thick on the verticals as across.
function outlined(text, size, line) {
  const pad = 8;
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = `${size}px "Impact VV", Impact, "Arial Black", sans-serif`;
  const w = Math.ceil(probe.measureText(text).width * 1.8) + 2 * pad, h = Math.ceil(size * 1.05) + 2 * pad;
  const layer = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const solid = layer();
  const sg = solid.getContext('2d');
  sg.font = probe.font;
  sg.fillStyle = DARK_PAGE ? '#f2f2f2' : '#111';
  sg.save();
  sg.translate(pad, pad + size * 0.86);
  sg.scale(1.8, 1);
  sg.fillText(text, 0, 0);
  sg.restore();
  const grown = layer(), shrunk = layer();
  const gg = grown.getContext('2d'), kg = shrunk.getContext('2d');
  kg.drawImage(solid, 0, 0);
  kg.globalCompositeOperation = 'destination-in';
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2, x = Math.cos(a) * line / 2, y = Math.sin(a) * line / 2;
    gg.drawImage(solid, x, y);
    kg.drawImage(solid, x, y);
  }
  gg.globalCompositeOperation = 'destination-out';
  gg.drawImage(shrunk, 0, 0);
  return grown;
}
// The chrome alphabet (after Gangsta Boo's Both Worlds lettering; chrome/: A-Z, '.', '&'), for artists' names
const chromeGlyphs = new Map();
function chromeGlyph(ch) {
  const key = { '.': 'dot', '&': 'amp' }[ch] ?? ch;
  if (!/^([A-Z]|dot|amp)$/.test(key)) return null;
  if (!chromeGlyphs.has(key)) {
    const im = new Image();
    im.src = `chrome/${key}.webp${V}`;
    chromeGlyphs.set(key, im);
  }
  return chromeGlyphs.get(key);
}
// a name in chrome capitals, its baseline at y, h tall; returns its width (with draw = false, only measures)
function chromeText(g, text, x, y, h, draw = true) {
  let w = 0;
  for (const ch of text.toUpperCase()) {
    if (ch === ' ') { w += h * 0.42; continue; }
    const im = chromeGlyph(ch);
    if (im?.naturalWidth) {
      const gw = h * im.naturalWidth / (im.naturalHeight - (ch === 'Q' ? 16 * im.naturalHeight / 165 : 0));
      if (draw) g.drawImage(im, x + w, y - h, gw, h * im.naturalHeight / (im.naturalHeight - (ch === 'Q' ? 16 * im.naturalHeight / 165 : 0)));
      w += gw + h * 0.06;
    } else {
      g.font = `700 ${h}px Inter`;
      if (draw) g.fillText(ch, x + w, y);
      w += g.measureText(ch).width + h * 0.06;
    }
  }
  return w - h * 0.06;
}
// /holo: the inside pages are black with white type. Every grey a page is set in is turned over (paper to black,
// ink to white, the greys between to match); pictures, chrome lettering and title art are drawn as they are.
const DARK_PAGE = HOLO;
const darkGrey = (c) => {
  const m = typeof c === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (!m) return c;
  const h = m[1].length === 3 ? [...m[1]].map(x => x + x).join('') : m[1];
  const v = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  if (Math.max(...v) - Math.min(...v) > 24) return c;                    // a colour, not a grey: left alone
  const l = 255 - Math.round((v[0] + v[1] + v[2]) / 3);
  const o = l < 24 ? 0 : l;
  return `rgb(${o},${o},${o})`;
};
function darkInk(g) {
  const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'fillStyle');
  Object.defineProperty(g, 'fillStyle', { get() { return d.get.call(this); }, set(c) { d.set.call(this, darkGrey(c)); } });
  return g;
}
// the fold down the page's right edge (where the staples are): the paper rolls away into it
function foldEdge(g, N) {
  const x0 = N - 46, shade = g.createLinearGradient(x0, 0, N, 0);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.7, DARK_PAGE ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)');
  shade.addColorStop(0.86, DARK_PAGE ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.5)');
  shade.addColorStop(1, 'rgba(0,0,0,0.45)');
  g.fillStyle = shade;
  g.fillRect(x0, 0, 46, N);
}
const insidePages = new Map();
function insidePage(r) {
  if (insidePages.has(r.id)) return insidePages.get(r.id);
  const N = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  insidePages.set(r.id, t);
  const notes = NOTES[r.id];
  const load = (src) => { const im = new Image(); im.src = `../${src}${V}`; return im; };
  const photo = load(notes?.photo ?? `cd/covers/${r.id}.webp`);
  const logo = notes?.logo ? load(notes.logo) : null;
  const titleArt = (notes?.title || []).map(load);
  const glyphs = [...new Set(`${r.artist} ${r.title}`.toUpperCase())].map(chromeGlyph).filter(Boolean);
  Promise.all([fontsReady, ...[wordmark, photo, logo, ...titleArt, ...glyphs].filter(Boolean).map(im => im.decode().catch(() => {}))]).then(() => {
    const g = DARK_PAGE ? darkInk(canvas.getContext('2d')) : canvas.getContext('2d');
    if (notes && notes.cat !== 'VV007') {
      pressPage(g, N, r, notes, { photo, logo, titleArt, square: !notes.photo });
      if (HOLO) foldEdge(g, N);
      t.needsUpdate = true;
      return;
    }
    const M = 78;
    g.fillStyle = '#f1f1ef';
    g.fillRect(0, 0, N, N);
    g.fillStyle = '#111';
    g.textBaseline = 'alphabetic';
    if (wordmark.naturalWidth) g.drawImage(wordmark, M, M - 6, 190, 190 * wordmark.naturalHeight / wordmark.naturalWidth);
    const [y, m, d] = (r.date || '').split('-');
    g.font = '600 19px Inter';
    g.fillStyle = '#8a8a8a';
    g.textAlign = 'right';
    g.fillText([notes?.cat, d && `${d}.${m}.${y}`].filter(Boolean).join('   ·   '), N - M, M + 8);
    // the title: Impact, 180% wide, as wide as the page allows
    g.textAlign = 'left';
    g.fillStyle = '#111';
    let size = 150;
    g.font = `${size}px "Impact VV", Impact, "Arial Black", sans-serif`;
    const w = g.measureText(r.title.toUpperCase()).width * 1.8;
    size = Math.min(150, size * (N - 2 * M) / w);
    g.font = `${size}px "Impact VV", Impact, "Arial Black", sans-serif`;
    g.drawImage(outlined(r.title.toUpperCase(), size, Math.max(3, size * 0.034)), M - 8, M + 40 - 8);
    let top = M + 40 + size * 0.86 + 52;
    g.font = '600 26px Inter';
    g.fillText(r.artist, M, top);
    top += 34;
    g.fillStyle = '#d4d4d4';
    g.fillRect(M, top, N - 2 * M, 2);
    top += 50;
    // the words (if any) on the left, the tracks on the right; without words, the cover's picture beside the tracks
    const pictured = !notes && photo.naturalWidth;
    if (pictured) {
      const side = Math.min(N - M - 540, N - M - 90 - top);
      g.drawImage(photo, N - M - side, top - 8, side, side);
    }
    const tracksX = notes ? 560 : M;
    const tracksW = (pictured ? 500 : N - M) - tracksX;
    if (notes) {
      g.fillStyle = '#111';
      g.font = '500 21px Inter';
      let ty = top;
      for (const para of notes.text) {
        const words = para.split(' ');
        let line = '';
        for (const word of words) {
          const test = line ? `${line} ${word}` : word;
          if (g.measureText(test).width > tracksX - M - 40) { g.fillText(line, M, ty); ty += 30; line = word; } else line = test;
        }
        g.fillText(line, M, ty);
        ty += 44;
      }
    }
    const tracks = r.tracks || [];
    const cols = !notes && !pictured && tracks.length > 6 ? 2 : 1;
    const colW = (tracksW - (cols - 1) * 50) / cols;
    const perCol = Math.ceil(tracks.length / cols);
    const step = Math.min(40, (N - M - 120 - top) / perCol);
    tracks.forEach((name, i) => {
      const x = tracksX + Math.floor(i / perCol) * (colW + 50);
      const ty = top + (i % perCol) * step;
      g.font = '700 19px Inter';
      g.fillStyle = '#777';
      g.textAlign = 'left';
      g.fillText(String(i + 1).padStart(2, '0'), x, ty);
      g.font = '600 22px Inter';
      g.fillStyle = '#0a0a0a';
      let label = name;
      while (g.measureText(label).width > colW - 120 && label.length > 4) label = label.slice(0, -2) + '…';
      g.fillText(label, x + 44, ty);
      if (r.lengths?.[i]) {
        g.font = '500 19px Inter';
        g.fillStyle = '#666';
        g.textAlign = 'right';
        g.fillText(r.lengths[i], x + colW, ty);
      }
    });
    // the credits along the bottom
    g.textAlign = 'left';
    g.font = '500 17px Inter';
    g.fillStyle = '#6a6a6a';
    const year = y || new Date().getFullYear();
    g.fillText([r.credit, `℗ & © ${year} Visceral Vaults, a sublabel of Fractal Fantasy`].filter(Boolean).join('   ·   '), M, N - M);
    if (HOLO) foldEdge(g, N);
    t.needsUpdate = true;
  });
  return t;
}

// A single's inside page, set like the press page: the wordmark and the date in spaced capitals along the top, the
// title alone in outlined Impact (a guest goes small, beside the artist), a caption, a hairline; then a press photo
// down the left, and on the right the press release (its first paragraph large) over the track; the credits at the
// foot. The words shrink until they fit.
function pressPage(g, N, r, notes, { photo, logo, titleArt = [], square = false }) {
  const M = 78, INK = '#111', GREY = '#8a8a8a';
  const caps = (text, x, y, size, color, align = 'left', spacing = 0.2) => {
    g.font = `600 ${size}px Inter`;
    g.fillStyle = color;
    g.textAlign = align;
    g.letterSpacing = `${size * spacing}px`;
    g.fillText(text.toUpperCase(), x, y);
    g.letterSpacing = '0px';
  };
  const wrap = (text, width) => {
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
      const test = line ? `${line} ${word}` : word;
      if (line && g.measureText(test).width > width) { lines.push(line); line = word; } else line = test;
    }
    return line ? lines.concat(line) : lines;
  };
  g.fillStyle = '#f1f1ef';
  g.fillRect(0, 0, N, N);
  g.textBaseline = 'alphabetic';
  if (wordmark.naturalWidth) g.drawImage(wordmark, M, M - 6, 190, 190 * wordmark.naturalHeight / wordmark.naturalWidth);
  const [y, m, d] = (r.date || '').split('-');
  caps([notes.cat, d && `${d}.${m}.${y}`].filter(Boolean).join('  ·  '), N - M, M + 8, 15, GREY, 'right');

  // the title without what's in brackets: "Gistro (feat. Moonstar)" is GISTRO, and "feat. Moonstar" goes with the
  // artist ("Worst (Vocal Dub)": WORST, and "Vocal Dub")
  const extra = r.title.match(/\s*(?:\((.+)\)|\b((?:feat\.?|ft\.)\s+.+))\s*$/i);
  const title = (extra ? r.title.slice(0, extra.index) : r.title).toUpperCase();
  const aside = extra ? (extra[1] || extra[2]).trim() : '';
  let top = M + 44;
  if (titleArt.some(im => im.naturalWidth)) {
    // lettering drawn for the release (Gangsta Boo's records: chrome, after her Both Worlds ★69): its lines, one height
    const rowH = titleArt.length > 1 ? 104 : 168;
    for (const im of titleArt) {
      const h = Math.min(rowH, (N - 2 * M) * im.naturalHeight / im.naturalWidth);
      g.drawImage(im, M - 6, top - 10, h * im.naturalWidth / im.naturalHeight, h);
      top += h + 6;
    }
    top += 34;
  } else {
    let size = 190;
    g.font = `${size}px "Impact VV", Impact, "Arial Black", sans-serif`;
    size = Math.min(size, size * (N - 2 * M) / (g.measureText(title).width * 1.8));
    g.drawImage(outlined(title, size, Math.max(3, size * 0.03)), M - 8, top - 8);
    top += size * 0.86 + 50;
  }
  // the artist (Gangsta Boo as her logo), what was in brackets beside it, and the caption to the right
  g.textAlign = 'left';
  let ax = M;
  let artist = r.artist;
  if (logo?.naturalWidth && /^Gangsta Boo/i.test(artist)) {
    const h = 46;
    g.drawImage(logo, M - 4, top - h + 8, h * logo.naturalWidth / logo.naturalHeight, h);
    ax = M - 4 + h * logo.naturalWidth / logo.naturalHeight + 12;
    artist = artist.replace(/^Gangsta Boo\s*/i, '');
  }
  // the names in the chrome lettering, the "&"s and commas between them (and a "feat.") in plain type; all of
  // it shrunk to fit the line if need be
  const guestName = aside.match(/^(feat\.?|ft\.)\s+(.+)$/i);
  const parts = artist.split(/(\s*,\s*|\s+&\s+)/).filter(Boolean)
    .map(t => (/^\s*[,&]\s*$/.test(t) ? { sep: t.trim() } : { name: t.trim() }));
  if (guestName) parts.push({ sep: guestName[1].toLowerCase() }, { name: guestName[2] });
  const layoutLine = (h, draw) => {
    let x = ax;
    for (const p of parts) {
      if (p.name) {
        x += chromeText(g, p.name, x, top + 2, h, draw) + h * 0.3;
      } else {
        g.font = `600 ${Math.round(h * 0.62)}px Inter`;
        g.fillStyle = '#666';
        const comma = p.sep === ',';
        if (comma) x -= h * 0.18;
        if (draw) g.fillText(p.sep, x, top);
        x += g.measureText(p.sep).width + h * 0.3;
      }
    }
    return x - h * 0.3;
  };
  if (notes.chromeNames) {
    // (on Gangsta Boo's records: her Both Worlds chrome, taller than the type, so it stands a little lower)
    g.font = '500 27px Inter';
    const asideW = aside && !guestName ? 14 + g.measureText(aside).width : 0;
    let nameH = 40;
    while (nameH > 16 && layoutLine(nameH, false) + asideW > N - M) nameH -= 2;
    top += nameH * 0.2;
    ax = layoutLine(nameH, true) + 14;
  } else {
    // everywhere else, the names in plain bold capitals, a guest beside them
    g.font = '700 27px Inter';
    g.fillStyle = INK;
    g.fillText(artist.toUpperCase(), ax, top);
    ax += g.measureText(artist.toUpperCase()).width + 14;
    if (guestName) {
      g.font = '500 27px Inter';
      g.fillStyle = '#555';
      g.fillText(aside, ax, top);
      ax += g.measureText(aside).width;
    }
  }
  if (aside && !guestName) {
    g.font = '500 27px Inter';
    g.fillStyle = '#555';
    g.fillText(aside, ax, top);
    ax += g.measureText(aside).width;
  }
  if (notes.caption) {
    const text = `${notes.caption}  ·  Visceral Vaults`;
    g.font = '600 14px Inter';
    g.letterSpacing = '2.8px';
    const fits = ax + 40 + g.measureText(text.toUpperCase()).width < N - M;
    g.letterSpacing = '0px';
    if (!fits) top += 30;
    caps(text, fits ? N - M : M, top, 14, GREY, fits ? 'right' : 'left');
  }
  top += 26;
  g.fillStyle = '#cfcfcc';
  g.fillRect(M, top, N - 2 * M, 2);
  top += 40;

  // the photo (or the cover), cropped to fill its frame down the left, and the credits under it
  const bottom = N - M - 52;
  const credits = notes.credits || [];
  const creditsH = credits.length ? 34 + credits.length * 25 : 0;
  const pw = 318, ph = bottom - top;
  const frameH = square ? Math.min(pw, ph - creditsH) : ph - creditsH;
  if (photo.naturalWidth) {
    const want = pw / frameH, have = photo.naturalWidth / photo.naturalHeight;
    const sw = have > want ? photo.naturalHeight * want : photo.naturalWidth;
    const sh = have > want ? photo.naturalHeight : photo.naturalWidth / want;
    g.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) * 0.3, sw, sh, M, top, pw, frameH);
  }
  if (credits.length) {
    let cy = top + frameH + 36;
    caps('Credits', M, cy, 12, GREY);
    g.textAlign = 'left';
    for (const line of credits) {
      cy += 25;
      g.font = /^In memory/.test(line) ? 'italic 500 16px Inter' : '500 16px Inter';
      g.fillStyle = /^In memory/.test(line) ? '#777' : '#2a2a2a';
      g.fillText(line, M, cy);
    }
  }

  // the words, beside it: shrink everything together until the release and the track fit
  const x = M + pw + 40, w = N - M - x;
  const tracks = r.tracks || [];
  for (let k = 1; k > 0.6; k -= 0.04) {
    const lede = 27 * k, body = 19 * k;
    g.font = `500 ${lede}px Inter`;
    const ledeLines = wrap(notes.text[0], w);
    g.font = `400 ${body}px Inter`;
    const bodyLines = notes.text.slice(1).map(p => wrap(p, w));
    const trackH = 26 + tracks.length * 34;
    const need = 34 + ledeLines.length * lede * 1.32 + 18 + bodyLines.reduce((a, l) => a + l.length * body * 1.5 + 14, 0) + trackH;
    if (need > ph && k > 0.64) continue;
    let ty = top + 12;
    caps('Press release', x, ty, 13, GREY);
    ty += 22 + lede;
    g.font = `500 ${lede}px Inter`;
    g.fillStyle = INK;
    for (const l of ledeLines) { g.fillText(l, x, ty); ty += lede * 1.32; }
    ty += 18 - lede * 0.32;
    g.font = `400 ${body}px Inter`;
    g.fillStyle = '#3a3a3a';
    for (const para of bodyLines) {
      ty += body;
      for (const l of para) { g.fillText(l, x, ty); ty += body * 1.5; }
      ty += 14 - body * 0.5;
    }
    // the track(s), along the bottom of the column
    let ry = bottom - tracks.length * 34 + 4;
    g.fillStyle = '#cfcfcc';
    g.fillRect(x, ry - 30, w, 2);
    tracks.forEach((name, i) => {
      caps(String(i + 1).padStart(2, '0'), x, ry, 15, GREY, 'left', 0.1);
      g.font = '600 21px Inter';
      g.fillStyle = INK;
      // versions of one song ("Yea Hoe (Vjuan Allure Remix)", …) go by their version alone
      const same = tracks.length > 1 && tracks.every(t => /\(.+\)$/.test(t) && t.split('(')[0] === tracks[0].split('(')[0]);
      let label = same ? name.replace(/^[^(]*\((.+)\)$/, '$1') : name;
      while (g.measureText(label).width > w - 110 && label.length > 4) label = label.slice(0, -2) + '…';
      g.fillText(label, x + 40, ry);
      if (r.lengths?.[i]) { g.font = '500 18px Inter'; g.fillStyle = '#666'; g.textAlign = 'right'; g.fillText(r.lengths[i], x + w, ry); g.textAlign = 'left'; }
      ry += 34;
    });
    break;
  }
  // the credits along the foot
  caps([r.credit, `℗ & © ${y || new Date().getFullYear()} Visceral Vaults, a sublabel of Fractal Fantasy`].filter(Boolean).join('   ·   '), M, N - M, 12, '#6a6a6a', 'left', 0.12);
}

// The services a release is on, and their marks (24-unit squares, filled in the page's ink)
const SERVICES = [
  ['spotify', 'Spotify', '<path d="M12 1.5a10.5 10.5 0 1 0 0 21 10.5 10.5 0 0 0 0-21Zm4.82 15.15a.65.65 0 0 1-.9.22c-2.46-1.5-5.55-1.84-9.2-1.01a.65.65 0 1 1-.29-1.27c3.99-.91 7.42-.52 10.17 1.16.31.19.41.59.22.9Zm1.29-2.86a.82.82 0 0 1-1.12.27c-2.82-1.73-7.11-2.23-10.44-1.22a.82.82 0 0 1-.47-1.57c3.8-1.15 8.53-.59 11.77 1.4.38.24.5.74.26 1.12Zm.11-2.98C14.84 8.8 9.26 8.61 6.03 9.59a.98.98 0 1 1-.57-1.88c3.71-1.13 9.88-.91 13.77 1.4a.98.98 0 0 1-1.01 1.7Z"/>'],
  ['appleMusic', 'Apple Music', '<path d="M5.5 2h13A3.5 3.5 0 0 1 22 5.5v13a3.5 3.5 0 0 1-3.5 3.5h-13A3.5 3.5 0 0 1 2 18.5v-13A3.5 3.5 0 0 1 5.5 2Zm11.3 3.1-7.5 1.6a.7.7 0 0 0-.55.68v7.7a2.4 2.4 0 0 0-1-.2c-1.24 0-2.25.8-2.25 1.8S6.51 18.5 7.75 18.5 10 17.7 10 16.7V10.1l6-1.28v4.38a2.4 2.4 0 0 0-1-.2c-1.24 0-2.25.8-2.25 1.8s1.01 1.8 2.25 1.8 2.25-.8 2.25-1.8V5.79a.7.7 0 0 0-.85-.69Z" fill-rule="evenodd"/>'],
  ['youtube', 'YouTube', '<path d="M22.54 6.94a2.78 2.78 0 0 0-1.96-1.97C18.84 4.5 12 4.5 12 4.5s-6.84 0-8.58.47A2.78 2.78 0 0 0 1.46 6.94 29 29 0 0 0 1 12a29 29 0 0 0 .46 5.06 2.78 2.78 0 0 0 1.96 1.97C5.16 19.5 12 19.5 12 19.5s6.84 0 8.58-.47a2.78 2.78 0 0 0 1.96-1.97A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.06ZM9.75 15.27V8.73L15.45 12l-5.7 3.27Z"/>'],
  ['bandcamp', 'Bandcamp', '<path d="M0 18.75 7.44 5.25H24l-7.44 13.5H0Z"/>'],
];

// ---------------------------------------------------------------- state
const state = {
  index: 0,
  open: 0, openTarget: 0,
  spin: false, spinSpeed: 0, discAngle: 0,
  yaw: -0.35, pitch: 0, yawVel: 0, pitchVel: 0,
  scale: 1, swap: null, idle: 0, discOutTarget: 0, out: 0, lifted: 'disc', discTilt: new THREE.Vector2(), discVel: new THREE.Vector2(), driftYaw: 0, driftPitch: 0,
};

function setRelease(i) {
  state.index = i;
  const r = releases[i];
  const c = releaseTextures(i);
  discUniforms.uArt.value = c.art;
  discUniforms.uRelief.value = c.relief ?? c.art;
  discUniforms.uStickers.value = c.relief ? 1 : 0;
  discUniforms.uShape.value = LIQUID[r.id] ?? i % 4;
  discUniforms.uSeed.value = i;
  discUniforms.uDepthMap.value = c.depth ?? c.art;
  discUniforms.uTint.value.setRGB(...c.metal);
  bookletFront.material.map = c.cover;
  bookletFront.material.needsUpdate = true;
  bookletInside.material.map = insidePage(r);
  bookletInside.material.needsUpdate = true;
  $('title').textContent = r.title;
  $('artist').textContent = r.artist;
  // where to hear it: the streaming services it's on, and its own links (a single's "Listen", a pre-save)
  $('links').replaceChildren(...SERVICES.filter(([k]) => r[k]).map(([k, label, icon]) => {
    const a = Object.assign(document.createElement('a'), { href: r[k], target: '_blank', rel: 'noopener', title: label });
    a.setAttribute('aria-label', `${r.title} on ${label}`);
    a.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>`;
    return a;
  }));
  document.querySelectorAll('.thumb').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
  history.replaceState(null, '', `${location.pathname}${location.search}#${r.id}`);
}

// a new release: the case closes and drops away, comes back with the new disc (and opens, if asked)
function show(i, { open = false } = {}) {
  i = (i + releases.length) % releases.length;
  if (i === state.index || state.swap) {
    if (open && i === state.index) setOpen(true);
    return;
  }
  // (the case shrinks away, so it shuts at once, the disc and booklet going home with it)
  state.closeWhenHome = false;
  state.discOutTarget = 0;
  state.openTarget = 0;
  state.swap = { to: i, t: 0, open };
}

function setOpen(on) {
  state.closeWhenHome = false;
  if (!on && state.out > 0.05) {
    // the disc or the booklet is out: it goes back in first, and the lid shuts once it's home
    state.discOutTarget = 0;
    state.closeWhenHome = true;
    return;
  }
  state.openTarget = on ? 1 : 0;
  if (!on) setDiscOut(false);
}
// the disc out of its case, filling the screen (and the release playing), or back in
function setDiscOut(on) {
  if (on) liftOut('disc');
  else state.discOutTarget = 0;
}
// the disc or the booklet out to the middle of the screen (what = 'disc' | 'booklet'); one at a time, so the other
// has to be home first
function liftOut(what) {
  if (state.discOutTarget > 0.5 || (state.out > 0.02 && state.lifted !== what)) return;
  state.lifted = what;
  state.discOutTarget = 1;
  hideHint();
  if (what === 'disc') playRelease(state.index);
}
// the disc out: a drag tilts it, up to about 40 degrees either way on each axis (x: about the screen's horizontal)
const DISC_TILT = THREE.MathUtils.degToRad(40);
function turnDisc(v) {
  state.discTilt.add(v).clampScalar(-DISC_TILT, DISC_TILT);
}
function playRelease(i) {
  if (!player) return;
  const entry = entries.findIndex(e => e.release === releases[i]);
  if (entry < 0) return;
  if (entries[player.currentPlaylistIndex].release !== releases[i]) {
    shownEntry = entry;
    credits(releases[i]);
    player.playSong(entry);
  } else if (player.song.paused) {
    player.play();
  }
}

function toggleOpen() {
  setOpen(state.openTarget < 0.5);
  hideHint();
}
function toggleSpin() {
  state.spin = !state.spin;
}

// ---------------------------------------------------------------- the FF player (as on visceralvaults.com)
// One playlist of every playable song, release after release; a song that isn't out yet (JASHIM's album
// before November 6th, but for its singles) is left out. When it moves on to another release's song,
// that release's case comes up and opens; picking a case while it plays jumps to that release.
function canPlay(release, i) {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return !release.singles || today >= release.date || (release.singles[i] ?? '9999') <= today;
}
const PLATFORMS = [['spotify', 'Spotify'], ['appleMusic', 'Apple Music'], ['youtube', 'YouTube'], ['bandcamp', 'Bandcamp']];
const releaseLinks = (r) => PLATFORMS.filter(([k]) => r[k]).map(([k, label]) => [label, r[k]])
  .concat((r.links || []).map(l => [l.label, l.href]));

// each song once: until an album is out, a song that's also a single plays from the single's CD; then from the album's
const albumOut = (id) => (albumDates[id] ?? '') <= todayISO;
const ownedBySingle = (release, i) => SINGLES.some(s => s.of === release.id && s.song === i && releases.includes(s) && !albumOut(release.id));
const entries = releases.flatMap(release => (release.tracks || []).map((_, i) => ({ release, i })))
  .filter(({ release, i }) => release.audio?.[i] && canPlay(release, i))
  .filter(({ release, i }) => (release.of ? !albumOut(release.of) && release.date <= todayISO : !ownedBySingle(release, i)));
let player = null;
let shownEntry = -1;
if (typeof FFPlayer !== 'undefined' && entries.length) {
  const first = entries[0].release;
  player = new FFPlayer({
    title: first.title, artist: first.artist, description: 'Visceral Vaults', mode: 'audio playlist',
    src: entries.map(({ release, i }) => release.audio[i]),
    songTitle: entries.map(({ release, i }) => release.tracks[i]),
    download: true, links: releaseLinks(first), volume: true, loop: true,
  });
  const back = document.createElement('button');
  back.className = 'back';
  back.setAttribute('aria-label', 'Previous');
  back.addEventListener('click', () => player.previousSong());
  player.container.prepend(back);
}
const playing = () => !!player && !!player.song && !player.song.paused;

// the bar's credits and links: the release of its song
function credits(release) {
  player.container.querySelector('#playerTitle').textContent = release.title;
  player.container.querySelector('#playerArtist').textContent = release.artist;
  const panel = player.container.querySelector('.ffplayer-links');
  if (panel) panel.replaceChildren(...releaseLinks(release).map(([label, href]) => Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener', textContent: label })));
}

// skipping (or playing on) into another release's songs brings its case up, open (checked every frame)
function followPlayer() {
  if (!player || player.currentPlaylistIndex === shownEntry || state.swap) return;
  shownEntry = player.currentPlaylistIndex;
  const { release } = entries[shownEntry];
  credits(release);
  show(releases.indexOf(release), { open: true });
}

// picking a case moves the bar to that release's first song (playing it if the bar was playing)
function pick(i) {
  i = (i + releases.length) % releases.length;
  show(i);
  if (!player) return;
  const entry = entries.findIndex(e => e.release === releases[i]);
  if (entry < 0 || entries[player.currentPlaylistIndex].release === releases[i]) return;
  shownEntry = entry;
  credits(releases[i]);
  if (playing()) player.playSong(entry);
  else player._goTo(entry, false);
}

// ---------------------------------------------------------------- black or white
function setDark(on) {
  document.body.classList.toggle('dark', on);
  $('dark').setAttribute('aria-pressed', String(on));
  const v = on ? 0 : pageLinear;
  scene.background.setRGB(v, v, on ? 0 : v * 0.995, THREE.LinearSRGBColorSpace);
  composite.material.uniforms.uDark.value = on ? 1 : 0;
  table.material.opacity = on ? 0 : 0.12;
  try { localStorage.setItem('vv-cd-dark', on ? '1' : ''); } catch (e) { /* storage blocked */ }
}

// ---------------------------------------------------------------- the dock
const dock = $('covers');
releases.forEach((r, i) => {
  const b = document.createElement('button');
  b.className = 'thumb';
  b.style.backgroundImage = `url("thumbs/${r.id}.webp")`;
  b.title = `${r.title} — ${r.artist}`;
  b.setAttribute('aria-label', `${r.title} by ${r.artist}`);
  b.addEventListener('click', () => pick(i));
  dock.appendChild(b);
});
$('dark').addEventListener('click', () => setDark(!document.body.classList.contains('dark')));
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') setDiscOut(false);
  else if (k === 'o') toggleOpen();
  else if (k === 's') toggleSpin();
  else if (k === 'b') setDark(!document.body.classList.contains('dark'));
  else if ((k === 'p' || k === ' ') && player) { e.preventDefault(); player.togglePlay(); }
  else if (k === 'arrowright') pick(state.index + 1);
  else if (k === 'arrowleft') pick(state.index - 1);
});

const fromHash = releases.findIndex(r => `#${r.id}` === location.hash);
setRelease(fromHash >= 0 ? fromHash : 0);
prefetchAll();
if (player) {
  const entry = Math.max(0, entries.findIndex(e => e.release === releases[state.index]));
  if (entry) player._goTo(entry, false);
  shownEntry = player.currentPlaylistIndex;
  credits(entries[shownEntry].release);
}
try { if (localStorage.getItem('vv-cd-dark')) setDark(true); } catch (e) { /* storage blocked */ }

let hintTimer = setTimeout(hideHint, 9000);
function hideHint() {
  clearTimeout(hintTimer);
  $('hint').classList.add('gone');
}

// ---------------------------------------------------------------- tap to open, drag to turn
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
function hitWhat(x, y) {
  pointer.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(parts, false);
  if (!hits.length) return null;
  // whatever lies over the disc or the booklet is clear plastic, so a ray through either anywhere along it touches it
  const within = (o, group) => { for (; o; o = o.parent) if (o === group) return true; return false; };
  for (const [group, name] of [[disc, 'disc'], [booklet, 'booklet']]) if (hits.some(h => within(h.object, group))) return name;
  return 'case';
}
const hitsCase = (x, y) => hitWhat(x, y) !== null;
let drag = null;
let lastTouch = performance.now();
for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(type, () => { if (type !== 'pointermove' || drag || pinch) lastTouch = performance.now(); }, { passive: true });

// The view: one finger (or the mouse) turns the case and a tap opens it; two fingers pinch to zoom and move
// together to pan. On a trackpad, pinching zooms and a two-finger scroll pans; a mouse wheel zooms. A double
// click or a double tap off the case puts the view back.
const view = { zoom: 1, panX: 0, panY: 0 };   // pan in millimetres, across the camera's own picture
const pointers = new Map();
let pinch = null;
const mmPerPixel = () => (2 * cameraHome.distanceTo(cameraTarget) * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / (camera.zoom * innerHeight);
function panBy(dxPx, dyPx) {
  const k = mmPerPixel();
  view.panX = THREE.MathUtils.clamp(view.panX - dxPx * k, -260, 260);
  view.panY = THREE.MathUtils.clamp(view.panY + dyPx * k, -260, 260);
}
function zoomBy(factor) {
  view.zoom = THREE.MathUtils.clamp(view.zoom * factor, 0.6, 3.2);
}
function twoFingers() {
  const [a, b] = [...pointers.values()];
  return { dist: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

canvas.addEventListener('pointerdown', (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* a pointer the browser no longer tracks */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  // take the case over from wherever its drift has it, without a jump
  state.yaw += state.driftYaw;
  state.pitch += state.driftPitch;
  state.driftYaw = state.driftPitch = state.idle = 0;
  if (pointers.size === 2) {
    // a second finger: stop turning (no tap either), start pinching and panning
    drag = null;
    state.yawVel = state.pitchVel = 0;
    canvas.classList.remove('dragging');
    pinch = twoFingers();
    hideHint();
    return;
  }
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, t: performance.now(), moved: false };
});
canvas.addEventListener('pointermove', (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size >= 2) {
    const now = twoFingers();
    if (pinch.dist > 0) zoomBy(now.dist / pinch.dist);
    panBy(now.x - pinch.x, now.y - pinch.y);
    pinch = now;
    return;
  }
  if (!drag) {
    if (e.pointerType === 'mouse') canvas.classList.toggle('over', hitsCase(e.clientX, e.clientY));
    return;
  }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX;
  drag.y = e.clientY;
  if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
    drag.moved = true;
    canvas.classList.add('dragging');
    hideHint();
  }
  if (drag.moved && state.discOutTarget > 0.5) {
    const v = new THREE.Vector2(dy, dx).multiplyScalar(0.006);
    turnDisc(v);
    state.discVel.copy(v).multiplyScalar(60);
  } else if (drag.moved) {
    state.yaw += dx * 0.009;
    state.pitch = THREE.MathUtils.clamp(state.pitch + dy * 0.006, -0.9, 0.55);
    state.yawVel = dx * 0.009 * 60;
    state.pitchVel = dy * 0.006 * 60;
  }
});
let lastTap = { t: 0, x: 0, y: 0 };
const endDrag = (e) => {
  pointers.delete(e.pointerId);
  if (pinch) {
    // lifting one of two fingers ends the pinch; the finger left doesn't start turning the case
    if (pointers.size < 2) pinch = null;
    return;
  }
  if (!drag) return;
  if (!drag.moved && performance.now() - drag.t < 500) {
    const hit = hitWhat(e.clientX, e.clientY);
    if (state.discOutTarget > 0.5) setDiscOut(false);                        // out: any tap puts it back
    else if ((hit === 'disc' || hit === 'booklet') && state.openTarget > 0.5) liftOut(hit);   // in an open case: out it comes
    else if (hit) toggleOpen();
    else if (state.openTarget > 0.5) setOpen(false);                          // open: a tap off the case closes it
    else if (performance.now() - lastTap.t < 350 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) resetView();
    lastTap = { t: performance.now(), x: e.clientX, y: e.clientY };
  }
  if (!drag.moved) { state.yawVel = state.pitchVel = 0; state.discVel.set(0, 0); }
  drag = null;
  canvas.classList.remove('dragging');
};
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  lastTouch = performance.now();
  const lines = e.deltaMode === 1 ? 16 : 1;
  if (e.ctrlKey) zoomBy(Math.exp(-e.deltaY * lines * 0.01));                       // a trackpad pinch
  else if (e.deltaX !== 0 || (Math.abs(e.deltaY) < 40 && !Number.isInteger(e.deltaY))) panBy(-e.deltaX * lines, -e.deltaY * lines); // a two-finger scroll
  else zoomBy(Math.exp(-e.deltaY * lines * 0.0015));                               // a mouse wheel
}, { passive: false });
function resetView() {
  view.zoom = 1;
  view.panX = view.panY = 0;
}
canvas.addEventListener('dblclick', (e) => { if (!hitsCase(e.clientX, e.clientY)) resetView(); });

// ---------------------------------------------------------------- the loop
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clock = new THREE.Clock();
let openVel = 0;

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  // the view eases to where the fingers (or the trackpad) put it
  const follow = Math.min(1, dt * 12);
  panned.x += (view.panX - panned.x) * follow;
  panned.y += (view.panY - panned.y) * follow;
  const offset = new THREE.Vector3().addScaledVector(cameraRight, panned.x).addScaledVector(cameraUp, panned.y);
  camera.position.copy(cameraHome).add(offset);
  camera.lookAt(new THREE.Vector3().copy(cameraTarget).add(offset));
  const zoom = camera.zoom + (view.zoom - camera.zoom) * follow;
  if (Math.abs(zoom - camera.zoom) > 1e-4) { camera.zoom = zoom; camera.updateProjectionMatrix(); }

  // the lid: a damped spring, so it settles open with a little give
  const k = 90, damp = 15;
  openVel += ((state.openTarget - state.open) * k - openVel * damp) * dt;
  state.open += openVel * dt;
  if (state.open < 0) { state.open = 0; openVel = Math.abs(openVel) * 0.2; }   // shut: it knocks against the case
  const o = THREE.MathUtils.clamp(state.open, 0, 1.04);
  hinge.rotation.y = -o * THREE.MathUtils.degToRad(176);
  content.position.x = (W / 2) * ease(THREE.MathUtils.clamp(o, 0, 1));
  if (portrait) {
    // on a tall screen the open case is twice as wide as the screen allows: pull back as it opens
    const fov = THREE.MathUtils.lerp(baseFov, openFov, ease(THREE.MathUtils.clamp(o, 0, 1)));
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  }
  disc.position.set(0, 0, -1.0 + 1.6 * Math.max(0, o - 0.6)); // the disc rises a hair off the rosette once open
  disc.scale.setScalar(1);
  booklet.position.copy(BOOK_AT);
  booklet.quaternion.identity();
  booklet.scale.setScalar(1);

  // the disc: spins up and down smoothly (and while the music plays)
  followPlayer();
  const target = state.spin || playing() ? Math.PI * 2 * 0.55 : 0;
  state.spinSpeed += (target - state.spinSpeed) * Math.min(1, dt * 2.2);
  state.discAngle -= state.spinSpeed * dt;

  // turning: drag, then coast; the tilt eases home, and the case sways a little at rest
  if (!drag) {
    state.yaw += state.yawVel * dt;
    state.pitch = THREE.MathUtils.clamp(state.pitch + state.pitchVel * dt, -0.9, 0.55);
    state.yawVel *= Math.exp(-dt * 3.2);
    state.pitchVel *= Math.exp(-dt * 3.2);
    state.pitch += (0 - state.pitch) * Math.min(1, dt * 0.8);
  }
  // the disc out coasts after a drag and eases back to face the screen; on its way back in it squares up quicker
  if (!drag) {
    turnDisc(state.discVel.clone().multiplyScalar(dt));
    state.discVel.multiplyScalar(Math.exp(-dt * 3.2));
    state.discTilt.multiplyScalar(1 - Math.min(1, dt * (state.discOutTarget > 0.5 ? 0.8 : 4)));
  }
  const turn = portrait ? 0.24 : 0;                 // a tall screen: less of a three-quarter view, to fill the width
  disc.rotation.set(0, 0, state.discAngle - turn);  // the disc's art stays upright
  // Left alone for a few seconds, the case drifts: a slow, small turn and tilt (two slow waves, so it never quite
  // repeats) that walks the studio's highlights across the lid and the disc. A touch takes over at once.
  const idleFor = (performance.now() - lastTouch) / 1000;
  state.idle += ((idleFor > 2.5 ? 1 : 0) - state.idle) * Math.min(1, dt * (idleFor > 2.5 ? 0.35 : 4));
  const driftYaw = (Math.sin(time * 0.19) * 0.17 + Math.sin(time * 0.083 + 1.3) * 0.08) * state.idle;
  const driftPitch = (Math.sin(time * 0.14 + 0.7) * 0.075 + Math.sin(time * 0.061) * 0.035) * state.idle;
  state.driftYaw = driftYaw;
  state.driftPitch = driftPitch;
  caseRoot.rotation.set(state.pitch + driftPitch + Math.sin(time * 0.6) * 0.012, turn + state.yaw + driftYaw, 0, 'YXZ');
  caseRoot.position.set(0, 14 + Math.sin(time * 0.8) * 1.2, 0);

  // changing release: out (shrink, a quarter turn), swap the disc, back in with a bounce
  if (state.swap) {
    const s = state.swap;
    s.t += dt;
    if (s.t < 0.32) {
      state.scale = 1 - ease(s.t / 0.32);
    } else {
      if (!s.swapped) { s.swapped = true; setRelease(s.to); }
      const u = Math.min(1, (s.t - 0.32) / 0.55);
      state.scale = 1 + Math.sin(u * Math.PI) * 0.06 * (1 - u) + (ease(u) - 1);
      if (u >= 1) { if (s.open) setOpen(true); state.swap = null; state.scale = 1; }
    }
    caseRoot.rotation.y += (1 - state.scale) * 0.9;
  }
  caseRoot.scale.setScalar(Math.max(0.001, state.scale));

  // Out of the case: the disc (or the booklet) leaves on a small arc, turns to face the camera and comes up to fill
  // the screen (the full width of a phone, the height of a wide screen, short of the bars), the disc spinning, the
  // booklet open at its notes; the case moves up and back out of its way.
  state.out += (state.discOutTarget - state.out) * Math.min(1, dt * 3.2);
  if (state.closeWhenHome && state.out < 0.05) setOpen(false);
  const lift = ease(THREE.MathUtils.clamp(state.out, 0, 1));
  if (lift > 0.0005) {
    const isDisc = state.lifted === 'disc';
    const item = isDisc ? disc : booklet;
    const toward = camera.getWorldDirection(new THREE.Vector3());
    caseRoot.position.addScaledVector(cameraUp, (camera.aspect < 1 ? 170 : 75) * lift).addScaledVector(toward, 140 * lift);
    caseRoot.updateMatrixWorld(true);
    const from = new THREE.Vector3(), fromQ = new THREE.Quaternion(), unit = new THREE.Vector3();
    item.matrixWorld.decompose(from, fromQ, unit);
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) / camera.zoom;
    const fill = (isDisc ? 0.86 : 0.9) * Math.min(camera.aspect, 1) * (camera.aspect < 1 ? 1 : isDisc ? 0.8 : 0.66);
    const distance = (isDisc ? 2 * DISC : BOOK) / (fill * 2 * tanHalf);
    const to = camera.position.clone().addScaledVector(toward, distance).addScaledVector(cameraUp, distance * tanHalf * 0.06);
    const toQ = camera.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(state.discTilt.x, state.discTilt.y, 0, 'YXZ')))
      .multiply(isDisc ? new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), state.discAngle)
        : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI));   // the notes (its back) to the camera
    const at = from.clone().lerp(to, lift).addScaledVector(cameraUp, Math.sin(Math.PI * lift) * 25);
    const local = new THREE.Matrix4().compose(at, fromQ.clone().slerp(toQ, lift), unit)
      .premultiply(item.parent.matrixWorld.clone().invert());
    local.decompose(item.position, item.quaternion, item.scale);
  }

  renderer.setRenderTarget(hdr);
  renderer.render(scene, camera);
  brightPass.material.uniforms.tSource.value = hdr.texture;
  renderer.setRenderTarget(quarterA);
  brightPass.render(renderer);
  halve.material.uniforms.tSource.value = quarterA.texture;
  renderer.setRenderTarget(quarterQ);
  halve.render(renderer);
  starPass.material.uniforms.tHalf.value = quarterA.texture;
  starPass.material.uniforms.tQuarter.value = quarterQ.texture;
  renderer.setRenderTarget(quarterB);
  starPass.render(renderer);
  composite.material.uniforms.tScene.value = hdr.texture;
  composite.material.uniforms.tStars.value = quarterB.texture;
  renderer.setRenderTarget(null);
  composite.render(renderer);
});
