// Studie: eine einzelne reife Weizenähre, so nah an der Natur wie möglich.
// Maße in cm. Ähre ~8,5 cm, 19 Ährchen abwechselnd links/rechts der Spindel,
// je Ährchen 2 Hüllspelzen + 3 Blütchen (Deckspelzen) mit Grannen, darunter Halm mit Knoten und trockenem Fahnenblatt.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { baueHalm } from './halm-geo.js';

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

/* ---------- Halm (Geometrie aus halm-geo.js) ---------- */
const teile = baueHalm({ detail: 1, hoehe: -FUSS, nicken: 0.04 });
for (const k of ['spelze', 'granne', 'halm', 'blatt']) teile[k].translate(0, FUSS, 0); // Ähre bei y = 0, wie in der Kamera eingestellt
controls.target.set(teile.oben.x, teile.oben.y + FUSS + 4.2, teile.oben.z);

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
for (const name of ['spelze', 'granne', 'halm', 'blatt']) {
  const geo = teile[name];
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
