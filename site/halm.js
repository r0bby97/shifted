// Studie: eine einzelne reife Weizenähre, so nah an der Natur wie möglich.
// Maße in cm. Ähre ~8,5 cm, 19 Ährchen abwechselnd links/rechts der Spindel,
// je Ährchen 2 Hüllspelzen + 3 Blütchen (Deckspelzen) mit Grannen, darunter Halm mit Knoten und trockenem Fahnenblatt.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const canvas = document.getElementById('bild');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 500);
camera.position.set(7, 6.5, 17);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 4.2, 0);
controls.enableDamping = true;
controls.minDistance = 8;
controls.maxDistance = 70;

/* ---------- Licht: Himmel als Umgebung, Sonne seitlich von hinten ---------- */
const SONNE = new THREE.Vector3(-0.9, 0.5, 0.12).normalize(); // vorne links oben, wirft Schatten der Grannen auf die Ähre
{
  const sky = new Sky();
  sky.scale.setScalar(1000);
  sky.material.uniforms.turbidity.value = 3;
  sky.material.uniforms.rayleigh.value = 1.2;
  sky.material.uniforms.mieCoefficient.value = 0.004;
  sky.material.uniforms.mieDirectionalG.value = 0.8;
  sky.material.uniforms.sunPosition.value.copy(SONNE);
  const s = new THREE.Scene(); s.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(s, 0.02).texture;
}
const sonne = new THREE.DirectionalLight(0xfff0d8, 4.2);
sonne.position.copy(SONNE).multiplyScalar(40);
sonne.target.position.set(0, 2, 0);
sonne.castShadow = true;
sonne.shadow.mapSize.set(2048, 2048);
Object.assign(sonne.shadow.camera, { left: -9, right: 9, top: 16, bottom: -8, near: 1, far: 90 });
sonne.shadow.bias = -0.0004;
sonne.shadow.normalBias = 0.015;
sonne.shadow.radius = 3;
scene.add(sonne, sonne.target);
const kante = new THREE.DirectionalLight(0xffe2b0, 2.2); // Gegenlicht von hinten rechts für leuchtende Ränder
kante.position.set(12, 8, -18);
scene.add(kante);

// Hintergrund wie bei einem Makrofoto: Himmel oben, unscharfes Feld unten
{
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768;
  const g = c.getContext('2d'), v = g.createLinearGradient(0, 0, 0, 768);
  [[0, '#5e93cf'], [0.4, '#8db6e0'], [0.58, '#c4d6e2'], [0.66, '#cdb37a'], [0.8, '#a67a33'], [1, '#5f421a']].forEach(([o, f]) => v.addColorStop(o, f));
  g.fillStyle = v; g.fillRect(0, 0, 1024, 768);
  // unscharfe Ähren und Halme im Hintergrund, wie bei offener Blende
  g.filter = 'blur(14px)';
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * 1024, y = 470 + Math.random() * 330, r = 6 + Math.random() * 26;
    g.fillStyle = `hsla(${36 + Math.random() * 10}, ${45 + Math.random() * 25}%, ${30 + Math.random() * 45}%, ${0.25 + Math.random() * 0.4})`;
    g.beginPath(); g.ellipse(x, y, r * 0.6, r * 1.4, (Math.random() - 0.5) * 0.6, 0, Math.PI * 2); g.fill();
  }
  g.filter = 'blur(22px)';
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `hsla(40, 60%, ${60 + Math.random() * 25}%, ${0.15 + Math.random() * 0.25})`;
    g.fillRect(Math.random() * 1024, 430 + Math.random() * 120, 6 + Math.random() * 10, 250);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  scene.background = t;
}

/* ---------- feine Längsadern als Bump-Textur ---------- */
function adern(drehen) {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n);
  const spalte = Array.from({ length: n }, (_, x) => 0.5 + 0.28 * Math.sin(x / n * Math.PI * 2 * 22) + 0.12 * Math.sin(x / n * Math.PI * 2 * 61 + 1.3) + 0.1 * (Math.random() - 0.5));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = Math.max(0, Math.min(1, spalte[x] + 0.06 * (Math.random() - 0.5))) * 255, i = (y * n + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (drehen) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; }
  return t;
}

