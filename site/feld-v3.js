// Weizenfeld am Mittag (three.js). Halme wiegen sich im Wind und weichen dem Zeiger aus.
// Bewusst klein gehalten: wenige tausend Halme, einfache Geometrie, damit es auch auf Laptops flüssig läuft.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';

const hero = document.querySelector('.hero');
const canvas = document.getElementById('feld');
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const klein = matchMedia('(max-width: 720px)').matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  hero.classList.add('ohne-webgl'); // CSS-Himmel bleibt stehen
  throw e;
}
let pixel = Math.min(devicePixelRatio || 1, 1.5);
renderer.setPixelRatio(pixel);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 900);
camera.position.set(0, 1.25, 3.2);
camera.lookAt(0, 2.4, -30); // Horizont unten, viel Himmel für den Text

const SONNE = new THREE.Vector3(-0.35, 0.82, 0.45).normalize(); // hoch, schräg hinter uns
const sonne = { value: SONNE };
const zeit = { value: 0 };
const DUNST = new THREE.Color(0.78, 0.86, 0.95);
const FELD_ENDE = 7.5;    // m vor der Kamera: dahinter Wiese, dann Bäume
const KAMERA_Z = camera.position.z;

/* ---------- gemeinsames GLSL ---------- */
const RAUSCHEN = /* glsl */`
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++){ s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
`;
const AUSGABE = /* glsl */`
  gl_FragColor = vec4(pow(max(c, 0.0), vec3(2.2)), 1.0); // Farben sind in sRGB gedacht
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/* ---------- Himmel mit Baumreihe ---------- */
scene.add(new THREE.Mesh(
  new THREE.SphereGeometry(500, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uDunst: { value: DUNST } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: RAUSCHEN + /* glsl */`
      uniform vec3 uDunst; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        vec3 c = mix(uDunst, vec3(0.42, 0.64, 0.92), smoothstep(0.0, 0.25, y));
        c = mix(c, vec3(0.20, 0.44, 0.84), smoothstep(0.2, 0.75, y));
        // Baumreihe hinter der Wiese, leicht im Dunst
        float w = atan(d.x, -d.z);
        // Kronen: grobe Wellen plus kleine Buckel, darunter dunklere Stämme-Zone
        float h = 0.014 + 0.014 * fbm(vec2(w * 6.0, 2.0)) + 0.007 * noise(vec2(w * 55.0, 5.0)) + 0.003 * noise(vec2(w * 180.0, 9.0));
        float baum = 1.0 - smoothstep(h - 0.0012, h, y);
        float laub = fbm(vec2(w * 220.0, y * 900.0));
        vec3 gruen = mix(vec3(0.16, 0.25, 0.14), vec3(0.36, 0.47, 0.28), laub) * mix(0.75, 1.1, smoothstep(0.0, h, y));
        c = mix(c, mix(gruen, uDunst, 0.35), baum);
        if (y < 0.0) c = mix(gruen, vec3(0.40, 0.50, 0.26), 0.5);
        ${AUSGABE}
      }`,
  })
));

/* ---------- Boden: Erde im Feld, Wiese dahinter ---------- */
{
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.ShaderMaterial({
    uniforms: { uSonne: sonne, uDunst: { value: DUNST } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: RAUSCHEN + /* glsl */`
      uniform vec3 uDunst; varying vec3 vW;
      void main(){
        float dist = length(vW - cameraPosition);
        float n = fbm(vW.xz * 1.7);
        float rand = ${(KAMERA_Z - FELD_ENDE).toFixed(2)} + (noise(vW.xz * vec2(0.6, 0.0)) - 0.5) * 0.8;
        vec3 erde = vec3(0.30, 0.24, 0.14) * (0.7 + 0.5 * n);
        vec3 wiese = mix(vec3(0.36, 0.48, 0.20), vec3(0.50, 0.60, 0.28), n);
        vec3 c = mix(erde, wiese, smoothstep(0.3, -0.3, vW.z - rand));
        c = mix(c, uDunst, 1.0 - exp(-dist * 0.012));
        ${AUSGABE}
      }`,
  }));
  m.rotation.x = -Math.PI / 2;
  scene.add(m);
}

/* ---------- ein Halm als Geometrie (Höhe ≈ 1) ---------- */
function halmGeometrie() {
  const teile = [];
  const stiel = new THREE.CylinderGeometry(0.0035, 0.006, 0.80, 3, 4, true);
  stiel.translate(0, 0.40, 0);
  teile.push([stiel, 0]);

  const profil = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const r = 0.012 * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * t)), 0.6) * (0.6 + 0.4 * Math.abs(Math.sin(t * Math.PI * 7)));
    profil.push(new THREE.Vector2(Math.max(r, 0.002), 0.78 + t * 0.2));
  }
  const aehre = new THREE.LatheGeometry(profil, 6);
  aehre.scale(1, 1, 0.55); // Ähren sind flach
  teile.push([aehre, 1]);

  const m = new THREE.Matrix4();
  for (let i = 0; i < 10; i++) {
    const t = i / 10, laenge = 0.07 + 0.06 * t, seite = i % 2 ? 1 : -1;
    const granne = new THREE.PlaneGeometry(0.0018, laenge);
    granne.translate(0, laenge / 2, 0);
    granne.applyMatrix4(m.makeRotationZ(-seite * (0.25 + 0.15 * (1 - t))));
    granne.applyMatrix4(m.makeRotationY(Math.random() * Math.PI));
    granne.translate(seite * 0.008, 0.80 + t * 0.18, 0);
    teile.push([granne, 2]);
  }

  // indiziert zusammenführen: jeder Eckpunkt wird nur einmal im Vertex-Shader gerechnet
  const pos = [], nor = [], hoehe = [], teil = [], index = [];
  for (const [g, art] of teile) {
    const P = g.attributes.position.array, N = g.attributes.normal.array, start = pos.length / 3;
    for (let i = 0; i < P.length; i += 3) {
      pos.push(P[i], P[i + 1], P[i + 2]); nor.push(N[i], N[i + 1], N[i + 2]);
      hoehe.push(P[i + 1]); teil.push(art);
    }
    for (const k of g.index.array) index.push(start + k);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('h', new THREE.Float32BufferAttribute(hoehe, 1));
  geo.setAttribute('teil', new THREE.Float32BufferAttribute(teil, 1));
  return geo;
}

/* ---------- Feld verteilen: ein Stück Feld mit Rand, nicht bis zum Horizont ---------- */
const ANZAHL = klein ? 1400 : 3000;
const SEITEN = Math.max(innerWidth / innerHeight, 0.5); // Seitenverhältnis beim Laden
const geo = halmGeometrie();
const ort = new Float32Array(ANZAHL * 3), zufall = new Float32Array(ANZAHL * 4);
for (let i = 0; i < ANZAHL; i++) {
  const d = 1.0 * Math.pow(FELD_ENDE / 1.0, Math.random()); // vorne dichter
  const breite = d * Math.tan(THREE.MathUtils.degToRad(20)) * SEITEN * 1.2 + 0.4; // nur so breit wie sichtbar
  ort[i * 3] = (Math.random() * 2 - 1) * breite;
  ort[i * 3 + 1] = KAMERA_Z - d;
  ort[i * 3 + 2] = 0.85 + Math.random() * 0.3; // Höhe
  zufall.set([Math.random() * Math.PI * 2, Math.random(), Math.random() * 2 - 1, Math.random() * 2 - 1], i * 4);
}
geo.setAttribute('iOrt', new THREE.InstancedBufferAttribute(ort, 3));
geo.setAttribute('iZufall', new THREE.InstancedBufferAttribute(zufall, 4));
geo.instanceCount = ANZAHL;

const SPUREN = 8;
const spur = Array.from({ length: SPUREN }, () => new THREE.Vector4(0, 0, -999, 0));
const halmMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uZeit: zeit, uSonne: sonne, uDunst: { value: DUNST }, uSpur: { value: spur }, uWind: { value: new THREE.Vector2(0.75, -0.3) } },
  vertexShader: RAUSCHEN + /* glsl */`
    attribute float h, teil; attribute vec3 iOrt; attribute vec4 iZufall;
    uniform float uZeit; uniform vec2 uWind; uniform vec4 uSpur[${SPUREN}];
    varying float vH, vTeil, vNebel, vZ; varying vec3 vN, vW, vLokal;
    void main(){
      vLokal = position;
      float c = cos(iZufall.x), s = sin(iZufall.x);
      mat2 dreh = mat2(c, -s, s, c);
      vec3 p = position; p.y *= iOrt.z; p.xz = dreh * p.xz;
      vec3 n = normal; n.xz = dreh * n.xz;
      vec2 fuss = iOrt.xy;
      float biege = h * h;

      // Wind: langsame Böen, die übers Feld laufen, plus leichtes Zittern
      vec2 wp = fuss * 0.25 + uZeit * vec2(0.32, 0.10);
      float boe = noise(wp) * 0.65 + noise(wp * 2.3 + 7.0) * 0.35;
      vec2 aus = uWind * (boe - 0.32) * 0.36
               + vec2(sin(uZeit * 2.3 + iZufall.y * 40.0), cos(uZeit * 1.9 + iZufall.y * 25.0)) * 0.012
               + iZufall.zw * 0.07;

      // Zeiger: Halme werden weggedrückt, die Spur klingt langsam ab
      for (int i = 0; i < ${SPUREN}; i++){
        vec4 q = uSpur[i];
        vec2 d = fuss - q.xy; float l = length(d) + 1e-4;
        aus += d / l * exp(-l * l / 0.35) * q.w * 0.9;
      }
      float L = length(aus); if (L > 1.0) aus *= 1.0 / L;

      vec3 w = vec3(fuss.x, 0.0, fuss.y) + p;
      w.xz += aus * biege * iOrt.z;
      w.y  -= dot(aus, aus) * biege * 0.42 * iOrt.z;
      n.xz -= aus * 0.6 * step(0.5, teil);

      vW = w; vN = n; vH = h; vTeil = teil; vZ = iZufall.y;
      vNebel = 1.0 - exp(-length(w - cameraPosition) * 0.012);
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uSonne, uDunst;
    varying float vH, vTeil, vNebel, vZ; varying vec3 vN, vW, vLokal;
    void main(){
      vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
      vec3 V = normalize(cameraPosition - vW);
      vec3 stiel = mix(vec3(0.46, 0.44, 0.22), vec3(0.80, 0.68, 0.40), smoothstep(0.1, 0.7, vH));
      vec3 aehre = mix(vec3(0.82, 0.62, 0.28), vec3(0.92, 0.76, 0.42), vZ);
      // Körnchen: versetzte Reihen, feine Fugen dazwischen
      float t = (vLokal.y - 0.78) / 0.2, seite = step(0.0, vLokal.x);
      float korn = pow(abs(sin(t * 22.0 - abs(vLokal.x) * 90.0 + seite * 1.57)), 0.5);
      aehre *= mix(0.72, 1.04, korn);
      vec3 alb = vTeil < 0.5 ? stiel : (vTeil < 1.5 ? aehre : vec3(0.95, 0.86, 0.60));
      float diffus = max(dot(N, uSonne) * 0.6 + 0.4, 0.0);
      float glanz = pow(max(dot(reflect(-uSonne, N), V), 0.0), 18.0) * 0.25;
      vec3 c = alb * (vec3(0.50, 0.58, 0.72) * 0.32 + vec3(1.0, 0.95, 0.85) * diffus * 0.95) + glanz;
      c *= mix(0.22, 1.0, smoothstep(0.0, 0.65, vH));               // unten im Feld ist es schattig
      c = mix(c, uDunst, vNebel);
      ${AUSGABE}
    }`,
});
const feld = new THREE.Mesh(geo, halmMat);
feld.frustumCulled = false;
scene.add(feld);

/* ---------- Zeiger ---------- */
const strahl = new THREE.Raycaster(), ndc = new THREE.Vector2(), treffer = new THREE.Vector3();
const ebeneAehren = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.9);
hero.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  strahl.setFromCamera(ndc, camera);
  if (!strahl.ray.intersectPlane(ebeneAehren, treffer) || treffer.distanceTo(camera.position) > 12) return;
  if (Math.hypot(treffer.x - spur[0].x, treffer.z - spur[0].y) < 0.08) {
    spur[0].w = Math.min(spur[0].w + 0.05, 1);
    return;
  }
  for (let i = SPUREN - 1; i > 0; i--) spur[i].copy(spur[i - 1]);
  spur[0].set(treffer.x, treffer.z, 0, 1);
});

/* ---------- Größe, Schleife ---------- */
function groesse() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', groesse);
groesse();

let sichtbar = true;
new IntersectionObserver(([e]) => { sichtbar = e.isIntersecting; }).observe(hero);

const uhr = new THREE.Clock();
let bilder = 0, messStart = 0, stufe = 0;
renderer.setAnimationLoop(() => {
  if (!sichtbar) { uhr.getDelta(); return; }
  const dt = Math.min(uhr.getDelta(), 0.05);
  zeit.value += dt * (ruhig ? 0.15 : 1);
  for (const q of spur) q.w *= Math.pow(0.45, dt); // Halme richten sich in ~2 s wieder auf
  renderer.render(scene, camera);

  // Zu langsam? Erst weniger Pixel, dann weniger Halme.
  bilder++;
  if (bilder === 30) messStart = performance.now(); // Shader-Kompilieren nicht mitzählen
  if (bilder === 120 && stufe < 2) {
    const fps = 90000 / (performance.now() - messStart);
    if (fps < 45) {
      if (stufe === 0) { pixel = 1; renderer.setPixelRatio(1); groesse(); }
      else geo.instanceCount = Math.floor(ANZAHL / 2);
      stufe++;
      bilder = 0;
    } else stufe = 2;
  }
});
hero.classList.add('bereit');
