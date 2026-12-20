// Weizenfeld im Abendlicht. Vorn echte 3D-Halme (aus halm-geo.js), dahinter Halmbüschel als Bildkarten,
// die beim Laden aus denselben 3D-Halmen gerendert werden, ganz hinten eine Ährendecke, Hügel und Himmel.
// Wind und Zeiger biegen alle Halme vom Fuß aus.
import * as THREE from 'three';
import { baueHalm } from './halm-geo.js';

const hero = document.querySelector('.hero');
const canvas = document.getElementById('feld');
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const klein = matchMedia('(max-width: 720px)').matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  hero.classList.add('ohne-webgl');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.05, 900);
camera.position.set(0, 1.08, 0);
camera.lookAt(0, 1.12, -8);

const SONNE = new THREE.Vector3(0.55, 0.04, -1).normalize(); // tief, rechts vorn: Gegenlicht, weg vom Text
const sonne = { value: SONNE };
const DUNST = new THREE.Color().setRGB(0.86, 0.70, 0.56, THREE.SRGBColorSpace);
const zeit = { value: 0 };
const SPUREN = 10;
const spur = Array.from({ length: SPUREN }, () => new THREE.Vector4(0, 0, 0, 0));
const sonneView = { value: new THREE.Vector3() };
const pfad = z => -1.1 - 0.045 * z + 0.25 * Math.sin(z * 0.18); // Fahrspur durchs Feld (z ist negativ)

