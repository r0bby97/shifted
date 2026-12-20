// Weizenfeld im Abendlicht (three.js). Halme wiegen sich im Wind und weichen dem Zeiger aus.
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
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = ruhig ? ZIEL_BELICHTUNG : 0.12;

const ZIEL_BELICHTUNG = 1.0;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 900);
camera.position.set(0, 1.32, 3.2);
camera.lookAt(0, 1.75, -30); // Horizont im unteren Drittel, Himmel bleibt frei für den Text

const SONNE = new THREE.Vector3(0.38, 0.015, -1).normalize();
const sonne = { value: SONNE.clone() };
const zeit = { value: 0 };
const NEBEL = new THREE.Color(0.98, 0.63, 0.36);

/* ---------- gemeinsames GLSL ---------- */
const RAUSCHEN = /* glsl */`
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
`;

/* ---------- Himmel ---------- */
scene.add(new THREE.Mesh(
  new THREE.SphereGeometry(500, 48, 24),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uSonne: sonne },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: RAUSCHEN + /* glsl */`
      uniform vec3 uSonne; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        vec3 zenit = vec3(0.13, 0.26, 0.52), mitte = vec3(0.62, 0.70, 0.80), horiz = vec3(1.0, 0.60, 0.26);
        vec3 c = mix(horiz, mitte, smoothstep(0.0, 0.22, y));
        c = mix(c, zenit, smoothstep(0.10, 0.55, y));
        float s = max(dot(d, uSonne), 0.0);
        c += vec3(1.0, 0.45, 0.12) * pow(s, 6.0) * 0.35 * (1.0 - smoothstep(0.0, 0.4, y));
        c += vec3(1.0, 0.62, 0.26) * pow(s, 90.0) * 0.6;
        c += vec3(1.0, 0.80, 0.50) * smoothstep(0.99965, 0.99985, s) * 3.0;   // Sonnenscheibe
        c += vec3(1.0, 0.62, 0.30) * pow(s, 400.0) * 1.2;
        // Baumreihe am Horizont, im Dunst
        float w = atan(d.x, -d.z);
        float h = 0.006 + 0.010 * fbm(vec2(w * 9.0, 1.3)) + 0.004 * noise(vec2(w * 70.0, 4.0));
        float baum = 1.0 - smoothstep(h - 0.0015, h, y);
        vec3 dunst = mix(vec3(0.42, 0.30, 0.34), vec3(0.95, 0.55, 0.30), pow(s, 4.0));
        c = mix(c, dunst, baum * 0.85);
        if (y < 0.0) c = mix(dunst, vec3(0.45, 0.30, 0.18), smoothstep(0.0, -0.1, y));
        gl_FragColor = vec4(pow(max(c, 0.0), vec3(2.2)), 1.0); // Farben sind in sRGB gedacht
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
));

/* ---------- Boden und ferne Ährendecke ---------- */
const fernMat = (hoehe, farbe, nah, fern) => new THREE.ShaderMaterial({
  transparent: true,
  uniforms: { uSonne: sonne, uNebel: { value: NEBEL } },
  vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: RAUSCHEN + /* glsl */`
    uniform vec3 uSonne, uNebel; varying vec3 vW;
    void main(){
      vec3 v = normalize(vW - cameraPosition); float dist = length(vW - cameraPosition);
      float n = fbm(vW.xz * vec2(0.9, 2.5)) * 0.6 + noise(vW.xz * 18.0) * 0.4;
      vec3 c = vec3(${farbe}) * (0.65 + 0.7 * n);
      c += vec3(1.0, 0.62, 0.30) * pow(max(dot(v, uSonne), 0.0), 10.0) * 0.9 * n;
      c = mix(c, uNebel, 1.0 - exp(-dist * 0.03));
      gl_FragColor = vec4(pow(max(c, 0.0), vec3(2.2)), smoothstep(${nah.toFixed(1)}, ${fern.toFixed(1)}, dist));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const ebene = (y, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), mat); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); };
ebene(0, fernMat(0, '0.16, 0.11, 0.05', -1, 0));
ebene(0.86, fernMat(0.86, '0.62, 0.42, 0.18', 10, 26));

