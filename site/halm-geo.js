// Geometrie eines reifen Weizenhalms, nach echter Anatomie. Maße in cm, Halmfuß bei y = 0.
// Ähre: 21 Ährchen abwechselnd links/rechts an der Spindel, je 2 Hüllspelzen + 3 Blütchen (Deckspelzen) mit Grannen.
// Halm und Spindel sind ein durchgehendes Rohr, das sich zur Ähre hin stufenlos verjüngt.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const zufall = (a, b) => a + Math.random() * (b - a);

// Spelze: bootförmige Schale, außen gewölbt mit Kiel, innen flach, spitz zulaufend
function spelze(L, W, D, kiel, spitz, rund, laengs) {
  const g = new THREE.SphereGeometry(1, rund, laengs);
  const p = g.attributes.position, farbe = [];
  const tonung = zufall(0.9, 1.04);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), t = (p.getY(i) + 1) / 2;
    const w = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.72) * (1 - spitz * Math.pow(t, 2.5));
    const a = Math.atan2(z, x), rippe = 1 + 0.018 * Math.sin(a * 18);
    const nx = x * W * w * rippe;
    let nz = z * D * w * rippe;
    if (nz > 0) nz *= 0.28;                                                      // Innenseite flach
    else nz -= kiel * D * w * Math.pow(Math.max(0, 1 - Math.abs(x) * 2.6), 3);   // Kiel auf dem Rücken
    p.setXYZ(i, nx, t * L, nz);
    const f = tonung * (0.42 + 0.68 * Math.pow(t, 0.55)) * (nz < 0 ? 1 : 0.7);   // unten im Ährchen verschattet, Spitze heller
    farbe.push(f, f * 0.985, f * 0.95);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(farbe, 3));
  g.computeVertexNormals();
  return g;
}