/* ---------- GLSL ---------- */
const RAUSCHEN = /* glsl */`
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
  }
  float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * noise(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
`;
// Auslenkung eines Halms (in m) an der Spitze, abhängig von seinem Fußpunkt
const BIEGUNG = /* glsl */`
  uniform float uZeit; uniform vec4 uSpur[${SPUREN}];
  vec2 auslenkung(vec2 fuss, float zufall){
    vec2 wp = fuss * 0.32 + uZeit * vec2(0.42, 0.13);
    float boe = noise(wp) * 0.65 + noise(wp * 2.3 + 7.0) * 0.35;
    vec2 aus = vec2(0.9, -0.25) * (boe - 0.3) * 0.16
             + vec2(sin(uZeit * 1.7 + zufall * 40.0), cos(uZeit * 1.3 + zufall * 23.0)) * 0.008;
    for (int i = 0; i < ${SPUREN}; i++){
      vec4 q = uSpur[i];
      vec2 d = fuss - q.xy; float l = length(d) + 1e-4;
      aus += d / l * exp(-l * l / 0.10) * q.w * 0.32;
    }
    return aus;
  }
`;
const AUSGABE = /* glsl */`
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/* ---------- Himmel, Wolken, Hügel ---------- */
const himmelMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false,
  uniforms: { uSonne: sonne },
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: RAUSCHEN + /* glsl */`
    uniform vec3 uSonne; varying vec3 vDir;
    void main(){
      vec3 d = normalize(vDir); float y = d.y;
      float s = max(dot(d, uSonne), 0.0);
      float warm = pow(s, 2.0);
      vec3 c = mix(mix(vec3(0.86, 0.72, 0.62), vec3(1.0, 0.68, 0.40), warm), vec3(0.56, 0.63, 0.74), smoothstep(0.0, 0.12, y));
      c = mix(c, vec3(0.34, 0.47, 0.64), smoothstep(0.08, 0.32, y));
      c = mix(c, vec3(0.18, 0.29, 0.47), smoothstep(0.3, 0.85, y));
      c = mix(c, vec3(1.0, 0.66, 0.36), pow(s, 5.0) * 0.8 * (1.0 - smoothstep(0.0, 0.35, y)));
      // Wolkenbänder, unten von der Sonne angestrahlt
      if (y > 0.0){
        vec2 q = d.xz / (y + 0.06);
        float n = fbm(q * vec2(0.55, 1.6) + vec2(2.0, 5.0));
        float w = smoothstep(0.52, 0.78, n) * smoothstep(0.04, 0.14, y) * (1.0 - smoothstep(0.55, 0.95, y));
        vec3 wf = mix(vec3(0.36, 0.33, 0.42), vec3(0.98, 0.60, 0.40), clamp(pow(s, 3.0) * 0.9 + (1.0 - smoothstep(0.04, 0.25, y)) * 0.35, 0.0, 1.0));
        c = mix(c, wf, w * 0.88);
      }
      c += vec3(1.0, 0.72, 0.42) * pow(s, 120.0) * 1.0 + vec3(1.0, 0.62, 0.32) * pow(s, 18.0) * 0.18;
      c += vec3(1.0, 0.92, 0.75) * smoothstep(0.99975, 0.99988, s) * 6.0;           // Sonnenscheibe
      // ferne Hügel und eine Baumreihe, im Dunst
      float az = atan(d.x, -d.z);
      vec3 dunst = mix(vec3(0.66, 0.62, 0.62), vec3(1.0, 0.74, 0.50), pow(s, 3.0) * 0.9);
      float h1 = 0.012 + 0.04 * pow(fbm(vec2(az * 1.6, 1.0)), 1.6);
      float h2 = 0.008 + 0.012 * fbm(vec2(az * 4.0, 3.0)) + 0.008 * pow(noise(vec2(az * 45.0, 2.0)), 2.0) * step(0.5, noise(vec2(az * 5.0, 8.0)));
      if (y < h1) c = mix(dunst, vec3(0.42, 0.42, 0.48), 0.35 + 0.15 * (h1 - y) / h1);   // ferne Hügel, bläulich
      if (y < h2) c = mix(dunst, vec3(0.22, 0.22, 0.17), 0.55);                            // Baumreihe und Hecken
      if (y < 0.0) c = mix(dunst, vec3(0.70, 0.50, 0.26), 0.5);
      c = pow(c, vec3(2.2)); // Farben sind in sRGB gedacht
      ${AUSGABE}
    }`,
});
scene.add(new THREE.Mesh(new THREE.SphereGeometry(500, 48, 24), himmelMat));

/* ---------- Licht ---------- */
{
  const s = new THREE.Scene(); // Umgebungslicht aus demselben Himmel
  s.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), himmelMat));
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(s, 0.04).texture;
}
const sonnenLicht = new THREE.DirectionalLight(0xffd2a0, 3.0);
sonnenLicht.position.copy(SONNE).multiplyScalar(50);
scene.add(sonnenLicht);
const fuell = new THREE.DirectionalLight(0x9fb4d8, 0.35); // Himmelslicht von hinten oben
fuell.position.set(2, 6, 8);
scene.add(fuell);
scene.fog = new THREE.Fog(DUNST, 6, 70);

/* ---------- Boden und ferne Ährendecke ---------- */
function flaeche(y, farbe, hell, nah, fern) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), new THREE.ShaderMaterial({
    transparent: nah > 0,
    uniforms: { uSonne: sonne, uDunst: { value: DUNST } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: RAUSCHEN + /* glsl */`
      uniform vec3 uSonne, uDunst; varying vec3 vW;
      void main(){
        vec3 v = normalize(vW - cameraPosition); float dist = length(vW - cameraPosition);
        float n = fbm(vW.xz * vec2(1.2, 3.5)) * 0.6 + noise(vW.xz * vec2(9.0, 24.0)) * 0.4;
        vec3 c = pow(vec3(${farbe}), vec3(2.2)) * (0.5 + 0.8 * n);
        c += pow(vec3(1.0, 0.68, 0.38), vec3(2.2)) * pow(max(dot(v, uSonne), 0.0), 8.0) * ${hell} * n;
        float spur = 1.0 - smoothstep(0.25, 0.45, abs(vW.x - (-1.1 - 0.045 * vW.z + 0.25 * sin(vW.z * 0.18))));
        c *= 1.0 - spur * ${nah > 0 ? '0.35' : '0.0'};
        c = mix(c, uDunst, 1.0 - exp(-dist * 0.018));
        gl_FragColor = vec4(c, ${nah > 0 ? `smoothstep(${nah.toFixed(1)}, ${fern.toFixed(1)}, dist)` : '1.0'});
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.rotation.x = -Math.PI / 2; m.position.y = y;
  scene.add(m);
}
flaeche(0, '0.20, 0.13, 0.06', '0.4', 0, 0);
flaeche(0.8, '0.74, 0.52, 0.24', '2.2', 9, 17);