/* ---------- ein Halm als Geometrie (Höhe ≈ 1) ---------- */
function halmGeometrie() {
  const teile = [];
  const stiel = new THREE.CylinderGeometry(0.0035, 0.006, 0.80, 3, 6, true);
  stiel.translate(0, 0.40, 0);
  teile.push([stiel, 0]);

  const profil = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const r = 0.012 * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * t)), 0.6) * (0.55 + 0.45 * Math.pow(Math.abs(Math.sin(t * Math.PI * 9)), 0.6)); // Körnchen
    profil.push(new THREE.Vector2(Math.max(r, 0.002), 0.78 + t * 0.2));
  }
  const aehre = new THREE.LatheGeometry(profil, 8);
  aehre.scale(1, 1, 0.55); // Ähren sind flach
  teile.push([aehre, 1]);

  const m = new THREE.Matrix4();
  for (let i = 0; i < 16; i++) {
    const t = i / 16, laenge = 0.07 + 0.07 * t, seite = i % 2 ? 1 : -1;
    const granne = new THREE.PlaneGeometry(0.0018, laenge, 1, 2);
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

/* ---------- Feld verteilen ---------- */
const ANZAHL = klein ? 7000 : 18000;
const geo = halmGeometrie();
const ort = new Float32Array(ANZAHL * 3), zufall = new Float32Array(ANZAHL * 4);
for (let i = 0; i < ANZAHL; i++) {
  // Abstand log-gleichverteilt (1,1–30 m): vorne dicht, nach hinten stufenlos lichter, ohne Kante
  const d = 1.1 * Math.pow(30 / 1.1, Math.random());
  const breite = d * 0.85 + 0.6;
  ort[i * 3] = (Math.random() * 2 - 1) * breite;
  ort[i * 3 + 1] = camera.position.z - d;
  ort[i * 3 + 2] = 0.86 + Math.random() * 0.3; // Höhe
  zufall.set([Math.random() * Math.PI * 2, Math.random(), Math.random() * 2 - 1, Math.random() * 2 - 1], i * 4);
}
geo.setAttribute('iOrt', new THREE.InstancedBufferAttribute(ort, 3));
geo.setAttribute('iZufall', new THREE.InstancedBufferAttribute(zufall, 4));
geo.instanceCount = ANZAHL;

const SPUREN = 10;
const spur = Array.from({ length: SPUREN }, () => new THREE.Vector4(0, 0, -999, 0));
const halmMat = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uZeit: zeit, uSonne: sonne, uNebel: { value: NEBEL }, uSpur: { value: spur }, uWind: { value: new THREE.Vector2(0.75, -0.3) } },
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
      vec2 wp = fuss * 0.16 + uZeit * vec2(0.32, 0.10);
      float boe = noise(wp) * 0.65 + noise(wp * 2.3 + 7.0) * 0.35;
      vec2 aus = uWind * (boe - 0.32) * 0.42
               + vec2(sin(uZeit * 2.3 + iZufall.y * 40.0), cos(uZeit * 1.9 + iZufall.y * 25.0)) * 0.012
               + iZufall.zw * 0.07;

      // Zeiger: Halme werden weggedrückt, die Spur klingt langsam ab
      for (int i = 0; i < ${SPUREN}; i++){
        vec4 q = uSpur[i];
        vec2 d = fuss - q.xy; float l = length(d) + 1e-4;
        aus += d / l * exp(-l * l / 0.45) * q.w * 0.9;
      }
      float L = length(aus); if (L > 1.0) aus *= 1.0 / L;

      vec3 w = vec3(fuss.x, 0.0, fuss.y) + p;
      w.xz += aus * biege * iOrt.z;
      w.y  -= dot(aus, aus) * biege * 0.42 * iOrt.z;
      n.xz -= aus * 0.6 * step(0.5, teil);

      vW = w; vN = n; vH = h; vTeil = teil; vZ = iZufall.y;
      float dist = length(w - cameraPosition);
      vNebel = 1.0 - exp(-dist * 0.03);
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uSonne, uNebel;
    varying float vH, vTeil, vNebel, vZ; varying vec3 vN, vW, vLokal;
    void main(){
      vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
      vec3 V = normalize(cameraPosition - vW);
      vec3 stiel = mix(vec3(0.20, 0.15, 0.06), vec3(0.62, 0.47, 0.21), smoothstep(0.05, 0.75, vH));
      vec3 aehre = mix(vec3(0.66, 0.47, 0.20), vec3(0.80, 0.62, 0.30), vZ);
      // Körnchen: versetzte Reihen, dunkle Fugen dazwischen
      float t = (vLokal.y - 0.78) / 0.2, seite = step(0.0, vLokal.x);
      float korn = pow(abs(sin(t * 28.27 - abs(vLokal.x) * 90.0 + seite * 1.57)), 0.5);
      aehre *= mix(0.62, 1.04, korn);
      vec3 alb = vTeil < 0.5 ? stiel : (vTeil < 1.5 ? aehre : vec3(0.86, 0.68, 0.38));
      vec3 licht = vec3(1.0, 0.70, 0.40);
      float diffus = max(dot(N, uSonne) * 0.5 + 0.5, 0.0);
      float gegen = pow(max(dot(-V, uSonne), 0.0), 5.0);           // wir schauen in die Sonne
      float rand = pow(1.0 - abs(dot(N, V)), 2.5) * gegen;          // leuchtende Kanten
      vec3 c = alb * (vec3(0.36, 0.38, 0.50) * 0.65 + licht * diffus * 0.5)
             + alb * licht * gegen * (vTeil > 0.5 ? 1.6 : 0.8)
             + licht * rand * (vTeil > 1.5 ? 2.2 : 1.1);
      c *= mix(0.25, 1.0, smoothstep(0.0, 0.7, vH));                // unten im Feld ist es dunkel
      c = mix(c, uNebel, vNebel);
      gl_FragColor = vec4(pow(max(c, 0.0), vec3(2.2)), 1.0); // Farben sind in sRGB gedacht
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
const feld = new THREE.Mesh(geo, halmMat);
feld.frustumCulled = false;
scene.add(feld);

/* ---------- Zeiger ---------- */
const strahl = new THREE.Raycaster(), ndc = new THREE.Vector2(), treffer = new THREE.Vector3();
const ebeneAehren = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.9);
let letzter = null;
hero.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  strahl.setFromCamera(ndc, camera);
  if (!strahl.ray.intersectPlane(ebeneAehren, treffer) || treffer.distanceTo(camera.position) > 16) return;
  if (letzter && Math.hypot(treffer.x - letzter.x, treffer.z - letzter.y) < 0.08) {
    spur[0].w = Math.min(spur[0].w + 0.05, 1);
    return;
  }
  for (let i = SPUREN - 1; i > 0; i--) spur[i].copy(spur[i - 1]);
  spur[0].set(treffer.x, treffer.z, 0, 1);
  letzter = spur[0];
});