/* ---------- Wind: alles biegt sich vom Halmfuß aus ---------- */
const wind = { value: new THREE.Vector2() };
const FUSS = -46, HOEHE = 62;
function mitWind(m) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind;
    s.vertexShader = 'uniform vec2 uWind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float hh = clamp((transformed.y - (${FUSS.toFixed(1)})) / ${HOEHE.toFixed(1)}, 0.0, 1.0);
      transformed.xz += uWind * hh * hh;`);
  };
  return m;
}

/* ---------- Bausteine ---------- */
const zufall = (a, b) => a + Math.random() * (b - a);

// Spelze: bootförmige Schale, außen gewölbt mit Kiel, innen flach, spitz zulaufend
function spelze(L, W, D, kiel, spitz) {
  const g = new THREE.SphereGeometry(1, 22, 30);
  const p = g.attributes.position, farbe = [];
  const tonung = zufall(0.9, 1.04);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), t = (p.getY(i) + 1) / 2;
    let w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.72) * (1 - spitz * Math.pow(t, 2.5));
    const a = Math.atan2(z, x), rippe = 1 + 0.018 * Math.sin(a * 18);
    let nx = x * W * w * rippe, nz = z * D * w * rippe;
    if (nz > 0) nz *= 0.28;                                         // Innenseite flach
    else nz -= kiel * D * w * Math.pow(Math.max(0, 1 - Math.abs(x) * 2.6), 3); // Kiel auf dem Rücken
    p.setXYZ(i, nx, t * L, nz);
    const f = tonung * (0.42 + 0.68 * Math.pow(t, 0.55)) * (nz < 0 ? 1 : 0.7); // unten im Ährchen verschattet // Spitze heller, innen dunkler
    farbe.push(f, f * 0.985, f * 0.95);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(farbe, 3));
  g.computeVertexNormals();
  return g;
}

// Röhre mit sich verjüngendem Radius entlang einer Kurve (Granne, Halm, Spindel)
function roehre(kurve, segmente, r0, r1, rund = 6, farbe = [1, 1, 1]) {
  const g = new THREE.TubeGeometry(kurve, segmente, 1, rund, false);
  const p = g.attributes.position, f = [];
  for (let i = 0; i <= segmente; i++) {
    const t = i / segmente, m = kurve.getPointAt(t), r = typeof r0 === 'function' ? r0(t) : r0 + (r1 - r0) * t;
    for (let j = 0; j <= rund; j++) {
      const k = i * (rund + 1) + j;
      p.setXYZ(k, m.x + (p.getX(k) - m.x) * r, m.y + (p.getY(k) - m.y) * r, m.z + (p.getZ(k) - m.z) * r);
      f.push(...farbe);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(f, 3));
  g.computeVertexNormals();
  return g;
}

/* ---------- Ähre ---------- */
const teile = { spelze: [], granne: [], halm: [], blatt: [] }; // Ähren-Koordinaten: Spindel entlang +y, Ährchen links/rechts in x
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
const N = 21, AEHRE = 8.6;
const spindel = [];

for (let i = 0; i < N; i++) {
  const s = i % 2 ? 1 : -1, u = i / (N - 1);
  const k = (0.74 + 0.26 * Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * u)), 0.5)) * zufall(0.96, 1.04); // unten und oben etwas kleiner
  const y = 0.02 + u * (AEHRE - 1.2);
  spindel.push(new THREE.Vector3(i < 2 ? 0 : s * 0.018, y + 0.25, 0)); // leichtes Zickzack, unten gerade aus dem Halm
  const basis = new THREE.Matrix4().compose(V.set(s * 0.06 + zufall(-0.015, 0.015), y + zufall(-0.04, 0.04), zufall(-0.04, 0.04)), Q.setFromEuler(E.set(zufall(-0.12, 0.12), zufall(-0.25, 0.25), -s * zufall(0.2, 0.36) * (0.55 + 0.45 * Math.min(1, u * 4)))), S.set(1, 1, 1));

  // Hüllspelzen außen, dann die drei Blütchen
  const glieder = [
    { z: -0.34, dreh: -0.3, L: 0.85, W: 0.26, D: 0.24, kiel: 0.5, granne: 0 },
    { z: 0.34, dreh: 0.3, L: 0.85, W: 0.26, D: 0.24, kiel: 0.5, granne: 0 },
    { z: -0.19, dreh: -0.17, L: 1.05, W: 0.29, D: 0.33, kiel: 0.22, granne: zufall(6, 8) },
    { z: 0.19, dreh: 0.17, L: 1.05, W: 0.29, D: 0.33, kiel: 0.22, granne: zufall(6, 8) },
    { z: 0, dreh: 0, L: 0.95, W: 0.27, D: 0.3, kiel: 0.2, granne: i > 2 ? zufall(4, 6) : 0 },
  ];
  for (const b of glieder) {
    const L = b.L * k * zufall(0.92, 1.06);
    const lokal = new THREE.Matrix4().compose(V.set(-s * 0.03, 0, b.z * k), Q.setFromEuler(E.set(b.dreh + zufall(-0.08, 0.08), (s > 0 ? -Math.PI / 2 : Math.PI / 2) + zufall(-0.15, 0.15), zufall(-0.06, 0.06), 'XYZ')), S.set(1, 1, 1));
    const welt = basis.clone().multiply(lokal);
    teile.spelze.push(spelze(L, b.W * k, b.D * k, b.kiel, 0.35).applyMatrix4(welt));
    if (b.granne) {
      // Granne aus der Spitze der Deckspelze, nach außen und oben, leicht gebogen
      const start = new THREE.Vector3(0, L * 0.97, 0).applyMatrix4(welt);
      const richtung = new THREE.Vector3(0, 1, 0).transformDirection(welt);
      richtung.x += s * 0.06; richtung.z += b.z * 0.25; richtung.normalize();
      const l = b.granne * (0.75 + 0.25 * Math.sin(Math.PI * u));
      const seit = new THREE.Vector3(zufall(-0.6, 0.6), -zufall(0.1, 0.6), zufall(-0.6, 0.6));
      const kurve = new THREE.CatmullRomCurve3([
        start,
        start.clone().addScaledVector(richtung, l * 0.35),
        start.clone().addScaledVector(richtung, l * 0.7).addScaledVector(seit, l * 0.04),
        start.clone().addScaledVector(richtung, l).addScaledVector(seit, l * 0.12),
      ]);
      const f = zufall(0.72, 1.05);
      teile.granne.push(roehre(kurve, 24, 0.024, 0.003, 4, [f, f, f]));
    }
  }
}
// Spindel (Rhachis) im Zickzack, und der Ährenhals darunter

/* ---------- Halm, Knoten, Fahnenblatt ---------- */
// Der Halm endet in der Ähre; die Ähre nickt leicht, wie reifer Weizen
const halmKurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, FUSS, 0), new THREE.Vector3(0.5, -30, 0.2), new THREE.Vector3(0.7, -16, 0.1),
  new THREE.Vector3(0.45, -6, 0), new THREE.Vector3(0, 0, 0),
]);
// Halm und Spindel sind ein Stück: der Halm verjüngt sich stufenlos und läuft als Spindel durch die Ähre
const ohrMatrix = new THREE.Matrix4().compose(new THREE.Vector3(), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), halmKurve.getTangentAt(1)), new THREE.Vector3(1, 1, 1));
{
  const LAENGE = halmKurve.getLength();
  const ganz = new THREE.CatmullRomCurve3([...halmKurve.points, ...spindel.map(p => p.clone().applyMatrix4(ohrMatrix))], false, 'centripetal');
  const GESAMT = ganz.getLength();
  teile.halm.push(roehre(ganz, 320, t => {
    const d = t * GESAMT;
    if (d <= LAENGE) return 0.19 - 0.06 * (d / LAENGE) - 0.045 * Math.exp(-(LAENGE - d) / 1.2);
    return 0.085 - 0.045 * (d - LAENGE) / (GESAMT - LAENGE);
  }, 0, 16, [0.95, 0.92, 0.85]));
}
const KNOTEN = 0.42; // Anteil entlang des Halms
{
  const m = halmKurve.getPointAt(KNOTEN), t = halmKurve.getTangentAt(KNOTEN);
  const knoten = new THREE.CylinderGeometry(0.205, 0.215, 0.7, 18, 1);
  const f = []; for (let i = 0; i < knoten.attributes.position.count; i++) f.push(0.72, 0.62, 0.45);
  knoten.setAttribute('color', new THREE.Float32BufferAttribute(f, 3));
  knoten.applyQuaternion(Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t)).translate(m.x, m.y, m.z);
  teile.halm.push(knoten);

  // Fahnenblatt: schmal, längs gefaltet, trocken eingerollt und hängend
  const L = 22, seg = 70, quer = 9, pos = [], farbe = [], idx = [], uv = [];
  const blattKurve = new THREE.CatmullRomCurve3([
    m.clone(), m.clone().add(new THREE.Vector3(1.2, 3.5, 0.6)), m.clone().add(new THREE.Vector3(5, 6.5, 2.4)),
    m.clone().add(new THREE.Vector3(10, 5.5, 4.2)), m.clone().add(new THREE.Vector3(14, 1.5, 5.4)), m.clone().add(new THREE.Vector3(16, -2.5, 5.6)),
  ]);
  const oben = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = blattKurve.getPointAt(t), T = blattKurve.getTangentAt(t);
    const breite = 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.95)), 0.6) * (1 - 0.15 * t);
    const dreh = t * 2.2 + 0.3 * Math.sin(t * 9);
    const seite = new THREE.Vector3().crossVectors(T, oben).normalize().applyAxisAngle(T, dreh);
    const normal = new THREE.Vector3().crossVectors(seite, T).normalize();
    for (let j = 0; j <= quer; j++) {
      const q = j / quer * 2 - 1;
      const rollen = 0.25 + 0.5 * t;            // trockenes Blatt rollt sich zum Ende hin ein
      const p = c.clone().addScaledVector(seite, q * breite).addScaledVector(normal, (Math.abs(q) * 0.12 + q * q * rollen) * breite);
      pos.push(p.x, p.y, p.z); uv.push(j / quer, t);
      const f = (0.84 + 0.12 * Math.random()) * (1 - 0.25 * Math.pow(t, 3)) * (j === quer / 2 | 0 ? 0.9 : 1);
      farbe.push(f, f * 0.97, f * 0.9);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < quer; j++) {
    const a = i * (quer + 1) + j, b = a + quer + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const blatt = new THREE.BufferGeometry();
  blatt.setIndex(idx);
  blatt.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  blatt.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  blatt.setAttribute('color', new THREE.Float32BufferAttribute(farbe, 3));
  blatt.computeVertexNormals();
  teile.blatt.push(blatt);
}

/* ---------- Materialien ---------- */
const aderSpelze = adern(false), aderLang = adern(true);
const gold = new THREE.Color('#b9893a');
const mats = {
  spelze: new THREE.MeshPhysicalMaterial({ color: gold, vertexColors: true, roughness: 0.6, bumpMap: aderSpelze, bumpScale: 0.8,
    sheen: 0.35, sheenColor: new THREE.Color('#fff1cf'), sheenRoughness: 0.45, transmission: 0.05, thickness: 0.25,
    attenuationColor: new THREE.Color('#e3a23e'), attenuationDistance: 0.4, side: THREE.DoubleSide }),
  granne: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#d4b26c'), vertexColors: true, roughness: 0.4,
    sheen: 0.5, sheenColor: new THREE.Color('#fff6dc'), sheenRoughness: 0.4 }),
  halm: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#cfa95e'), vertexColors: true, roughness: 0.32, clearcoat: 0.45,
    clearcoatRoughness: 0.35, bumpMap: aderLang, bumpScale: 0.2 }),
  blatt: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#cdb27e'), vertexColors: true, roughness: 0.72, bumpMap: aderLang,
    bumpScale: 1.4, sheen: 0.3, sheenColor: new THREE.Color('#fff3da'), side: THREE.DoubleSide, transmission: 0.08, thickness: 0.05 }),
};

for (const k of ['spelze', 'halm', 'blatt']) mats[k].envMapIntensity = 0.45;
mats.granne.envMapIntensity = 0.8; // Himmel nur als sanftes Fülllicht

const halmGruppe = new THREE.Group();
for (const [name, liste] of Object.entries(teile)) {
  const geo = mergeGeometries(liste, false);
  if (name === 'spelze' || name === 'granne') geo.applyMatrix4(ohrMatrix); // Ähre auf die Halmspitze setzen
  const mesh = new THREE.Mesh(geo, mitWind(mats[name]));
  mesh.castShadow = mesh.receiveShadow = true;
  const tiefe = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mesh.customDepthMaterial = mitWind(tiefe);
  halmGruppe.add(mesh);
}
scene.add(halmGruppe);

/* ---------- Schleife ---------- */
function groesse() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', groesse);
groesse();

const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const uhr = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = uhr.getElapsedTime() * (ruhig ? 0.2 : 1);
  wind.value.set(Math.sin(t * 0.8) * 0.5 + Math.sin(t * 2.1 + 1) * 0.12, Math.sin(t * 0.6 + 2) * 0.3);
  controls.update();
  renderer.render(scene, camera);
});