/* ---------- Halm-Materialien: Wind, Zeiger, Durchscheinen im Gegenlicht ---------- */
function feldMaterial(param, durch) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, envMapIntensity: 0.45, ...param });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uZeit: zeit, uSpur: { value: spur }, uSonneView: sonneView });
    s.vertexShader = 'varying float vHoehe;\n' + RAUSCHEN + BIEGUNG + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vHoehe = position.y / 95.0;
      #ifdef USE_INSTANCING
        mat3 imx = mat3(instanceMatrix); float sk = length(imx[0]);
        vec2 aus = auslenkung(vec2(instanceMatrix[3][0], instanceMatrix[3][2]), fract(instanceMatrix[3][0] * 13.7));
        vec3 dl = transpose(imx) * vec3(aus.x, 0.0, aus.y) / (sk * sk);   // Welt (m) -> Halm (cm)
        float hh = clamp(transformed.y / 95.0, 0.0, 1.2), bieg = hh * hh;
        transformed.xz += dl.xz * bieg;
        transformed.y -= dot(dl.xz, dl.xz) * bieg / 190.0;
      #endif`);
    s.fragmentShader = 'uniform vec3 uSonneView; varying float vHoehe;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight += diffuseColor.rgb * vec3(${durch}) * pow(max(dot(normalize(-vViewPosition), uSonneView), 0.0), 5.0);
      outgoingLight *= mix(0.18, 1.0, smoothstep(0.25, 0.85, vHoehe)); // tief im Feld kommt kaum Licht hin
      #include <opaque_fragment>`);
  };
  return m;
}
const mats = {
  spelze: feldMaterial({ color: new THREE.Color('#b9893a'), roughness: 0.6, sheen: 0.35, sheenColor: new THREE.Color('#fff1cf'), sheenRoughness: 0.45, side: THREE.DoubleSide }, '2.4, 1.5, 0.75'),
  granne: feldMaterial({ color: new THREE.Color('#d4b26c'), roughness: 0.4, sheen: 0.5, sheenColor: new THREE.Color('#fff6dc'), envMapIntensity: 0.8 }, '3.2, 2.1, 1.1'),
  halm: feldMaterial({ color: new THREE.Color('#cfa95e'), roughness: 0.32, clearcoat: 0.45, clearcoatRoughness: 0.35 }, '1.6, 1.1, 0.6'),
  blatt: feldMaterial({ color: new THREE.Color('#cdb27e'), roughness: 0.72, side: THREE.DoubleSide }, '1.4, 1.0, 0.6'),
};

/* ---------- Halmbüschel als Bildkarten rendern ---------- */
const VARIANTEN = 4, KW = 512, KH = 1024;
const atlas = new THREE.WebGLRenderTarget(KW * VARIANTEN, KH, { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
{
  const s = new THREE.Scene();
  s.environment = scene.environment;
  s.add(sonnenLicht.clone(), fuell.clone());
  const cam = new THREE.OrthographicCamera(-0.35, 0.35, 1.4, 0, -5, 5);
  cam.position.set(0, 0, 1); cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  sonneView.value.copy(SONNE).transformDirection(cam.matrixWorldInverse);
  renderer.setRenderTarget(atlas);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.setScissorTest(true);
  for (let v = 0; v < VARIANTEN; v++) {
    const gruppe = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const h = baueHalm({ detail: 0.22, hoehe: 68 + Math.random() * 24, nicken: 0.1 + Math.random() * 0.5, blatt: false });
      const g = new THREE.Group();
      for (const k of ['spelze', 'granne', 'halm', 'blatt']) if (h[k]) g.add(new THREE.Mesh(h[k], mats[k]));
      g.scale.setScalar(0.01);
      g.position.set((Math.random() - 0.5) * 0.36, 0, (Math.random() - 0.5) * 0.3);
      gruppe.add(g);
    }
    s.add(gruppe);
    renderer.setViewport(v * KW, 0, KW, KH);
    renderer.setScissor(v * KW, 0, KW, KH);
    renderer.render(s, cam);
    s.remove(gruppe);
    gruppe.traverse(o => o.geometry?.dispose());
  }
  renderer.setScissorTest(false);
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x000000, 1);
}