/* ---------- Größe, Schleife, Einblenden ---------- */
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
let bilder = 0, messStart = performance.now(), reduziert = false;
renderer.setAnimationLoop(() => {
  if (!sichtbar) return;
  const dt = Math.min(uhr.getDelta(), 0.05), t = uhr.elapsedTime;
  zeit.value += dt * (ruhig ? 0.15 : 1);
  for (const q of spur) q.w *= Math.pow(0.45, dt); // Halme richten sich in ~2 s wieder auf

  if (!ruhig && t < 4) { // Abendlicht blendet ein, die Sonne sinkt ein Stück
    const k = 1 - Math.pow(1 - Math.min(t / 3.2, 1), 3);
    renderer.toneMappingExposure = 0.12 + (ZIEL_BELICHTUNG - 0.12) * k;
    sonne.value.set(0.38, 0.06 - 0.045 * k, -1).normalize();
  }
  renderer.render(scene, camera);

  // Zu langsam? Dann halb so viele Halme.
  bilder++;
  if (bilder === 30) messStart = performance.now(); // die ersten Bilder (Shader kompilieren) nicht mitzählen
  if (!reduziert && bilder === 120) {
    const fps = 90000 / (performance.now() - messStart);
    if (fps < 38) { geo.instanceCount = Math.floor(ANZAHL / 2); reduziert = true; }
  }
});
hero.classList.add('bereit');
