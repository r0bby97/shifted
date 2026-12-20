// Echtes Weizenfeld-Video (Pexels, Kmeel.com) als WebGL-Textur.
// Wo der Zeiger durchfährt, werden die Halme im Bild zur Seite gedrückt und richten sich wieder auf.
// Ohne WebGL läuft einfach das Video.
{
  const hero = document.querySelector('.hero');
  const film = document.getElementById('film');
  const canvas = document.getElementById('feld');
  const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KANTE = 0.47;      // Oberkante der Ähren im Video (0 = oben, 1 = unten)
  const LOOP_BLENDE = 0.8; // s Überblendung am Schleifenende, damit kein Sprung sichtbar ist
  const SPUREN = 12;

  hero.classList.add('bereit');
  if (ruhig) film.pause();
  // Manche Einbettungen (z. B. die Claude-Vorschau) erlauben Videos nur als blob:-Adresse
  const alsBlob = () => fetch(film.getAttribute('src')).then(r => r.blob()).then(b => { film.src = URL.createObjectURL(b); if (!ruhig) film.play().catch(() => {}); });
  if (film.error) alsBlob(); else film.addEventListener('error', alsBlob, { once: true });
  const gl = canvas.getContext('webgl', { antialias: false });
  if (!gl) hero.classList.add('ohne-webgl'); else start();

  function start() {
    // Zweites Video, um eine halbe Länge versetzt: am Schleifenende blenden wir hinüber.
    const film2 = document.createElement('video');
    Object.assign(film2, { muted: true, loop: true, playsInline: true });
    film2.style.display = 'none';
    hero.appendChild(film2);
    const versetzen = () => {
      film2.src = film.currentSrc;
      film2.addEventListener('loadedmetadata', () => { film2.currentTime = film.duration / 2; if (!ruhig) film2.play().catch(() => {}); }, { once: true });
    };
    if (film.readyState >= 1) versetzen(); else film.addEventListener('loadedmetadata', versetzen, { once: true });

    const vs = `attribute vec2 p; varying vec2 uv; void main(){ uv = p * .5 + .5; uv.y = 1. - uv.y; gl_Position = vec4(p, 0, 1); }`;
    const fs = `precision highp float;
      varying vec2 uv;
      uniform sampler2D a, b;
      uniform float mischung, kante, seite;
      uniform vec2 skala;            // object-fit: cover
      uniform vec4 spur[${SPUREN}];  // x, y im Video, Stärke, Zugrichtung
      void main(){
        vec2 t = (uv - .5) * skala + .5;
        // Halme sind unten verwurzelt: oben an den Ähren biegen sie am meisten
        float tiefe = clamp((t.y - kante + .03) / (1. - kante), 0., 1.);
        float biege = smoothstep(0., .08, tiefe) * pow(1. - tiefe, .7);
        vec2 aus = vec2(0.);
        for (int i = 0; i < ${SPUREN}; i++){
          vec4 q = spur[i];
          vec2 d = (t - q.xy) * vec2(seite, 1.);
          float r = exp(-dot(d, d) / .010) * q.z;
          aus.x += sign(d.x) * r * .08;   // zur Seite drücken
          aus.x += q.w * r * .03;          // etwas in Zugrichtung mitnehmen
          aus.y -= r * .02;               // Ähren neigen sich
        }
        vec2 s = t - aus * biege;
        gl_FragColor = vec4(mix(texture2D(a, s).rgb, texture2D(b, s).rgb, mischung), 1.);
      }`;
    const sh = (typ, src) => { const s = gl.createShader(typ); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(prog, 0, 'p');
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const u = n => gl.getUniformLocation(prog, n);

    const tex = (einheit) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + einheit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    };
    const texA = tex(0), texB = tex(1);
    gl.uniform1i(u('a'), 0); gl.uniform1i(u('b'), 1);
    gl.uniform1f(u('kante'), KANTE);

    function skala() { // wie object-fit: cover
      const ba = canvas.clientWidth / canvas.clientHeight, va = (film.videoWidth || 16) / (film.videoHeight || 9);
      return ba > va ? [1, va / ba] : [ba / va, 1];
    }

    const spur = new Float32Array(SPUREN * 4);
    let letzt = null;
    hero.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect(), [sx, sy] = skala();
      const x = ((e.clientX - r.left) / r.width - .5) * sx + .5, y = ((e.clientY - r.top) / r.height - .5) * sy + .5;
      if (y < KANTE - .05) { letzt = null; return; } // im Himmel passiert nichts
      if (letzt && Math.hypot(x - letzt[0], y - letzt[1]) < .015) { spur[2] = Math.min(spur[2] + .05, 1); return; }
      const richtung = letzt ? Math.sign(x - letzt[0]) : 0;
      spur.copyWithin(4, 0, (SPUREN - 1) * 4);
      spur.set([x, y, 1, richtung], 0);
      letzt = [x, y];
    });
    hero.addEventListener('pointerleave', () => { letzt = null; });

    function groesse() {
      const d = Math.min(devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(canvas.clientWidth * d);
      canvas.height = Math.round(canvas.clientHeight * d);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    addEventListener('resize', groesse);
    groesse();

    let sichtbar = true, vorher = performance.now(), laeuft = false;
    new IntersectionObserver(([e]) => { sichtbar = e.isIntersecting; }).observe(hero);
    const lade = (t, v) => {
      if (v.readyState < 2) return false;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
      return true;
    };

    function bild(jetzt) {
      requestAnimationFrame(bild);
      const dt = Math.min((jetzt - vorher) / 1000, .05); vorher = jetzt;
      if (!sichtbar) return;
      for (let i = 0; i < SPUREN; i++) spur[i * 4 + 2] *= Math.pow(.4, dt); // Halme richten sich in ~2 s auf
      gl.activeTexture(gl.TEXTURE0); if (!lade(texA, film)) return;
      gl.activeTexture(gl.TEXTURE1); const okB = lade(texB, film2);
      if (!laeuft) { laeuft = true; hero.classList.add('webgl'); }
      // Am Schleifenende (und kurz danach) zeigt das versetzte zweite Video
      const t1 = film.currentTime, rest = film.duration - t1;
      const m = !okB || ruhig ? 0 : rest < LOOP_BLENDE ? 1 - rest / LOOP_BLENDE : t1 < LOOP_BLENDE ? 1 - t1 / LOOP_BLENDE : 0;
      const [sx, sy] = skala();
      gl.uniform1f(u('mischung'), m);
      gl.uniform2f(u('skala'), sx, sy);
      gl.uniform1f(u('seite'), (film.videoWidth || 16) / (film.videoHeight || 9));
      gl.uniform4fv(u('spur'), spur);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    requestAnimationFrame(bild);
  }
}