/* ---------- Bildkarten im mittleren Feld ---------- */
const imFrustum = (d, rand = 1.15) => (Math.random() * 2 - 1) * d * Math.tan(THREE.MathUtils.degToRad(46 / 2)) * Math.max(innerWidth / innerHeight, 0.6) * rand + 0.15;
{
  const ANZ = klein ? 3500 : 7000;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  const ort = [], art = [];
  for (let n = 0; n < ANZ;) {
    const d = 2.0 * Math.pow(30 / 2.0, Math.random()), z = -d, x = imFrustum(d);
    if (Math.abs(x - pfad(z)) < 0.3) continue;
    ort.push(x, z, 0.85 + Math.random() * 0.3, Math.random());
    art.push(Math.floor(Math.random() * VARIANTEN));
    n++;
  }
  geo.setAttribute('iOrt', new THREE.InstancedBufferAttribute(new Float32Array(ort), 4));
  geo.setAttribute('iVar', new THREE.InstancedBufferAttribute(new Float32Array(art), 1));
  geo.instanceCount = ANZ;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: atlas.texture }, uZeit: zeit, uSpur: { value: spur }, uDunst: { value: DUNST } },
    vertexShader: RAUSCHEN + BIEGUNG + /* glsl */`
      attribute vec4 iOrt; attribute float iVar;
      varying vec2 vUv; varying float vNebel;
      void main(){
        vec3 fuss = vec3(iOrt.x, 0.0, iOrt.y);
        vec3 zurKamera = cameraPosition - fuss;
        vec3 rechts = normalize(vec3(zurKamera.z, 0.0, -zurKamera.x));
        float g = iOrt.z;
        vec3 w = fuss + rechts * position.x * 0.7 * g + vec3(0.0, position.y * 1.4 * g, 0.0);
        vec2 aus = auslenkung(iOrt.xy, iOrt.w);
        float bieg = position.y * position.y;
        w.xz += aus * bieg; w.y -= dot(aus, aus) * bieg * 0.5;
        vUv = vec2((iVar + uv.x) / ${VARIANTEN.toFixed(1)}, uv.y);
        vNebel = smoothstep(6.0, 70.0, length(w - cameraPosition));
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uAtlas; uniform vec3 uDunst;
      varying vec2 vUv; varying float vNebel;
      void main(){
        vec4 t = texture2D(uAtlas, vUv);
        if (t.a < 0.08) discard;
        vec3 c = mix(t.rgb / t.a, uDunst, vNebel);
        gl_FragColor = vec4(c, smoothstep(0.08, 0.5, t.a));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  mat.alphaToCoverage = true;
  const karten = new THREE.Mesh(geo, mat);
  karten.frustumCulled = false;
  scene.add(karten);
}

/* ---------- echte Halme vorn ---------- */
const nahe = [];
{
  const VAR = klein ? 4 : 6, JE = klein ? 26 : 48;
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  for (let v = 0; v < VAR; v++) {
    const h = baueHalm({ detail: 0.32, hoehe: 70 + Math.random() * 22, nicken: 0.1 + Math.random() * 0.55, blatt: false });
    const meshes = ['spelze', 'granne', 'halm', 'blatt'].filter(k => h[k]).map(k => new THREE.InstancedMesh(h[k], mats[k], JE));
    for (let i = 0; i < JE; i++) {
      let x, z, d;
      do { d = 0.45 + Math.pow(Math.random(), 0.8) * 2.4; z = -d; x = imFrustum(d, 1.05); } while (Math.abs(x - pfad(z)) < 0.28);
      M.compose(P.set(x, 0, z), Q.setFromAxisAngle(Y, Math.random() * 6.28), S.setScalar(0.0095 + Math.random() * 0.002));
      for (const m of meshes) m.setMatrixAt(i, M);
    }
    for (const m of meshes) { m.frustumCulled = false; scene.add(m); nahe.push(m); }
  }
}

/* ---------- Zeiger ---------- */
const strahl = new THREE.Raycaster(), ndc = new THREE.Vector2(), treffer = new THREE.Vector3();
const ebeneAehren = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
hero.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  strahl.setFromCamera(ndc, camera);
  if (!strahl.ray.intersectPlane(ebeneAehren, treffer) || treffer.distanceTo(camera.position) > 14) return;
  if (Math.hypot(treffer.x - spur[0].x, treffer.z - spur[0].y) < 0.06) { spur[0].w = Math.min(spur[0].w + 0.05, 1); return; }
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
  sonneView.value.copy(SONNE).transformDirection(camera.matrixWorldInverse);
  renderer.render(scene, camera);

  // Zu langsam? Erst weniger Pixel, dann weniger Halme.
  bilder++;
  if (bilder === 30) messStart = performance.now();
  if (bilder === 120 && stufe < 2) {
    const fps = 90000 / (performance.now() - messStart);
    if (fps < 42) {
      if (stufe === 0) { renderer.setPixelRatio(1); groesse(); }
      else for (const m of nahe) m.count = Math.floor(m.count / 2);
      stufe++; bilder = 0;
    } else stufe = 2;
  }
});
hero.classList.add('bereit');