// Röhre mit veränderlichem Radius entlang einer Kurve (Granne, Halm, Spindel); r: Zahl oder Funktion von t
export function roehre(kurve, segmente, r0, r1, rund = 6, farbe = [1, 1, 1]) {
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

/**
 * detail: 1 = Studie (sehr fein), ~0.35 für Halme im Feld
 * hoehe: Halmlänge bis zur Ähre in cm; nicken: wie weit sich die Ähre überneigt (0 = gerade)
 * blatt: trockenes Fahnenblatt am Knoten
 * Rückgabe: { spelze, granne, halm, blatt? } als zusammengeführte Geometrien
 */
export function baueHalm({ detail = 1, hoehe = 46, nicken = 0.12, blatt = true } = {}) {
  const rund = Math.max(5, Math.round(22 * detail)), laengs = Math.max(6, Math.round(30 * detail));
  const teile = { spelze: [], granne: [], halm: [], blatt: [] }; // Ähren-Koordinaten: Spindel entlang +y
  const Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
  const N = 21, AEHRE = zufall(7.8, 9.2);
  const spindel = [];

  for (let i = 0; i < N; i++) {
    const s = i % 2 ? 1 : -1, u = i / (N - 1);
    const k = (0.74 + 0.26 * Math.pow(Math.sin(Math.PI * (0.12 + 0.8 * u)), 0.5)) * zufall(0.96, 1.04); // unten und oben etwas kleiner
    const y = 0.02 + u * (AEHRE - 1.2);
    spindel.push(new THREE.Vector3(i < 2 ? 0 : s * 0.018, y + 0.25, 0)); // leichtes Zickzack, unten gerade aus dem Halm
    const basis = new THREE.Matrix4().compose(
      V.set(s * 0.06 + zufall(-0.015, 0.015), y + zufall(-0.04, 0.04), zufall(-0.04, 0.04)),
      Q.setFromEuler(E.set(zufall(-0.12, 0.12), zufall(-0.25, 0.25), -s * zufall(0.2, 0.36) * (0.55 + 0.45 * Math.min(1, u * 4)))), S);

    const glieder = [ // Hüllspelzen außen, dann die drei Blütchen
      { z: -0.34, dreh: -0.3, L: 0.85, W: 0.26, D: 0.24, kiel: 0.5, granne: 0 },
      { z: 0.34, dreh: 0.3, L: 0.85, W: 0.26, D: 0.24, kiel: 0.5, granne: 0 },
      { z: -0.19, dreh: -0.17, L: 1.05, W: 0.29, D: 0.33, kiel: 0.22, granne: zufall(6, 8) },
      { z: 0.19, dreh: 0.17, L: 1.05, W: 0.29, D: 0.33, kiel: 0.22, granne: zufall(6, 8) },
      { z: 0, dreh: 0, L: 0.95, W: 0.27, D: 0.3, kiel: 0.2, granne: i > 2 ? zufall(4, 6) : 0 },
    ];
    for (const b of glieder) {
      const L = b.L * k * zufall(0.92, 1.06);
      const lokal = new THREE.Matrix4().compose(V.set(-s * 0.03, 0, b.z * k),
        Q.setFromEuler(E.set(b.dreh + zufall(-0.08, 0.08), (s > 0 ? -Math.PI / 2 : Math.PI / 2) + zufall(-0.15, 0.15), zufall(-0.06, 0.06), 'XYZ')), S);
      const welt = basis.clone().multiply(lokal);
      teile.spelze.push(spelze(L, b.W * k, b.D * k, b.kiel, 0.35, rund, laengs).applyMatrix4(welt));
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
        teile.granne.push(roehre(kurve, Math.max(6, Math.round(24 * detail)), 0.024, 0.003, detail < 0.6 ? 3 : 4, [f, f, f]));
      }
    }
  }

  // Halm: vom Fuß gerade hoch, oben neigt er sich (reifer Weizen nickt)
  const kippW = Math.random() * Math.PI * 2, kipp = new THREE.Vector3(Math.cos(kippW), 0, Math.sin(kippW));
  const punkt = (t, aus) => new THREE.Vector3(0, t * hoehe, 0).addScaledVector(kipp, aus);
  const halmKurve = new THREE.CatmullRomCurve3([
    punkt(0, 0), punkt(0.35, hoehe * 0.012), punkt(0.65, hoehe * 0.03 + nicken * hoehe * 0.05),
    punkt(0.88, hoehe * 0.04 + nicken * hoehe * 0.16), punkt(1, hoehe * 0.04 + nicken * hoehe * 0.3).add(new THREE.Vector3(0, -nicken * hoehe * 0.05, 0)),
  ]);
  const ohrMatrix = new THREE.Matrix4().compose(halmKurve.points.at(-1),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), halmKurve.getTangentAt(1)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), zufall(0, 6.28))), S);
  {
    const LAENGE = halmKurve.getLength();
    const ganz = new THREE.CatmullRomCurve3([...halmKurve.points, ...spindel.map(p => p.clone().applyMatrix4(ohrMatrix))], false, 'centripetal');
    const GESAMT = ganz.getLength();
    teile.halm.push(roehre(ganz, Math.max(40, Math.round(320 * detail)), t => {
      const d = t * GESAMT;
      if (d <= LAENGE) return 0.19 - 0.06 * (d / LAENGE) - 0.045 * Math.exp(-(LAENGE - d) / 1.2);
      return 0.085 - 0.045 * (d - LAENGE) / (GESAMT - LAENGE);
    }, 0, Math.max(5, Math.round(16 * detail)), [0.95, 0.92, 0.85]));
  }

  const KNOTEN = 0.42;
  if (blatt) {
    const m = halmKurve.getPointAt(KNOTEN), t = halmKurve.getTangentAt(KNOTEN);
    const knoten = new THREE.CylinderGeometry(0.205, 0.215, 0.7, Math.max(6, Math.round(18 * detail)), 1);
    const f = []; for (let i = 0; i < knoten.attributes.position.count; i++) f.push(0.72, 0.62, 0.45);
    knoten.setAttribute('color', new THREE.Float32BufferAttribute(f, 3));
    knoten.applyQuaternion(Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t)).translate(m.x, m.y, m.z);
    teile.halm.push(knoten);

    // Fahnenblatt: schmal, längs gefaltet, trocken eingerollt und hängend
    const seg = Math.max(16, Math.round(70 * detail)), quer = detail < 0.6 ? 4 : 8, pos = [], farbe = [], idx = [], uv = [];
    const r = new THREE.Matrix4().makeRotationY(zufall(0, 6.28));
    const off = (x, y, z) => m.clone().add(new THREE.Vector3(x, y, z).applyMatrix4(r));
    const lang = zufall(0.7, 1.1);
    const blattKurve = new THREE.CatmullRomCurve3([
      m.clone(), off(1.2 * lang, 3.5 * lang, 0.6), off(5 * lang, 6.5 * lang, 2.4), off(10 * lang, 5.5 * lang, 4.2),
      off(14 * lang, 1.5 * lang, 5.4), off(16 * lang, -2.5 * lang, 5.6),
    ]);
    const oben = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i <= seg; i++) {
      const tt = i / seg, c = blattKurve.getPointAt(tt), T = blattKurve.getTangentAt(tt);
      const breite = 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + tt * 0.95)), 0.6) * (1 - 0.15 * tt);
      const dreh = tt * 2.2 + 0.3 * Math.sin(tt * 9);
      const seite = new THREE.Vector3().crossVectors(T, oben).normalize().applyAxisAngle(T, dreh);
      const normal = new THREE.Vector3().crossVectors(seite, T).normalize();
      for (let j = 0; j <= quer; j++) {
        const q = j / quer * 2 - 1, rollen = 0.25 + 0.5 * tt; // trockenes Blatt rollt sich zum Ende hin ein
        const p = c.clone().addScaledVector(seite, q * breite).addScaledVector(normal, (Math.abs(q) * 0.12 + q * q * rollen) * breite);
        pos.push(p.x, p.y, p.z); uv.push(j / quer, tt);
        const ff = (0.84 + 0.12 * Math.random()) * (1 - 0.25 * Math.pow(tt, 3)) * (j === (quer / 2 | 0) ? 0.9 : 1);
        farbe.push(ff, ff * 0.97, ff * 0.9);
      }
    }
    for (let i = 0; i < seg; i++) for (let j = 0; j < quer; j++) {
      const a = i * (quer + 1) + j, b = a + quer + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(farbe, 3));
    g.computeVertexNormals();
    teile.blatt.push(g);
  }

  const aus = {};
  for (const [name, liste] of Object.entries(teile)) {
    if (!liste.length) continue;
    const geo = mergeGeometries(liste, false);
    if (name === 'spelze' || name === 'granne') geo.applyMatrix4(ohrMatrix); // Ähre auf die Halmspitze setzen
    aus[name] = geo;
  }
  aus.oben = halmKurve.points.at(-1).clone(); // Ährenansatz, für die Kamera der Studie
  return aus;
}
