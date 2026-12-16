/* La subida: el Puigmal en 3D, movido por el scroll.
   Relieve real (12 x 12 km), ruta desde Núria. 1 unidad = 100 m. */
window.iniciarMundo = async function ({ base, escena, cima, alFallar, alListo }) {
  const T = window.THREE, movil = innerWidth < 820 || matchMedia('(pointer: coarse)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const tramo = (p, a, b) => clamp((p - a) / (b - a)), suave = t => t * t * (3 - 2 * t);
  const cede = () => window.scheduler && scheduler.yield ? scheduler.yield() : new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  const respira = () => document.hidden ? cede() : new Promise(r => setTimeout(r, 0));   // deja pintar a la página entre pasos (en una pestaña de fondo los temporizadores van a 1 por segundo)
  let marca = 0; const sigue = async () => { if (performance.now() - marca > 6) { await pausa(); marca = performance.now(); } };   // deja pintar a la página cada ~6 ms de trabajo
  const pausa = () => document.hidden ? cede() : new Promise(r => { requestAnimationFrame(() => r()); setTimeout(r, 40); });   // espera un fotograma (o 40 ms si el navegador frena los fotogramas)
  const EX = 1.45, BASE = 1900, V = '?v=17';                            // EX: exageración vertical
  const canvas = document.getElementById('mundo');

  /* ---------- datos ---------- */
  const cargaImg = n => fetch(base + n + V).then(r => { if (!r.ok) throw 0; return r.blob(); }).then(b => new Promise((ok, no) => { const i = new Image(); i.archivo = b; i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); i.onerror = no; i.src = URL.createObjectURL(b); }));   // decode(): se descomprime fuera del hilo principal
  const cargaGz = n => fetch(base + n + V).then(r => { if (!r.ok) throw 0; return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); });
  const [datos, buf, per, foto, iHierba, iRoca, iGrava, iAlt, iPinos, iNuria, iLona, iYo, iYoN, iCima, iNieve, iPiedra, iAlba, iDia, iOcaso, iSenda, iRocaN, obras, cimaB] = await Promise.all([
    fetch(base + 'datos.json' + V).then(r => { if (!r.ok) throw 0; return r.json(); }), cargaGz('relieve.bin'), cargaGz('persona.bin'),
    ...['foto.jpg', 'hierba.jpg', 'roca.jpg', 'grava.jpg', 'alturas.jpg', 'pinos.webp', 'nuria.webp', 'lona.webp', 'persona.webp', 'persona_n.webp', movil ? 'cima_m.webp' : 'cima.webp', movil ? 'nieve_m.webp' : 'nieve.webp', 'piedras.webp', 'cielo_alba.webp', 'cielo_dia.webp', 'cielo_ocaso.webp', 'senda.webp', 'roca_n.jpg'].map(cargaImg), cargaGz('obras.bin'), cargaGz('cima.bin')]);
  const M = datos.m, U = 120 / (M - 1), alt = new Float32Array(M * M), b8 = new Uint8Array(buf), luzV = b8.subarray(M * M * 2);
  for (let j = 0; j < M; j++) { let a = 0; for (let i = 0; i < M; i++) { const k = j * M + i; a += ((b8[k] | b8[M * M + k] << 8) << 16) >> 16; alt[k] = a / 10; } }

  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!renderer.capabilities.isWebGL2) throw new Error('sin WebGL2');
  renderer.autoClear = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFSoftShadowMap;
  let calidad = Math.min(devicePixelRatio || 1, movil ? 1.5 : 1.75);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .1, 400);
  const azar = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
  const lin = c => new T.Color(c).convertSRGBToLinear();

  /* ---------- ruido ---------- */
  const NR = 256, rv = new Float32Array(NR * NR);
  const ruido = (() => {
    let am = .5; const n = NR, az = azar(7);
    for (let c = 8; c <= 128; c *= 2, am *= .56) { const g = Float32Array.from({ length: c * c }, az);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const fx = x / n * c, fy = y / n * c, i = fx | 0, j = fy | 0, a = suave(fx - i), b = suave(fy - j), i2 = (i + 1) % c, j2 = (j + 1) % c;
        rv[y * n + x] += am * lerp(lerp(g[j * c + i], g[j * c + i2], a), lerp(g[j2 * c + i], g[j2 * c + i2], a), b); } }
    let mn = 9, mx = -9; for (const q of rv) { mn = Math.min(mn, q); mx = Math.max(mx, q); } for (let i = 0; i < rv.length; i++) rv[i] = (rv[i] - mn) / (mx - mn);
    const d = new Uint8Array(n * n * 4), N = (x, y) => rv[(y & 255) * n + (x & 255)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; d[k] = N(x, y) * 255; d[k + 1] = 128 + clamp((N(x + 1, y) - N(x - 1, y)) * 4, -1, 1) * 127; d[k + 2] = 128 + clamp((N(x, y + 1) - N(x, y - 1)) * 4, -1, 1) * 127; d[k + 3] = 255; }
    const t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  })();
  const rui = (x, y) => { x = x * NR + 65536; y = y * NR + 65536; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, p = (j & 255) * NR, q = ((j + 1) & 255) * NR, k = i & 255, l = (i + 1) & 255; return (rv[p + k] * (1 - a) + rv[p + l] * a) * (1 - b) + (rv[q + k] * (1 - a) + rv[q + l] * a) * b; };

  /* ---------- ruta ---------- */
  const ruta = new T.CatmullRomCurve3(datos.ruta.map(([x, z]) => new T.Vector3(x, 0, z)), false, 'centripetal'); ruta.arcLengthDivisions = 800;
  const LARGO = ruta.getLength(), CAMPO = .735, NS = 700, rs = [];
  for (let i = 0; i <= NS; i++) { const p = ruta.getPointAt(i / NS), t = ruta.getTangentAt(i / NS); rs.push([p.x, p.z, t.x, t.z]); }
  const dRuta = (x, z) => { let m = 1e9, k = 0; for (let i = 0; i <= NS; i += 10) { const d = (rs[i][0] - x) ** 2 + (rs[i][1] - z) ** 2; if (d < m) { m = d; k = i; } }
    for (let i = Math.max(0, k - 10), f = Math.min(NS, k + 10); i <= f; i++) { const d = (rs[i][0] - x) ** 2 + (rs[i][1] - z) ** 2; if (d < m) { m = d; k = i; } }
    const r = rs[k]; return Math.sqrt(m) * (((x - r[0]) * r[3] - (z - r[1]) * r[2]) < 0 ? -1 : 1); };   // con signo: lado del camino
  await respira(); const DN = 241, dG = new Float32Array(DN * DN); for (let j = 0; j < DN; j++) for (let i = 0; i < DN; i++) dG[j * DN + i] = Math.abs(dRuta(i * .5 - 60, j * .5 - 60));
  const bil = (g, n, u, x, z) => { const fx = clamp((x + 60) / u, 0, n - 1.001), fz = clamp((z + 60) / u, 0, n - 1.001), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, k = j * n + i; return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + n] * (1 - a) + g[k + n + 1] * a) * b; };
  await respira();

  /* ---------- relieve ---------- */
  const campo = ruta.getPointAt(CAMPO), tan = ruta.getTangentAt(CAMPO), lado = new T.Vector3(-tan.z, 0, tan.x);
  const tienda = campo.clone().addScaledVector(tan, 1.5).addScaledVector(lado, .1), medio = campo.clone().lerp(tienda, .6);
  { const hh = bil(alt, M, U, medio.x, medio.z); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const d = Math.hypot(i * U - 60 - medio.x, j * U - 60 - medio.z); if (d < 4.2) alt[j * M + i] = lerp(alt[j * M + i], hh, suave(clamp((4.2 - d) / 2.1))); } }
  const w4 = t => { const t2 = t * t, t3 = t2 * t; return [(1 - 3 * t + 3 * t2 - t3) / 6, (4 - 6 * t2 + 3 * t3) / 6, (1 + 3 * t + 3 * t2 - 3 * t3) / 6, t3 / 6]; };
  const bic = (x, z) => { const fx = clamp((x + 60) / U, 1, M - 2.001), fz = clamp((z + 60) / U, 1, M - 2.001), i = fx | 0, j = fz | 0, a = w4(fx - i), b = w4(fz - j); let s = 0; for (let q = 0; q < 4; q++) { const k = (j - 1 + q) * M + i - 1; s += b[q] * (a[0] * alt[k] + a[1] * alt[k + 1] + a[2] * alt[k + 2] + a[3] * alt[k + 3]); } return s; };
  // metros: relieve real + crestas y baches que el mapa no llega a tener
  const muestra = (x, z) => {
    const h = bic(x, z), dx = bic(x + .3, z) - h, dz = bic(x, z + .3) - h, pen = Math.min(1, Math.hypot(dx, dz) / 26), d = bil(dG, DN, .5, x, z), dc = Math.hypot(x - medio.x, z - medio.z), lib = suave(clamp((d - .25) / 2.2)) * suave(clamp((dc - 1.8) / 2.5));
    const r1 = 1 - Math.abs(rui(x * .031 + .3, z * .031) * 2 - 1), r2 = rui(x * .12, z * .12 + .4);
    return h + lib * ((r1 - .72) * (3 + 12 * pen * pen) + (r2 - .5) * (3 + 6 * pen)) + (rui(x * .33, z * .33) - .5) * 3.4 * (.25 + .75 * lib) * suave(clamp((dc - .9) / 1.2));
  };
  const Y = h => (h - BASE) / 100 * EX, enSuelo = (v, dy = 0) => { v.y = Y(muestra(v.x, v.z)) + dy; return v; };
  const normalEn = (x, z, e = .07) => new T.Vector3(Y(muestra(x - e, z)) - Y(muestra(x + e, z)), 2 * e, Y(muestra(x, z - e)) - Y(muestra(x, z + e))).normalize();

  const geos = [];
  {
    const n = movil ? 321 : 641, c = 120 / (n - 1), h = new Float32Array(n * n);
    for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) h[j * n + i] = Y(muestra(i * c - 60, j * c - 60)); if (j % 80 === 0) await respira(); }
    const pos = new Float32Array(n * n * 3), nor = new Float32Array(n * n * 3), dr = new Float32Array(n * n), ix = [], fino = [], R = movil ? 3.2 : 5, v = new T.Vector3();
    for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { const k = j * n + i, k3 = k * 3; pos[k3] = i * c - 60; pos[k3 + 1] = h[k]; pos[k3 + 2] = j * c - 60;
      v.set(h[j * n + Math.max(0, i - 1)] - h[j * n + Math.min(n - 1, i + 1)], 2 * c, h[Math.max(0, j - 1) * n + i] - h[Math.min(n - 1, j + 1) * n + i]).normalize(); nor[k3] = v.x; nor[k3 + 1] = v.y; nor[k3 + 2] = v.z; dr[k] = 9; }
      if (j % 160 === 0) await respira(); }
    for (let j = 0; j < n - 1; j++) { if (j % 160 === 0) await respira(); for (let i = 0; i < n - 1; i++) { const k = j * n + i, d = bil(dG, DN, .5, (i + .5) * c - 60, (j + .5) * c - 60); if (d < R) fino.push(i, j); if (d > R - c * 1.2) ix.push(k, k + n, k + 1, k + 1, k + n, k + n + 1); } }
    const hazGeo = (p, nn, d, ii) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(nn, 3)); g.setAttribute('dr', new T.BufferAttribute(d, 1)); g.setIndex(new T.BufferAttribute(new Uint32Array(ii), 1)); geos.push(g); };
    hazGeo(pos, nor, dr, ix); await respira();
    // junto al camino, malla fina
    const s = movil ? 5 : 3, f = c / s, id = new Map(), P = [], N = [], D = [], I = [], vert = (a, b) => { const k = a * 4096 + b; let q = id.get(k); if (q === undefined) { q = P.length / 3; id.set(k, q); const x = a * f - 60, z = b * f - 60; P.push(x, Y(muestra(x, z)), z); const m = normalEn(x, z, f); N.push(m.x, m.y, m.z); D.push(dRuta(x, z)); } return q; };
    for (let q = 0; q < fino.length; q += 2) { const [i, j] = [fino[q], fino[q + 1]]; for (let b = 0; b < s; b++) for (let a = 0; a < s; a++) { const A = vert(i * s + a, j * s + b), B = vert(i * s + a + 1, j * s + b), C = vert(i * s + a, j * s + b + 1), E = vert(i * s + a + 1, j * s + b + 1); I.push(A, C, B, B, C, E); } if (q % 2400 === 0) await respira(); }
    hazGeo(new Float32Array(P), new Float32Array(N), new Float32Array(D), I);
  }
  const textura = (im, rep = true, an = 8) => { const t = new T.Texture(im); if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = movil ? 4 : an; t.needsUpdate = true; return t; };
  const ht = (() => { const d = new Uint16Array(M * M * 4), f = T.DataUtils.toHalfFloat; for (let i = 0; i < M * M; i++) { d[i * 4] = f((alt[i] - BASE) / 100); d[i * 4 + 1] = f(luzV[i] / 255); d[i * 4 + 3] = f(1); } const t = new T.DataTexture(d, M, M, T.RGBAFormat, T.HalfFloatType); t.magFilter = t.minFilter = T.LinearFilter; t.needsUpdate = true; return t; })();

  /* ---------- sombreadores ---------- */
  const SALE = c => `gl_FragColor = vec4(pow(max(${c}, 0.), vec3(2.2)), 1.);`;        // a luz lineal; el acabado lo da la última pasada
  const RUIDO = `float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`;
  const CIELO = `
    uniform vec3 uCenit, uHoriz, uSolCol, uSol; uniform float uNoche, uCm, uGa; uniform sampler2D uCa, uCb;
    vec3 boveda(vec3 d, float lod){
      vec2 q = vec2(fract((atan(d.z, d.x) - atan(uSol.z, uSol.x)) * .1591549 + .5), pow(asin(clamp(d.y, 0., 1.)) * .6366198, .62));
      vec3 p = mix(textureLod(uCa, q + vec2(uGa, 0.), lod).rgb, textureLod(uCb, q, lod).rgb, uCm);
      float y = max(d.y, 0.); vec3 c = mix(uHoriz, uCenit, pow(clamp(y * 1.75, 0., 1.), .62));
      return mix(p, c, uNoche);
    }
    vec3 cielo(vec3 d){ return boveda(normalize(vec3(d.x, max(d.y, .035), d.z)), 4.5); }`;
  const SOMBRA_V = '#include <common>\n#include <shadowmap_pars_vertex>\n', SOMBRA_F = '#include <common>\n#include <packing>\n#include <lights_pars_begin>\n#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>\n';
  const u = {
    uCenit: { value: new T.Color() }, uHoriz: { value: new T.Color() }, uSolCol: { value: new T.Color() }, uSol: { value: new T.Vector3(0, 1, 0) }, uAmb: { value: new T.Color() },
    uNoche: { value: 0 }, uNiebla: { value: .02 }, uNieve: { value: 0 }, uT: { value: 0 }, uLinea: { value: .3 }, uLuz: { value: new T.Vector3() }, uLuzI: { value: 0 },
    uCa: { value: null }, uCb: { value: null }, uCm: { value: 0 }, uGa: { value: 0 },
    uMapa: { value: textura(foto, false, 16) }, uR: { value: ruido }, uH: { value: ht }, uHi: { value: textura(iHierba) }, uRo: { value: textura(iRoca) }, uGr: { value: textura(iGrava) }, uAl: { value: textura(iAlt) }, uSe: { value: textura(iSenda) },
  };
  const CIELOS = [iAlba, iDia, iOcaso].map(i => { const t = textura(i, false, 4); t.wrapS = T.RepeatWrapping; return t; }); u.uCa.value = u.uCb.value = CIELOS[0];
  const conLuces = o => ({ ...T.UniformsUtils.clone(T.UniformsLib.lights), ...u, ...o });
  const COTA = `float cota = mix(34., 22.5, uNieve);`;
  const suelo = new T.ShaderMaterial({
    uniforms: conLuces({}), lights: true, extensions: { derivatives: true }, defines: movil ? {} : { ALTA: 1 },
    vertexShader: SOMBRA_V + `attribute float dr; varying vec3 vP, vN; varying float vD;
      void main(){ vP = position; vN = normal; vD = dr; vec4 worldPosition = vec4(position, 1.); vec3 transformedNormal = normalMatrix * normal; gl_Position = projectionMatrix * viewMatrix * worldPosition;
      #include <shadowmap_vertex>
      }`,
    fragmentShader: SOMBRA_F + `
      varying vec3 vP, vN; varying float vD; uniform sampler2D uMapa, uR, uH, uHi, uRo, uGr, uAl, uSe; uniform vec3 uAmb, uLuz; uniform float uNiebla, uNieve, uLinea, uLuzI;
      ${CIELO}
      vec3 tri(sampler2D t, vec3 p, vec3 w){ return texture2D(t, p.zy).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z; }
      void main(){
        vec3 Vv = vP - cameraPosition; float dist = length(Vv); Vv /= dist;
        float cerca = 1. - smoothstep(5., 22., dist), medio = 1. - smoothstep(25., 70., dist);
        vec3 Ng = normalize(vN), w = pow(abs(Ng), vec3(5.)); w /= w.x + w.y + w.z;
        float alti = vP.y / ${EX.toFixed(2)} + ${(BASE / 100).toFixed(1)};
        vec2 uv = vec2((vP.x + 60.) / 120., 1. - (vP.z + 60.) / 120.), uh = (vP.xz + 60.) / 120.;
        vec3 f = texture2D(uMapa, uv).rgb; vec3 fl = textureLod(uMapa, uv, 4.5).rgb;
        float n1 = texture2D(uR, vP.xz * .11).r, n2 = texture2D(uR, vP.xz * .37 + .3).r, n0 = texture2D(uR, vP.xz * .021).r;
        // qué hay en cada sitio: hierba, roca o piedra suelta
        float h1 = texture2D(uAl, vP.xz * .9).r, h2 = dot(vec3(texture2D(uAl, vP.zy * .8).g, texture2D(uAl, vP.xz * .8).g, texture2D(uAl, vP.xy * .8).g), w), h3 = tri(uAl, vP * 1.4, w).b;
        float verde = clamp((f.g - f.r) * 5. + .62, 0., 1.);
        float kr = smoothstep(.83, .60, Ng.y + (n1 - .5) * .30) + smoothstep(27.4, 29.4, alti + (n1 - .5) * 3.) * .75;
        float kg = smoothstep(.42, .70, n2 * .55 + n1 * .35 + smoothstep(22.5, 28., alti) * .36 - verde * .12) * .9;
        float senda = 1. - smoothstep(.035, .085, abs(vD + (n2 - .5) * .05) );
        kg = max(kg, senda * 1.15); kr *= 1. - senda;
        float a1 = 1. + h1 * .35, a2 = kr * 2. + h2 * .5, a3 = kg * 1.75 + h3 * .4, mx = max(a1, max(a2, a3)) - .22;
        vec3 b = max(vec3(a1, a2, a3) - mx, 0.); b /= b.x + b.y + b.z;
        // texturas a dos escalas, para que no se vea la repetición
        vec3 t1 = mix(texture2D(uHi, vP.xz * .9).rgb, texture2D(uHi, vP.zx * .27 + .37).rgb, .42);
        vec3 t2 = mix(tri(uRo, vP * .8, w), tri(uRo, vP.yzx * .19 + .21, w.yzx), .40);
        vec3 t3 = mix(tri(uGr, vP * 1.4, w), tri(uGr, vP.yzx * .45 + .11, w.yzx), .35) * 1.08;
        vec4 se = mix(texture2D(uSe, vP.xz * 1.6), texture2D(uSe, vP.zx * .55 + .31), .30);          // el camino: tierra pisada con piedras
        h3 = mix(h3, se.a, senda);
        t1 *= mix(vec3(1.08, .96, .76), vec3(.90, 1.0, .86), clamp(verde * .75 + (n0 - .5) * 1.3, 0., 1.)) * 1.12; t1 = mix(vec3(dot(t1, vec3(.3, .59, .11))), t1, .82);
        t3 = mix(t3, se.rgb * 1.05, senda);
        vec3 det = t1 * b.x + t2 * b.y * 1.02 + t3 * b.z;
        float lf = dot(fl, vec3(.333)), l0 = dot(f, vec3(.333));
        det *= mix(1., clamp(l0 / max(lf, .04), .62, 1.5), .55);                       // las manchas de la foto real
        vec3 lejos = f * .98 * (.80 + .40 * dot(tri(uRo, vP * .06, w), vec3(.62)));
        float rosa = clamp((f.r - f.g) * 7. + .25, 0., 1.); lejos = mix(lejos, vec3(dot(lejos, vec3(.3, .59, .11))) * vec3(.92, .93, .95), rosa * .75);
        lejos = mix(vec3(dot(lejos, vec3(.3, .59, .11))), lejos, 1.08); lejos = mix(lejos, t2 * .80, b.y * .45);
        float e1 = 1.5 / ${M - 1}.0, hc = texture2D(uH, uh).r;
        float cv = (texture2D(uH, uh + vec2(e1, 0.)).r + texture2D(uH, uh - vec2(e1, 0.)).r + texture2D(uH, uh + vec2(0., e1)).r + texture2D(uH, uh - vec2(0., e1)).r) * .25 - hc;
        float cv2 = (texture2D(uH, uh + vec2(e1 * 3., 0.)).r + texture2D(uH, uh - vec2(e1 * 3., 0.)).r + texture2D(uH, uh + vec2(0., e1 * 3.)).r + texture2D(uH, uh - vec2(0., e1 * 3.)).r) * .25 - hc;
        float hondo = clamp(cv * 120. + cv2 * 35., -1., 1.);
        lejos *= 1. + .30 * hondo * (hondo < 0. ? -.55 : -1.);
        lejos = mix(lejos, lejos * vec3(.80, .92, .78), clamp(hondo, 0., 1.) * .6);
        lejos = mix(lejos, vec3(dot(lejos, vec3(.33))) * vec3(1.02, 1., .97) * 1.08, clamp(-hondo, 0., 1.) * .5);
        vec3 c = mix(lejos, det, mix(.10, .45, medio) + .55 * cerca);
        c *= .82 + .36 * n0;
        // relieve de la textura
        float al = h1 * b.x * .45 + h2 * b.y * 1.4 + h3 * b.z * .5;
        vec3 px = dFdx(vP), py = dFdy(vP), r1 = cross(py, Ng), r2 = cross(Ng, px); float dt = dot(px, r1);
        vec3 gr = sign(dt) * (dFdx(al) * r1 + dFdy(al) * r2);
        float fb = .016 * cerca;
        vec3 N = normalize(abs(dt) * Ng - fb * gr);
        float hl = dot(vec3(texture2D(uAl, vP.zy * .13).g, texture2D(uAl, vP.xz * .13).g, texture2D(uAl, vP.xy * .13).g), w) * .65 + texture2D(uR, vP.xz * .045).r * .35;
        float kl = (1. - cerca) * (.35 + .65 * smoothstep(.92, .62, Ng.y)) * (1. - senda);
        vec3 gl = sign(dt) * (dFdx(hl) * r1 + dFdy(hl) * r2);
        N = normalize(N * abs(dt) - .10 * kl * gl);
        vec3 bx = texture2D(uR, vP.zy * .09).rgb, by = texture2D(uR, vP.xz * .09).rgb, bz = texture2D(uR, vP.xy * .09).rgb;
        N = normalize(N - (vec3(by.g - .5, 0., by.b - .5) * w.y + vec3(bz.g - .5, bz.b - .5, 0.) * w.z + vec3(0., bx.b - .5, bx.g - .5) * w.x) * (.30 + .75 * b.y) * (1. - senda));
        // nieve
        ${COTA} float nv = smoothstep(cota - .4, cota + .9, alti + (n1 - .5) * 3.2 + (n2 - .5) * 1.4 + (N.y - .80) * 5.5 - al * .5) * (1. - senda * .45);
        c = mix(c, vec3(.90, .94, 1.) * (.94 + .08 * n2), nv * .96); N = normalize(mix(N, Ng, nv * .55));
        // luz: sol con sombra de los montes y de los objetos, cielo tapado en los valles
        float ao = texture2D(uH, uh).g; ao = mix(.42, 1.06, ao) * (1. - .22 * clamp(hondo, 0., 1.) * (1. - cerca)) * mix(1., .62 + .45 * smoothstep(.1, .6, al), cerca * (1. - nv) * (1. - senda)) * (1. + .42 * senda);
        float so = 1.;
        #ifdef ALTA
        if (uNoche < .95) { float k = 0., paso = .35; for (int i = 0; i < 15; i++) { k += paso; paso *= 1.24; vec3 q = vP + uSol * k; float g = texture2D(uH, (q.xz + 60.) / 120.).r * ${EX.toFixed(2)}; so = min(so, 1. - smoothstep(-.02, .10, (g - q.y - .12) / k)); } }
        #endif
        so = mix(so, 1., uNoche); float som = so * getShadowMask();
        float d = max(dot(N, uSol), 0.), d0 = max(dot(Ng, uSol), 0.);
        vec3 luz = uAmb * (.46 + .50 * N.y) * ao * .98 + uSolCol * mix(d, d0, .12) * som * 1.12 + uSolCol * uAmb * .16 * ao * max(dot(N, normalize(vec3(-uSol.x, .4, -uSol.z))), 0.);
        vec3 L = uLuz - vP; float dl = length(L);
        luz += vec3(1., .50, .20) * uLuzI * max(dot(N, L / dl) * .8 + .2, 0.) / (1. + dl * dl * 1.5);
        c *= luz;
        vec3 hv = normalize(uSol - Vv); c += uSolCol * pow(max(dot(N, hv), 0.), mix(22., 60., nv)) * (.05 * b.y + .14 * nv) * som;
        // aire: más denso en el fondo del valle
        float dd = pow(dist * uNiebla * (1. + .55 * smoothstep(24., 18., alti)), 1.3) * .45;
        vec3 ex = exp(-dd * vec3(.62, .80, 1.12));
        vec3 dc = normalize(vec3(Vv.x, max(Vv.y, .015), Vv.z)), isc = mix(cielo(dc), uHoriz * vec3(.80, .90, 1.05), .45) + uSolCol * pow(max(dot(Vv, uSol), 0.), 6.) * .22 * (1. - uNoche);
        float borde = smoothstep(52., 59.8, max(abs(vP.x), abs(vP.z)));
        c = c * ex + isc * (1. - ex); c = mix(c, cielo(dc), borde);
        ${SALE('c')}
      }` });
  geos.forEach((g, i) => { const m = new T.Mesh(g, suelo); m.receiveShadow = true; m.frustumCulled = i === 0; if (i) m.frustumCulled = false; m.renderOrder = 3; scene.add(m); });

  const bov = new T.Mesh(new T.SphereGeometry(190, 32, 20), new T.ShaderMaterial({
    uniforms: u, side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }`,
    fragmentShader: `varying vec3 vD; uniform float uT; uniform sampler2D uR; ${RUIDO}${CIELO}
      float nub(vec2 q){ return texture2D(uR, q * .045 + uT * .0004).r * .62 + texture2D(uR, q * vec2(.14, .21) - uT * .0006).r * .28 + texture2D(uR, q * .51).r * .10; }
      void main(){ vec3 d = normalize(vD); vec3 c = boveda(d, 0.); float s = max(dot(d, uSol), 0.);
        if (uNoche > .01 && d.y > .015){ vec2 q = d.xz / (d.y + .16) * vec2(1.6, 2.4); float n = nub(q); c = mix(c, uHoriz * .9, smoothstep(.54, .78, n) * smoothstep(.015, .20, d.y) * .30 * uNoche); }
        if (uNoche > .01 && d.y > 0.){ vec2 g = vec2(atan(d.z, d.x) * 46., d.y * 70.); vec2 id = floor(g); float r = h21(id);
          vec2 o = vec2(h21(id + 3.1), h21(id + 7.7)) * .7 + .15; float k = 1. - smoothstep(.0, .05 + .07 * r * r, length(fract(g) - o));
          float via = exp(-pow(dot(d, normalize(vec3(.5, .45, .74))) * 3.2, 2.)); c += vec3(.16, .19, .30) * via * (.35 + .9 * texture2D(uR, d.xz * .7).r) * uNoche * smoothstep(.05, .4, d.y) * .55;
          c += vec3(.85, .92, 1.1) * k * step(.60 - via * .3, r) * (.6 + .5 * sin(uT * 1.6 + r * 60.)) * uNoche * smoothstep(0., .25, d.y) * 1.15; }
        c = pow(max(c, 0.), vec3(2.2)); c += pow(uSolCol, vec3(1.3)) * (smoothstep(.99985, .99994, s) * 22. + pow(s, 2600.) * 1.6 + pow(s, 260.) * .22) * (1. - uNoche);
        gl_FragColor = vec4(c, 1.); }` }));
  bov.frustumCulled = false; bov.renderOrder = 4; scene.add(bov);

  /* ---------- luces de los objetos ---------- */
  const hemi = new T.HemisphereLight(0xffffff, 0x445566, 1), sol = new T.DirectionalLight(0xffffff, 1), fuego = new T.PointLight(0xff8a3c, 0, 9, 1.6);
  sol.castShadow = true; sol.shadow.mapSize.setScalar(movil ? 1024 : 2048); sol.shadow.radius = 2.2; sol.shadow.bias = -.0006; sol.shadow.normalBias = .012;
  { const c = sol.shadow.camera, r = movil ? 4 : 6; c.left = c.bottom = -r; c.right = c.top = r; c.near = .5; c.far = 34; }
  scene.add(hemi, sol, sol.target, fuego);
  const mat = (c, o = {}) => new T.MeshStandardMaterial({ color: lin(c), roughness: .85, metalness: 0, ...o });
  const malla = (g, m, x = 0, y = 0, z = 0, padre, sombra = true) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = sombra; o.receiveShadow = sombra; if (padre) padre.add(o); return o; };
  const caja = (a, b, c) => new T.BoxGeometry(a, b, c);
  const lienzo = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 8; return t; };
  // una sola geometría a partir de varias
  const une = gs => { const P = [], N = [], T2 = [], I = []; gs.forEach(g => { const o = P.length / 3, n = g.attributes; P.push(...n.position.array); N.push(...n.normal.array); T2.push(...n.uv.array); const ix = g.index ? g.index.array : n.position.array.length / 3; if (typeof ix === 'number') for (let i = 0; i < ix; i++) I.push(o + i); else for (const i of ix) I.push(o + i); }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(T2, 2)); g.setIndex(I); return g; };
  // modelos hechos en Blender: santuario y tienda (tela simulada)
  const OBRA = {}; { const n = new DataView(obras).getUint32(0, true), b0 = 4 + n; JSON.parse(new TextDecoder().decode(new Uint8Array(obras, 4, n))).forEach(h => { let o = b0 + h.o; const g = new T.BufferGeometry(), q = new Uint16Array(obras, o, h.v * 4), p = new Float32Array(h.v * 3); o += h.v * 8;
    for (let i = 0; i < h.v; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = h.mn[k] + q[i * 4 + k] / 65535 * (h.mx[k] - h.mn[k]);
    g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(obras, o, h.v * 4), 4, true)); o += h.v * 4; g.setAttribute('uv', new T.BufferAttribute(new Uint16Array(obras, o, h.v * 2), 2, true)); o += h.v * 4;
    g.setAttribute('color', new T.BufferAttribute(new Uint8Array(obras, o, h.v * 4), 4, true)); o += h.v * 4; g.setIndex(new T.BufferAttribute(new Uint16Array(obras, o, h.i), 1)); OBRA[h.n] = g; }); }
  const texI = i => { const t = new T.Texture(i); t.encoding = T.sRGBEncoding; t.anisotropy = 8; t.needsUpdate = true; return t; };
  await respira();

  /* ---------- cámara: rumbo respecto a la marcha, distancia, altura, adónde mira ---------- */
  //    p     az    dist  alto  mira: alto, adelante
  const CAM = [
    [0.00, -.55, 33, 13.5, 4.2, 9],
    [0.05, -.35, 21, 8.0, 2.6, 5],
    [0.105, .50, 2.7, .85, .42, .6],
    [0.19, 1.15, 2.0, .42, .30, .2],
    [0.28, .15, 2.8, .85, .62, 1.6],
    [0.37, -1.05, 2.1, .50, .32, .2],
    [0.45, -2.70, 1.05, .50, .36, 0],                   // de frente y cerca: se le ve la cara
    [0.50, -2.95, 1.15, .50, .35, 0],
    [0.55, -3.9, 4.4, 1.6, .35, .5],
    [0.625, -5.35, 2.7, .75, .38, .6],
    [0.69, -6.1, 3.2, .9, .45, 1.2]];
  const entre = (tabla, p) => { let i = 0; while (i < tabla.length - 2 && p > tabla[i + 1][0]) i++; const a = tabla[i], b = tabla[i + 1], k = suave(tramo(p, a[0], b[0])); return a.map((v, j) => lerp(v, b[j], k)); };
  const rumbo = t => { const a = ruta.getPointAt(clamp(t - .06)), b = ruta.getPointAt(clamp(t + .06)); return Math.atan2(b.x - a.x, b.z - a.z); };
  const INI = .085, FIN = .675;                        // tramo de scroll en el que camina
  const rutaEn = p => lerp(.012, CAMPO, tramo(p, INI, FIN));
  // por dónde pasará la cámara: ahí no se plantan pinos
  const paso0 = []; for (let p = .09; p < .68; p += .008) { const [, az, dist] = entre(CAM, p), t = rutaEn(p), y = ruta.getPointAt(t), r = rumbo(t), k = movil ? 1.25 : 1; paso0.push([y.x - Math.sin(r + az) * dist * k, y.z - Math.cos(r + az) * dist * k, y.x, y.z]); }
  const estorba = (x, z) => paso0.some(([a, b, c, d]) => { const u = clamp(((x - a) * (c - a) + (z - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2)); return Math.hypot(x - a, z - b) < 1.7 || Math.hypot(x - a - u * (c - a), z - b - u * (d - b)) < .75; });

  /* ---------- bosque: pinos con ramas ---------- */
  {
    // hechos en Blender: a la izquierda del dibujo, dos árboles enteros; a la derecha, dos ramas
    const tex = new T.Texture(iPinos); tex.encoding = T.sRGBEncoding; tex.anisotropy = 4; tex.needsUpdate = true;
    const cruz = (v, n, gs, k = 1) => { for (let i = 0; i < n; i++) { const g = new T.PlaneGeometry(.52 * k, 1.02, 4, 1), q = g.attributes.position, N = g.attributes.normal, U2 = g.attributes.uv, an = i / n * Math.PI + v, ca = Math.cos(an), sa = Math.sin(an);
      for (let j = 0; j < q.count; j++) { const x = q.getX(j), y = q.getY(j) + .5, m = new T.Vector3(ca * x * 2.6, .55, sa * x * 2.6).normalize(); U2.setXY(j, .25 * v + .002 + U2.getX(j) * .246, U2.getY(j)); q.setXYZ(j, ca * x, y, sa * x); N.setXYZ(j, m.x, m.y, m.z); } gs.push(g); } };
    const arbol = (v, pisos, seg, az) => { const gs = []; cruz(v, 3, gs, .9);                            // el cuerpo, y encima ramas sueltas que le dan bulto
      for (let p = 0; p < pisos; p++) { const t = p / (pisos - 1), y = .05 + .90 * Math.pow(t, .88), L = (v ? .235 : .262) * Math.pow(1 - t, v ? .70 : .84) + .03, n = Math.max(4, Math.round(7 * (1 - t * .4)));
        for (let k = 0; k < n; k++) { const g = new T.PlaneGeometry(1.04, .65, seg, 2), q = g.attributes.position, N = g.attributes.normal, U2 = g.attributes.uv, an = (k + az() * .8) / n * 6.283 + p * 2.4, l = L * (.82 + az() * .40), cae = .42 * Math.pow(1 - t, 1.2) - .75 * Math.pow(t, 2.2) + (az() - .5) * .22, gi = (az() - .5) * .8, ca = Math.cos(an), sa = Math.sin(an), r = az() < .5 ? 0 : .5;
          for (let i = 0; i < q.count; i++) { const x = q.getX(i) + .51, w = q.getY(i), h = -cae * x * l + .16 * Math.sin(x * 3) * l - Math.abs(w) * l * .55 + w * gi * l, z = w * l, d = x * l; U2.setXY(i, .5 + U2.getX(i) * .5, r + .002 + U2.getY(i) * .496); q.setXYZ(i, ca * d - sa * z, y + h, sa * d + ca * z); const m = new T.Vector3(ca * d - sa * z, .07 + x * .10, sa * d + ca * z).normalize(); N.setXYZ(i, m.x, m.y, m.z); } gs.push(g); } }
      return une(gs); };
    const lejano = v => { const gs = []; cruz(v, 3, gs); return une(gs); };
    const copa = g => { const q = g.attributes.position, oc = new Float32Array(q.count); for (let i = 0; i < q.count; i++) { const y = clamp(q.getY(i)), R = .27 * Math.pow(1 - y, .8) + .03, rr = clamp(Math.hypot(q.getX(i), q.getZ(i)) / R); oc[i] = (.22 + .78 * Math.pow(rr, 1.3)) * (.62 + .38 * y); } g.setAttribute('oc', new T.BufferAttribute(oc, 1)); return g; };
    const cercaT = [], lejosT = []; datos.bosque.slice(0, movil ? 1700 : 4000).forEach(([x, z], i) => { const d = bil(dG, DN, .5, x, z); if (d < 1.15 || estorba(x, z)) return; (d < (movil ? 2.2 : 4) ? cercaT : lejosT).push([x, z, i, d]); });
    const m = new T.MeshLambertMaterial({ map: tex, alphaTest: .4, side: T.DoubleSide, alphaToCoverage: true }), o = new T.Object3D(), col = new T.Color();
    m.onBeforeCompile = s => { s.uniforms.uNiebla = u.uNiebla; s.uniforms.uHoriz = u.uHoriz;
      s.vertexShader = 'attribute float oc; varying float vOc;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOc = oc;');
      s.fragmentShader = 'uniform float uNiebla; uniform vec3 uHoriz; varying float vOc;\n' + s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 geometryNormal = normal; { float q = smoothstep(.9, 1.3, length(vViewPosition)); if (fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00583)))) >= q) discard; }')
      // las agujas no se pierden de lejos: el borde se afila según el tamaño en pantalla
      .replace('#include <alphatest_fragment>', 'vec2 tx = vUv * vec2(2048., 1024.), d1 = dFdx(tx), d2 = dFdy(tx); float mm = max(0., .5 * log2(max(dot(d1, d1), dot(d2, d2)))), al0 = diffuseColor.a; float alfa = mix(clamp((al0 - .42) / max(fwidth(al0), .001) + .5, 0., 1.), clamp((al0 - .14) * (1.25 + mm * .10), 0., 1.), smoothstep(.2, 1.2, mm)); if (alfa < .08) discard; float dentro = vUv.x > .5 ? mix(.34, 1.12, smoothstep(.5, .92, vUv.x)) : 1.; diffuseColor.rgb *= dentro * vOc * (gl_FrontFacing || vUv.x < .5 ? 1. : .62);')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vUv, -.9);').replace('#include <output_fragment>', '#include <output_fragment>\nfloat dd = pow(length(vViewPosition) * uNiebla, 1.3) * .45; vec3 ex = exp(-dd * vec3(.62, .80, 1.12)); gl_FragColor.rgb = gl_FragColor.rgb * ex + pow(uHoriz, vec3(2.2)) * vec3(.80, .90, 1.05) * (1. - ex);\ngl_FragColor.a = alfa;'); };
    m.extensions = { derivatives: true };
    const prof = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: tex, alphaTest: .4, side: T.DoubleSide });
    [[cercaT, [arbol(0, movil ? 11 : 19, movil ? 2 : 3, azar(3)), arbol(1, movil ? 10 : 16, movil ? 2 : 3, azar(9))].map(copa)], [lejosT, [lejano(0), lejano(1)].map(copa)]].forEach(([L, gs], w) => gs.forEach((g, v) => {
      const S = L.filter((_, i) => i % gs.length === v), im = new T.InstancedMesh(g, m, S.length);
      S.forEach(([x, z, i, d], k) => { const r = (i * 7919 % 1000) / 1000, r2 = (i * 5381 % 1000) / 1000, s = Math.min(.62 + d * .55, .85 + r * .95); o.position.set(x, Y(muestra(x, z)) - .03, z); o.rotation.set((r2 - .5) * .07, r * 6.28, (r - .5) * .07); const an = .78 + ((i * 2741 % 1000) / 1000) * .5; o.scale.set(s * an, s * (.85 + r2 * .35), s * an); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, col.setHSL(.22 + r2 * .10, .20 + r * .10, .33 + r * .14)); });
      im.frustumCulled = false; im.receiveShadow = !w; im.castShadow = !w; im.customDepthMaterial = prof; scene.add(im); }));
  }
  await respira();

  /* ---------- rocas ---------- */
  const texR = new T.Texture(iRoca); texR.wrapS = texR.wrapT = T.RepeatWrapping; texR.encoding = T.sRGBEncoding; texR.anisotropy = 8; texR.needsUpdate = true;
  const texRN = new T.Texture(iRocaN); texRN.wrapS = texRN.wrapT = T.RepeatWrapping; texRN.anisotropy = 8; texRN.needsUpdate = true;
  const matRoca = new T.MeshStandardMaterial({ map: texR, normalMap: texRN, normalScale: new T.Vector2(1.2, 1.2), roughness: .92, color: 0x83878b });
  const roca = (s, det = 5) => { const a = azar(s), g = new T.IcosahedronGeometry(1, det), p = g.attributes.position, uv = g.attributes.uv, v = new T.Vector3(), pl = []; for (let i = 0; i < 13; i++) pl.push([new T.Vector3(a() * 2 - 1, a() * 2 - 1, a() * 2 - 1).normalize(), .62 + a() * .34]);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); let r = 1.05; pl.forEach(([n, d]) => { const c = n.dot(v); if (c > .05) { const q = d / c, h = Math.max(.10 - Math.abs(r - q), 0) / .10; r = Math.min(r, q) - h * h * .025; } }); r += (rui(v.x * .5 + s * .13, v.y * .5 + v.z * .37) - .5) * .13 + (rui(v.x * 1.7, v.y * 1.7 + v.z * 1.3) - .5) * .05; p.setXYZ(i, v.x * r, v.y * r, v.z * r); }
    g.computeVertexNormals();                                          // aristas suavizadas: media de normales por posición
    const n = g.attributes.normal, mm = new Map(), cl = i => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; for (let i = 0; i < p.count; i++) { const k = cl(i), q = mm.get(k) || new T.Vector3(); q.x += n.getX(i); q.y += n.getY(i); q.z += n.getZ(i); mm.set(k, q); }
    for (let i = 0; i < p.count; i++) { const q = mm.get(cl(i)).clone().normalize(); n.setXYZ(i, q.x, q.y, q.z); const ax = Math.abs(v.fromBufferAttribute(n, i - i % 3 + 0).x), ay = Math.abs(v.y), az = Math.abs(v.z); const P = [p.getX(i), p.getY(i), p.getZ(i)]; ax > ay && ax > az ? uv.setXY(i, P[2] * .6, P[1] * .6) : ay > az ? uv.setXY(i, P[0] * .6, P[2] * .6) : uv.setXY(i, P[0] * .6, P[1] * .6); } return g; };
  {
    const np = movil ? 260 : 760, gs = [3, 14, 27, 41].map(s => roca(s, movil ? 3 : 5)), L = gs.map(() => []), o = new T.Object3D(), c2 = new T.Color();
    for (let i = 0; i < np; i++) { const r = k => { const v = Math.sin(i * 12.9 + k * 78.2) * 43758.5; return v - Math.floor(v); };
      const t = .12 + r(1) * .88, c = ruta.getPointAt(t), a = r(2) * 6.28, d = .16 + r(3) * r(3) * 4.6, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, dr = Math.abs(dRuta(x, z)); if (Math.hypot(x - medio.x, z - medio.z) < 2.1 || (t > .97 && d < .7)) continue;
      const s = Math.min((.018 + r(4) ** 4 * .17) * (.6 + t * .7), Math.max(.012, (dr - .06) * .55)); o.position.set(x, 0, z); enSuelo(o.position, -s * .36); o.scale.set(s, s * (.48 + r(5) * .36), s * (.75 + r(6) * .45)); o.rotation.set((r(7) - .5) * .8, r(8) * 6, (r(9) - .5) * .8); o.updateMatrix(); L[i % 4].push([o.matrix.clone(), .72 + r(10) * .4, r(11)]); }
    gs.forEach((g, k) => { const im = new T.InstancedMesh(g, matRoca, L[k].length); L[k].forEach(([m, b, w], i) => { im.setMatrixAt(i, m); im.setColorAt(i, c2.setRGB(b * (1 - w * .03), b, b * (1 + w * .04))); }); im.frustumCulled = false; im.castShadow = im.receiveShadow = true; scene.add(im); });
  }
  await respira();

  /* ---------- hierba 3D junto al camino ---------- */
  const matas = [];
  {
    const a = azar(77), P = [], K = [], I = []; for (let b = 0; b < (movil ? 6 : 9); b++) { const an = a() * 6.28, r = a() * .35, bx = Math.cos(an) * r, bz = Math.sin(an) * r, dir = a() * 6.28, cu = .25 + a() * .55, h = .55 + a() * .55, w = .055 + a() * .03, o = P.length / 3; for (let s = 0; s < 4; s++) { const t = s / 3, ww = w * (1 - t * .92), x = bx + Math.cos(dir) * cu * t * t, z = bz + Math.sin(dir) * cu * t * t; P.push(x - Math.sin(dir) * ww, h * t * (1 - cu * .25 * t), z + Math.cos(dir) * ww, x + Math.sin(dir) * ww, h * t * (1 - cu * .25 * t), z - Math.cos(dir) * ww); K.push(t, t); if (s) { const q = o + s * 2; I.push(q - 2, q - 1, q, q - 1, q + 1, q); } } }
    const gm = new T.ShaderMaterial({ uniforms: conLuces({}), lights: true, side: T.DoubleSide,
      vertexShader: SOMBRA_V + `attribute float k; attribute vec4 iP, iQ; varying float vK, vT, vA; varying vec3 vW; uniform float uT;
        void main(){ float c = cos(iQ.x), s = sin(iQ.x), d = distance(cameraPosition, iP.xyz); float e = iP.w * (1. - smoothstep(5.5, 8.5, d));
          vec3 p = vec3(position.x * c - position.z * s, position.y, position.x * s + position.z * c) * e; float v = sin(uT * 1.7 + iP.x * 2.1 + iP.z * 1.6) * .6 + sin(uT * 3.9 + iP.x * 7.) * .25; p.xz += vec2(.9, .45) * v * k * k * e * .22;
          vK = k; vT = iQ.y; vA = iP.y; vec4 worldPosition = vec4(iP.xyz + p, 1.); vW = worldPosition.xyz; vec3 transformedNormal = normalMatrix * vec3(0., 1., 0.); gl_Position = projectionMatrix * viewMatrix * worldPosition;
          #include <shadowmap_vertex>
        }`,
      fragmentShader: SOMBRA_F + `varying float vK, vT, vA; varying vec3 vW; uniform vec3 uAmb, uLuz; uniform float uNieve, uLuzI, uNiebla; ${CIELO}
        void main(){ vec3 g = mix(vec3(.17, .21, .10), vec3(.42, .47, .24), vK), s = mix(vec3(.32, .27, .15), vec3(.70, .62, .40), vK), c = mix(g, s, vT); float alti = vA / ${EX.toFixed(2)} + ${(BASE / 100).toFixed(1)}; ${COTA}
          c = mix(c, vec3(.88, .92, .98), smoothstep(cota - .6, cota + 1., alti) * (.25 + .6 * vK)); float so = getShadowMask(); vec3 V2 = vW - cameraPosition; float ds = length(V2); V2 /= ds;
          vec3 luz = uAmb * (.52 + .72 * vK) + uSolCol * so * (max(uSol.y, 0.) * .62 + .30 + .55 * pow(max(dot(V2, uSol), 0.), 4.) * vK) * (.45 + .55 * vK) * smoothstep(-.02, .12, uSol.y);
          float dl = distance(uLuz, vW); luz += vec3(1., .5, .2) * uLuzI * .75 / (1. + dl * dl * 1.5); c *= luz; c = mix(c, cielo(normalize(vec3(V2.x, max(V2.y, .015), V2.z))), 1. - exp(-pow(ds * uNiebla, 1.5))); ${SALE('c')} }` });
    const N = movil ? 9000 : 42000, TR = 44, cubos = Array.from({ length: TR }, () => []), r = azar(99);
    for (let i = 0; i < N; i++) { if (i % 10000 === 9999) await respira(); const t = r() * .93, c = ruta.getPointAt(t), an = r() * 6.28, d = .07 + Math.pow(r(), 1.5) * (movil ? 2 : 3.4), x = c.x + Math.cos(an) * d, z = c.z + Math.sin(an) * d, n2 = rui(x * .37 + .3, z * .37 + .3), n1 = rui(x * .11, z * .11); if (Math.abs(dRuta(x, z)) < .07 || Math.hypot(x - tienda.x, z - tienda.z) < 1.5) continue;
      const h = muestra(x, z); if (n2 * .55 + n1 * .35 + suave(clamp((h - 2250) / 550)) * .36 > .56 + r() * .12) continue; const m = normalEn(x, z); if (m.y < .66 + r() * .1) continue; cubos[Math.min(TR - 1, Math.floor(t * TR))].push([x, Y(h) - .006, z, (.05 + r() * .055) * (1 - clamp((h - 2100) / 900) * .45), r() * 6.28, clamp(rui(x * .06, z * .06) * 1.1 - .25 + r() * .55)]); }
    cubos.forEach((L, i) => { if (!L.length) return; const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('k', new T.Float32BufferAttribute(K, 1)); g.setIndex(I); g.setAttribute('iP', new T.InstancedBufferAttribute(new Float32Array(L.flatMap(q => q.slice(0, 4))), 4)); g.setAttribute('iQ', new T.InstancedBufferAttribute(new Float32Array(L.flatMap(q => [q[4], q[5], 0, 0])), 4)); g.instanceCount = L.length;
      const m = new T.Mesh(g, gm); m.frustumCulled = false; m.receiveShadow = true; const c = ruta.getPointAt((i + .5) / TR); enSuelo(c); m.userData.c = c; scene.add(m); matas.push(m); });
  }
  await respira();

  /* ---------- Núria ---------- */
  {
    const c = enSuelo(ruta.getPointAt(0)), g = new T.Group();
    malla(OBRA.nuria, new T.MeshStandardMaterial({ map: texI(iNuria), roughness: .9 }), 0, 0, 0, g); malla(OBRA.luces, new T.MeshBasicMaterial({ color: new T.Color(1.5, .78, .30), side: T.DoubleSide }), 0, 0, 0, g, false); g.scale.setScalar(.80);
    g.position.copy(c).add(new T.Vector3(1.1, -.03, .2)); enSuelo(g.position, -.04); g.rotation.y = -.5; scene.add(g);
    const lago = malla(new T.CircleGeometry(.75, 40), new T.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }', fragmentShader: `varying vec3 vP; uniform float uT; uniform sampler2D uR; ${CIELO} void main(){ vec3 V2 = normalize(vP - cameraPosition), g = texture2D(uR, vP.xz * .5 + uT * .01).rgb; vec3 N = normalize(vec3((g.g - .5) * .12, 1., (g.b - .5) * .12)); float f = .12 + .88 * pow(1. - max(dot(-V2, N), 0.), 4.); vec3 c = mix(vec3(.07, .17, .20), cielo(reflect(V2, N)), f); ${SALE('c')} }` }), 0, 0, 0, null, false); lago.rotation.x = -Math.PI / 2; lago.scale.set(1.3, .7, 1);
    lago.position.copy(c).add(new T.Vector3(1.7, 0, 1.3)); enSuelo(lago.position, .06); scene.add(lago);
  }

  /* ---------- camino que se va dibujando ---------- */
  const K = 1400, caminoU = { uA: { value: 0 }, uN: { value: 1 }, uC: { value: new T.Vector2(CAMPO + .004, CAMPO + 3.6 / LARGO) } };
  {
    const pos = [], t = [], l = [], ix = [], w = .026;
    for (let i = 0; i <= K; i++) { const k = i / K, c = ruta.getPointAt(k), d = ruta.getTangentAt(k);
      for (const s of [-1, 0, 1]) { const v = new T.Vector3(c.x - d.z * w * s, 0, c.z + d.x * w * s); enSuelo(v, .016); pos.push(v.x, v.y, v.z); t.push(k); l.push(s); }
      if (i < K) { const a = i * 3; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3, a + 1, a + 2, a + 4, a + 2, a + 5, a + 4); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('t', new T.Float32BufferAttribute(t, 1)); g.setAttribute('l', new T.Float32BufferAttribute(l, 1)); g.setIndex(ix);
    const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: caminoU, transparent: true, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      vertexShader: 'attribute float t, l; varying float vT, vD, vL; void main(){ vT = t; vL = l; vec4 p = modelViewMatrix * vec4(position, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying float vT, vD, vL; uniform float uA, uN; uniform vec2 uC; void main(){ if (vT > uC.x && vT < uC.y) discard; float h = step(vT, uA); float q = abs(fract(vT * ${(LARGO * 5).toFixed(1)}) - .5), r = 1. - smoothstep(.17, .20, q);
        float bo = 1. - smoothstep(mix(.45, .80, h), mix(.6, 1., h), abs(vL)); float a = .95 * h * bo * (1. - smoothstep(30., 60., vD)); vec3 c = mix(vec3(1.), vec3(1., .40, .20), h); c = mix(c, vec3(1., .85, .6), h * smoothstep(.015, 0., uA - vT) * .8); gl_FragColor = vec4(pow(c * uN, vec3(2.2)) * mix(1., 1.35, h), a); }` }));
    m.frustumCulled = false; m.renderOrder = 5; scene.add(m);
  }

  /* ---------- banderín ---------- */
  // tela de nailon: trama, dobladillo cosido junto al mástil, costuras en los bordes y algo de desgaste en la punta
  const tela = lienzo(512, 256, g => { const a = azar(21); g.fillStyle = '#d4461a'; g.fillRect(0, 0, 512, 256);
    const gr = g.createLinearGradient(0, 0, 512, 0); gr.addColorStop(0, 'rgba(90,20,0,0)'); gr.addColorStop(.75, 'rgba(255,215,170,.06)'); gr.addColorStop(1, 'rgba(255,225,190,.16)'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 512; i += 2) { g.fillStyle = `rgba(0,0,0,${.035 + a() * .03})`; g.fillRect(i, 0, 1, 256); }
    for (let i = 0; i < 256; i += 2) { g.fillStyle = `rgba(255,255,255,${.02 + a() * .025})`; g.fillRect(0, i, 512, 1); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${a() < .5 ? '60,15,0' : '255,230,200'},${.03 + a() * .05})`; g.fillRect(a() * 512, a() * 256, 1 + a() * 3, 1); }
    g.fillStyle = 'rgba(70,15,0,.30)'; g.fillRect(0, 0, 30, 256); g.fillStyle = 'rgba(255,240,220,.10)'; g.fillRect(4, 0, 6, 256);
    g.strokeStyle = 'rgba(60,12,0,.45)'; g.lineWidth = 1.2; g.setLineDash([5, 4]); [[32, 0, 32, 256], [0, 6, 512, 6], [0, 250, 512, 250], [506, 0, 506, 256]].forEach(([x1, y1, x2, y2]) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }); });
  tela.wrapS = tela.wrapT = T.ClampToEdgeWrapping;
  const haceBandera = (alto, w, h, fu = 1) => {
    const g = new T.Group(), met = mat('#c9ced3', { metalness: .75, roughness: .38 }); malla(new T.CylinderGeometry(.0055, .0075, alto, 12), met, 0, alto / 2, 0, g); malla(new T.SphereGeometry(.011, 12, 10), met, 0, alto + .004, 0, g);
    const gt = new T.PlaneGeometry(w, h, 44, 14); gt.translate(w / 2, 0, 0);
    const m = new T.MeshPhysicalMaterial({ color: 0xcfcfcf, map: tela, side: T.DoubleSide, roughness: .82, metalness: 0, sheen: .25, sheenRoughness: .5, sheenColor: new T.Color('#ffb48a') });
    // luz que atraviesa la tela cuando el sol está detrás
    m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <output_fragment>', 'outgoingLight += diffuseColor.rgb * diffuseColor.rgb * .04;\n#if NUM_DIR_LIGHTS > 0\n{ float tr = max(dot(-normal, directionalLights[0].direction), 0.); outgoingLight += diffuseColor.rgb * directionalLights[0].color * tr * tr * .16; }\n#endif\n#include <output_fragment>'); };
    const mt = malla(gt, m, 0, alto - h / 2 - .012, 0, g); mt.castShadow = true; const b = gt.attributes.position.array.slice();
    g.userData.ondea = s => { const p = gt.attributes.position; for (let i = 0; i < p.count; i++) { const x = Math.max(0, b[i * 3] / w), y = b[i * 3 + 1] / h, x2 = Math.pow(x, .85);
        // onda que viaja del mástil a la punta, más un aleteo rápido y arrugas finas en el borde libre
        const z = (Math.sin(x * 9 - s * 7.5 + y * 1.1) * .15 + Math.sin(x * 17 - s * 12.5 - y * 2.6) * .05 + Math.sin(x * 31 - s * 19 + y * 7) * .018 * x) * h * x2 * fu;
        const fx = x - (Math.sin(x * 9 - s * 7.5) * .5 + .5) * .035 * x;                    // al ondear, la tela no se estira: se encoge un poco
        p.setX(i, fx * w); p.setZ(i, z); p.setY(i, b[i * 3 + 1] * (1 - x * .06) - x * x * h * .16 + Math.sin(x * 7 - s * 6.2) * .035 * h * x + Math.sin(x * 23 - s * 15) * .01 * h * x * (y + .5)); }
      p.needsUpdate = true; gt.computeVertexNormals(); };
    g.userData.ondea(0); return g;
  };
  const PARADAS = [.09, .235, .375, .515, .655];      // punto de la ruta de cada etapa
  const banderas = PARADAS.map(t => { const c = ruta.getPointAt(t), d = ruta.getTangentAt(t), g = haceBandera(.5, .24, .14, 1.4); g.position.set(c.x - d.z * -.2, 0, c.z + d.x * -.2); enSuelo(g.position, -.02); g.scale.setScalar(.001); scene.add(g); return g; });

  /* ---------- excursionista: malla con huesos ---------- */
  const yo = new T.Group(), H2 = {}, ESC = .27, palos = [];
  {
    const n = new DataView(per).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(per, 4, n))); let o = 4 + n; const g = new T.BufferGeometry();
    g.setIndex(new T.BufferAttribute(new Uint32Array(per, o, h.i), 1)); o += h.i * 4;
    const q = new Uint16Array(per, o, h.v * 4), p = new Float32Array(h.v * 3); o += h.v * 8; for (let i = 0; i < h.v; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = h.mn[k] + q[i * 4 + k] / 65535 * (h.mx[k] - h.mn[k]);
    g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(per, o, h.v * 4), 4, true)); o += h.v * 4;
    const c = new Uint8Array(per, o, h.v * 4), cf = new Float32Array(h.v * 3); o += h.v * 4; for (let i = 0; i < h.v; i++) { const ao = .25 + .75 * c[i * 4 + 3] / 255; for (let k = 0; k < 3; k++) cf[i * 3 + k] = Math.pow(c[i * 4 + k] / 255, 2.2) * ao; }
    g.setAttribute('color', new T.BufferAttribute(cf, 3)); g.setAttribute('skinIndex', new T.BufferAttribute(new Uint8Array(per, o, h.v * 4), 4)); o += h.v * 4; g.setAttribute('skinWeight', new T.BufferAttribute(new Uint8Array(per, o, h.v * 4), 4, true)); o += h.v * 4; g.setAttribute('uv', new T.BufferAttribute(new Uint16Array(per, o, h.v * 2), 2, true));
    const tY = texI(iYo), tN = new T.Texture(iYoN); tY.flipY = tN.flipY = false; tN.anisotropy = 8; tN.needsUpdate = true;
    OBRA.persona = g; OBRA.moc = h.moc; const m = OBRA.personaM = new T.MeshStandardMaterial({ vertexColors: true, roughness: .74, map: tY, normalMap: tN, normalScale: new T.Vector2(1, -1) });
    // un filo de luz en el contorno, como a contraluz
    m.onBeforeCompile = s => { s.uniforms.uFilo = { value: u.uSolCol.value }; s.fragmentShader = 'uniform vec3 uFilo;\n' + s.fragmentShader.replace('#include <output_fragment>', 'outgoingLight += diffuseColor.rgb * uFilo * pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.) * .45;\n#include <output_fragment>'); };
    // el pelo brilla algo más que la ropa
    const mp = m.clone(); mp.roughness = .52; mp.onBeforeCompile = m.onBeforeCompile; g.addGroup(0, h.pelo, 0); g.addGroup(h.pelo, h.moc - h.pelo, 1); g.addGroup(h.moc, h.i - h.moc, 0);
    const sk = new T.SkinnedMesh(g, [m, mp]), hs = []; h.h.forEach(([nom, pa, ps]) => { const b = new T.Bone(); b.userData.p = new T.Vector3(...ps); b.name = nom; H2[nom] = b; hs.push(b); if (pa) { b.position.copy(b.userData.p).sub(H2[pa].userData.p); H2[pa].add(b); } else b.position.copy(b.userData.p); });
    sk.add(hs[0]); sk.bind(new T.Skeleton(hs)); sk.frustumCulled = false; sk.castShadow = sk.receiveShadow = true; yo.add(sk); yo.scale.setScalar(ESC); scene.add(yo);
    const car = mat('#c4ccd2', { metalness: .5, roughness: .35 }), neg = mat('#1d2329'), nar = mat('#ff6b3d');
    for (let i = 0; i < 2; i++) { const b = new T.Group(); malla(new T.CylinderGeometry(.0085, .0055, .72, 8), car, 0, -.74, 0, b); malla(new T.CylinderGeometry(.011, .009, .42, 8), nar, 0, -.24, 0, b); malla(new T.CylinderGeometry(.017, .014, .15, 10), neg, 0, .01, 0, b); malla(new T.SphereGeometry(.019, 10, 8), neg, 0, .09, 0, b); malla(new T.CylinderGeometry(.034, .026, .012, 12), neg, 0, -1.02, 0, b); yo.add(b); palos.push(b); }
  }
  const sombra = malla(new T.PlaneGeometry(.42, .42), new T.MeshBasicMaterial({ transparent: true, depthWrite: false, map: lienzo(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.62)'); r.addColorStop(.45, 'rgba(0,0,0,.28)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }) }), 0, 0, 0, null, false); sombra.renderOrder = 6; scene.add(sombra);

  const GR = Math.PI / 180, cam1 = (f, c, w) => { let d = (f - c) % 6.28318; if (d > 3.14159) d -= 6.28318; if (d < -3.14159) d += 6.28318; return Math.exp(-d * d / (w * w)); };
  const mano = new T.Vector3(), abajo = new T.Vector3(0, -1, 0), dir = new T.Vector3();
  const pierna = (l, f, k, sube) => {                  // ciclo de la marcha: apoyo, impulso y vuelo
    const h = (9 + 23 * Math.cos(f) + sube * 14 * Math.max(0, Math.cos(f - .5))) * k, r = (7 + 13 * cam1(f, .75, .6) + (52 + sube * 16) * cam1(f, 4.55, .95)) * k, pie = (-17 * cam1(f, .05, .5) + 44 * cam1(f, 3.75, .6) + 8 * cam1(f, 5.2, .6)) * k;
    H2['muslo' + l].rotation.x = -h * GR; H2['rodilla' + l].rotation.x = r * GR; H2['pie' + l].rotation.x = (pie - (r - h)) * GR; H2['punta' + l].rotation.x = -Math.max(0, pie) * .6 * GR;
    return .415 * Math.cos(h * GR) + .405 * Math.cos((r - h) * GR) + .10 * Math.cos(pie * GR) + (pie > 0 ? .11 * Math.sin(pie * GR) : -.05 * Math.sin(pie * GR));
  };
  const ponPalos = ver => ['I', 'D'].forEach((l, i) => { const p = palos[i]; p.visible = ver; if (!ver) return; H2['mano' + l].getWorldPosition(mano); yo.worldToLocal(mano); p.position.copy(mano).add(dir.set(0, -.03, .03)); dir.set((i ? -.10 : .10), -1, -.42 + p.userData.f * .5).normalize(); p.quaternion.setFromUnitVectors(abajo, dir); });
  const anda = (dist, k, sube, t) => {                  // el paso depende de lo recorrido, como las ruedas de un coche
    const f = dist * 13, s = Math.sin(f), c = Math.cos(f), q = 1 - k, aire = Math.sin(t * 1.7) * q;
    const a = Math.max(pierna('I', f, k, sube), pierna('D', f + Math.PI, k, sube)); H2.cadera.position.y = .95 - (.925 - a) - .002; H2.cadera.position.x = s * .016 * k;
    H2.cadera.rotation.set(.04 * k, c * .10 * k, -s * .035 * k); H2.espalda.rotation.set((.07 + sube * .16) * k + .03 + aire * .006, -c * .07 * k, s * .03 * k); H2.pecho.rotation.set(.03 * k + aire * .012, -c * .10 * k, 0);
    H2.cuello.rotation.set(-.04 * k, c * .04 * k, 0); H2.cabeza.rotation.set(-(.06 + sube * .08) * k - q * .10, c * .03 * k + Math.sin(t * .45) * .22 * q, 0);
    [['I', -1], ['D', 1]].forEach(([l, g], i) => { const b = g * c * k; H2['hombro' + l].rotation.set(-.30 * k - .12 - b * .34, 0, (i ? -1 : 1) * .02); H2['codo' + l].rotation.set(-(.95 * k + .55 * q) - b * .20, 0, 0); H2['mano' + l].rotation.set(.35, 0, 0); palos[i].userData.f = b * .8 + .5 * q; });
    yo.updateMatrixWorld(true); ponPalos(true);
  };
  const celebra = t => {
    anda(0, 0, 0, t); ponPalos(false); H2.espalda.rotation.x = -.05; H2.pecho.rotation.set(-.05, Math.sin(t * .6) * .05, 0); H2.cabeza.rotation.set(-.12, Math.sin(t * .5) * .30, 0);
    H2.hombroD.rotation.set(0, 0, -2.35 + Math.sin(t * 2.6) * .07); H2.codoD.rotation.set(0, 0, -.35 + Math.sin(t * 2.6 + .5) * .24); H2.hombroI.rotation.set(.1, 0, .10); H2.codoI.rotation.set(-.35, 0, 0);
  };

  /* ---------- campamento ---------- */
  enSuelo(tienda); const camp = new T.Group(); camp.position.copy(tienda); camp.rotation.y = Math.atan2(-tan.x, -tan.z); scene.add(camp);   // la puerta (+z) mira hacia quien llega
  const AN = .74, AL = .98, FO = 1.7;                   // medio ancho, alto, fondo
  const lonaM = mat('#f26a35', { emissive: lin('#ff7a35'), emissiveIntensity: 0, side: T.DoubleSide, roughness: .95, map: texI(iLona), vertexColors: true });
  // el color de los vértices es la luz del farol que atraviesa la tela, con sus pliegues
  lonaM.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb * vColor.rgb * texture2D(map, vUv).rgb;'); };
  const puertas = [], mueve = [];
  {
    const a = [-AN, 0, 0], b = [AN, 0, 0], c = [0, AL, 0], a2 = [-AN, 0, -FO], b2 = [AN, 0, -FO], c2 = [0, AL * .93, -FO];
    ['faldon_izq', 'faldon_der', 'fondo'].forEach(n => malla(OBRA[n], lonaM, 0, 0, 0, camp));
    const fondo = malla(new T.PlaneGeometry(AN * 2, FO, 1, 1), mat('#2b3440', { side: T.DoubleSide, map: tela }), 0, .02, -FO / 2, camp); fondo.rotation.x = -Math.PI / 2;
    const cost = mat('#ffd2b5', { emissive: lin('#8a4a26'), emissiveIntensity: .12 }), cuer = mat('#e8dcc4'); const barra = (p, q, r = .009, m = cost) => { const v1 = new T.Vector3(...p), v2 = new T.Vector3(...q), o = malla(new T.CylinderGeometry(r, r, v1.distanceTo(v2), 8), m, 0, 0, 0, camp); o.position.copy(v1).lerp(v2, .5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v2.clone().sub(v1).normalize()); };
    barra(a, c, .007); barra(b, c, .007); barra(a2, c2, .006); barra(b2, c2, .006); { const cu = k => [0, AL * (1 - .07 * k) - .030 * Math.sin(Math.PI * k) + .002, -FO * k]; for (let k = 0; k < 10; k++) barra(cu(k / 10), cu((k + 1) / 10), .006); } [-1, 1].forEach(q => [.33, .67].forEach(k => { const y = AL * (1 - .07 * k); barra([q * (AN * .54 + .045), y * .46 + .02, -FO * k], [q * (AN + .42), 0, -FO * k], .003, cuer); barra([q * (AN + .42), -.03, -FO * k], [q * (AN + .435), .06, -FO * k], .006, mat('#9aa4ad', { metalness: .6, roughness: .4 })); })); [[a, [-AN - .45, 0, .3]], [b, [AN + .45, 0, .3]], [a2, [-AN - .4, 0, -FO - .3]], [b2, [AN + .4, 0, -FO - .3]]].forEach(([p, q]) => { barra([p[0] * .62, AL * .37, p[2]], q, .0035, cuer); barra([q[0], -.03, q[2]], [q[0] * 1.03, .06, q[2]], .007, mat('#9aa4ad', { metalness: .6, roughness: .4 })); });
    [-1, 1].forEach(s => { const g = new T.Group(), eje = new T.Vector3(-s * AN, AL, 0).normalize(); g.position.set(s * AN, 0, .006); malla(OBRA[s < 0 ? 'puerta_izq' : 'puerta_der'], lonaM, 0, 0, 0, g); camp.add(g); puertas.push({ g, eje, s }); });
    // dentro: caja de madera, portátil, farol, saco y petate
    const mad = mat('#8a5f3c', { map: lienzo(256, 256, g => { g.fillStyle = '#c9a27a'; g.fillRect(0, 0, 256, 256); const r = azar(4); for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(${60 + r() * 50},${35 + r() * 30},15,${.08 + r() * .2})`; g.lineWidth = .6 + r() * 1.6; const y = r() * 256; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + r() * 8 - 4, 170, y + r() * 8 - 4, 256, y); g.stroke(); } }) });
    for (let i = 0; i < 3; i++) malla(caja(.62, .058, .02), mad, 0, .035 + i * .066, -1.01, camp); [-1, 1].forEach(s => { malla(caja(.035, .19, .37), mad, s * .29, .1, -1.2, camp); }); malla(caja(.58, .17, .02), mad, 0, .1, -1.39, camp); for (let i = 0; i < 4; i++) malla(caja(.64, .016, .099), mad, 0, .202, -1.045 - i * .103, camp);
    malla(OBRA.saco, new T.MeshStandardMaterial({ vertexColors: true, roughness: .5, side: T.DoubleSide }), -.45, .022, -.22, camp);
    malla(new T.BoxGeometry(.36, .018, 1.16), mat('#39454f', { roughness: 1 }), -.45, .030, -.76, camp);
    { // la mochila es la misma que lleva puesta
      const g0 = OBRA.persona, ix = g0.index.array, I = ix.slice(OBRA.moc);
      const g = new T.BufferGeometry(); ['position', 'normal', 'color', 'uv'].forEach(n => g.setAttribute(n, g0.attributes[n])); g.setIndex(new T.BufferAttribute(I, 1)); const b = malla(g, OBRA.personaM, .47, -.275, -1.02, camp); b.scale.setScalar(.33); b.rotation.set(-.10, Math.PI - .5, 0); b.position.x += .03; }
    const met = mat('#2a3036', { metalness: .5, roughness: .4 }); malla(new T.CylinderGeometry(.034, .038, .016, 20), met, .24, .218, -1.28, camp); malla(new T.CylinderGeometry(.025, .025, .06, 20), new T.MeshBasicMaterial({ color: new T.Color(2.6, 1.7, .85) }), .24, .256, -1.28, camp, false); malla(new T.CylinderGeometry(.018, .034, .018, 20), met, .24, .294, -1.28, camp); const asa = malla(new T.TorusGeometry(.024, .003, 8, 20, Math.PI), met, .24, .302, -1.28, camp);
    const tec = lienzo(512, 320, g => { g.fillStyle = '#aeb6bd'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#14181c'; for (let f = 0; f < 5; f++) for (let k = 0; k < 14; k++) { if (f === 4 && k > 3 && k < 10) { if (k === 4) g.fillRect(24 + k * 33.4, 20 + f * 31, 33.4 * 6 - 5, 26); continue; } g.fillRect(24 + k * 33.4, 20 + f * 31, 28, 26); } g.fillStyle = '#9ba3ab'; g.fillRect(170, 196, 172, 104); });
    const alu = mat('#aab2ba', { metalness: .55, roughness: .38 }); malla(caja(.36, .010, .23), alu, 0, .216, -1.125, camp); const tk = malla(new T.PlaneGeometry(.355, .222), new T.MeshStandardMaterial({ map: tec, roughness: .5, metalness: .2 }), 0, .2215, -1.125, camp); tk.rotation.x = -Math.PI / 2;
  }
  const PW = .36, PH = .225, pant = new T.Group(); pant.position.set(0, .222, -1.24); pant.rotation.x = -.16; camp.add(pant);
  const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 1000; const cx = cv.getContext('2d'), tp = new T.CanvasTexture(cv); tp.anisotropy = 8;   // lineal a propósito: subir un lienzo sRGB cuesta ~20 ms en Chrome; se decodifica en el shader cx.scale(1.25, 1.25);
  malla(caja(PW + .014, PH + .014, .007), mat('#1a1f24', { roughness: .4 }), 0, PH / 2 + .004, -.0055, pant);
  const mCristal = new T.MeshBasicMaterial({ map: tp, toneMapped: false }), funde = { value: 0 };   // el fundido al fondo se hace aquí, sin redibujar el lienzo
  mCristal.onBeforeCompile = sh => { sh.uniforms.uFunde = funde; sh.uniforms.uFondo = { value: lin('#0c1116') }; sh.fragmentShader = 'uniform float uFunde; uniform vec3 uFondo;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(pow(diffuseColor.rgb, vec3(2.2)), uFondo, uFunde);'); };
  const cristal = malla(new T.PlaneGeometry(PW, PH), mCristal, 0, PH / 2 + .004, .001, pant, false);
  let textoPrev = '';
  const pantalla = k => {   // terminal que se escribe con el scroll y acaba fundiéndose con el fondo de la web
    funde.value = tramo(k, .82, .98);
    const c1 = 'ls proyectos/', c2 = './abrir.sh', n1 = Math.floor(tramo(k, 0, .2) * c1.length), n2 = Math.floor(tramo(k, .5, .7) * c2.length);
    const clave = [n1, k < .24, [0, 1, 2, 3].filter(i => k > .26 + i * .05).length, k > .48, n2].join();   // solo se redibuja si cambia el texto
    if (clave === textoPrev) return; textoPrev = clave;
    cx.fillStyle = '#0c1116'; cx.fillRect(0, 0, 1280, 800);
    const l = (t, x, y, c, s = 38) => { cx.fillStyle = c; cx.font = `500 ${s}px "IBM Plex Mono",monospace`; cx.fillText(t, x, y); };
    l('oriol@campamento:~$', 90, 190, '#5ec4b6'); l(c1.slice(0, n1) + (k < .24 ? '▍' : ''), 560, 190, '#eef2f5');
    [['cimas/', 'mapa 3D de montañas'], ['mis-finanzas/', 'cuentas en el móvil'], ['lester/', 'asistente de voz'], ['mandotv/', 'mando para la tele']].forEach(([a, b], i) => { if (k > .26 + i * .05) { l(a, 90, 280 + i * 68, '#ff6b3d'); l(b, 560, 280 + i * 68, '#8b98a5'); } });
    if (k > .48) { l('oriol@campamento:~$', 90, 580, '#5ec4b6'); l(c2.slice(0, n2) + '▍', 560, 580, '#eef2f5'); }
    tp.needsUpdate = true;
  };
  // hoguera: llamas dibujadas con ruido, leña y piedras
  const hog = new T.Group(); hog.position.set(1.15, 0, 1.05); camp.add(hog); const fuU = { uT: u.uT, uR: u.uR, uF: { value: 0 } };
  { const len = mat('#3d281b', { roughness: 1 }), gp = [roca(5, 3), roca(19, 3)]; for (let i = 0; i < 6; i++) { const t = malla(new T.CylinderGeometry(.014, .019, .25, 9), len, Math.cos(i * 1.05) * .035, .062, Math.sin(i * 1.05) * .035, hog); t.rotation.set(0, -i * 1.05, .95, 'YXZ'); } for (let i = 0; i < 11; i++) { const a = i / 11 * 6.28, p = malla(gp[i % 2], matRoca, Math.cos(a) * .175, .018, Math.sin(a) * .175, hog); p.scale.set(.044 + (i % 3) * .006, .036, .04); p.rotation.y = i * 2; } }
  const fuego2 = [0, 1.05, 2.1].map(r => { const g = new T.PlaneGeometry(.30, .40); g.translate(0, .19, 0); const o = malla(g, new T.ShaderMaterial({ uniforms: fuU, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vU; uniform float uT, uF; uniform sampler2D uR; void main(){ vec2 p = vU; float n = texture2D(uR, vec2(p.x * .28 + ${r.toFixed(2)}, p.y * .22 - uT * .42)).r, m = texture2D(uR, vec2(p.x * .7 + ${r.toFixed(2)}, p.y * .5 - uT * .75)).r; float x = (p.x - .5) * 2. + (n - .5) * 1.1 * p.y; float f = 1. - abs(x) / (.72 * pow(1. - p.y, .7) + .02); f = f * (1. - p.y * .75) + (m - .55) * .9 * p.y; f *= smoothstep(0., .08, p.y) * smoothstep(1., .65, p.y); float a = smoothstep(.05, .45, f) * uF; vec3 c = mix(vec3(1.5, .20, .02), vec3(2.4, 1.25, .32), smoothstep(.2, .75, f)); gl_FragColor = vec4(c * a * .62, a); }` }), 0, .03, 0, hog, false); o.rotation.y = r; return o; });
  const chis = (() => { const n = 46, s = new Float32Array(n * 3).map(() => Math.random()), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(s, 3)); const p = new T.Points(g, new T.ShaderMaterial({ uniforms: fuU, transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'uniform float uT, uF; varying float vA; void main(){ float t = fract(uT * (.16 + position.y * .16) + position.x * 7.); vec3 p = vec3(sin(position.z * 40. + t * 5.) * (.05 + t * .16), .08 + t * 1.15, cos(position.x * 50. + t * 4.) * (.05 + t * .16)); vA = (1. - t) * uF; vec4 q = modelViewMatrix * vec4(p, 1.); gl_PointSize = clamp(11. / -q.z, 1., 6.); gl_Position = projectionMatrix * q; }', fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(2.6, .95, .25) * vA, smoothstep(.5, .1, d) * vA); }' })); p.frustumCulled = false; hog.add(p); return p; })();

  /* ---------- nubes ---------- */
  const nubes = [];
  {
    const tn = lienzo(256, 128, g => { const a = azar(13); for (let i = 0; i < 90; i++) { const t = a() * 6.28, r = Math.sqrt(a()), x = 128 + Math.cos(t) * r * 84, y = 70 + Math.sin(t) * r * 26 - (1 - r) * 12, R = 14 + (1 - r) * 22, q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, 'rgba(255,255,255,.13)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 128); } });
    const N = movil ? 14 : 30;
    for (let i = 0; i < N; i++) { const r = k => { const v = Math.sin(i * 91.7 + k * 47.3) * 9631.7; return v - Math.floor(v); };
      const s = new T.Sprite(new T.SpriteMaterial({ map: tn, transparent: true, depthWrite: false, opacity: 0 })), a = i / N * 6.28 + r(1) * .4, d = 17 + r(2) * 28;
      s.position.set(Math.cos(a) * d, Y(2120 + r(3) * 420), Math.sin(a) * d); const e = 12 + r(4) * 15; s.scale.set(e * 1.6, e * .62, 1); s.userData = { x: s.position.x, v: .12 + r(5) * .25, o: .35 + r(6) * .35 }; scene.add(s); nubes.push(s); }
  }

  /* ---------- cumbre ---------- */
  // hecha en Blender: nieve esculpida, piedras y un panorama con mar de nubes, todo con la misma luz
  const cimaG = new T.Group(), soloSubida = [], CM = {}; cimaG.visible = false;
  { const n = new DataView(cimaB).getUint32(0, true), b0 = 4 + n; JSON.parse(new TextDecoder().decode(new Uint8Array(cimaB, 4, n))).forEach(h => { if (h.n === 'datos') { Object.assign(CM, h); return; } let o = b0 + h.o; const g = new T.BufferGeometry(), q = new Uint16Array(cimaB, o, h.v * 4), p = new Float32Array(h.v * 3); o += h.v * 8;
    for (let i = 0; i < h.v; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = h.mn[k] + q[i * 4 + k] / 65535 * (h.mx[k] - h.mn[k]);
    g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('normal', new T.BufferAttribute(new Int8Array(cimaB, o, h.v * 4), 4, true)); o += h.v * 4; g.setAttribute('uv', new T.BufferAttribute(new Uint16Array(cimaB, o, h.v * 2), 2, true)); o += h.v * 4; g.setIndex(new T.BufferAttribute(new Uint16Array(cimaB, o, h.i), 1)); CM[h.n] = g; }); }
  const cumbre = enSuelo(ruta.getPointAt(1)), gran = haceBandera(.74, .27, .17, 1.6); cimaG.position.copy(cumbre);
  {
    const lisa = (i, an) => { const t = new T.Texture(i); t.flipY = false; t.encoding = T.sRGBEncoding; t.anisotropy = an; t.needsUpdate = true; return t; };
    // el panorama, en el infinito
    const pano = new T.Mesh(new T.SphereGeometry(150, 48, 32), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: { t: { value: lisa(iCima, 8) }, uT: u.uT, uR: u.uR },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }',
      fragmentShader: `varying vec3 vD; uniform sampler2D t, uR; uniform float uT; void main(){ vec3 d = normalize(vD); float lo = atan(d.z, d.x), la = asin(d.y);
        vec2 q = vec2((lo + 1.3962634) / 2.7925268, (.7853982 - la) / 1.2217305);
        vec3 c = texture2D(t, clamp(q, .001, .999)).rgb * ${(2.5).toFixed(1)}; vec3 S = vec3(${CM.sol.map(v => v.toFixed(5)).join()}); float s = max(dot(d, S), 0.);
        c += vec3(1., .74, .46) * (smoothstep(.99988, .99995, s) * 26. + pow(s, 3200.) * 1.4); gl_FragColor = vec4(c, 1.); }` }));
    pano.frustumCulled = false; pano.renderOrder = -5; cimaG.add(pano);
    const nm = new T.ShaderMaterial({ lights: true, transparent: true, extensions: { derivatives: true }, uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.lights), t: { value: lisa(iNieve, 16) }, uR: u.uR, uSol: u.uSol },
      vertexShader: SOMBRA_V + `varying vec3 vP, vN, vL; varying vec2 vU; void main(){ vU = uv; vL = position; vec4 worldPosition = modelMatrix * vec4(position, 1.); vP = worldPosition.xyz; vN = normal; vec3 transformedNormal = normalMatrix * normal; gl_Position = projectionMatrix * viewMatrix * worldPosition;
        #include <shadowmap_vertex>
        }`,
      fragmentShader: SOMBRA_F + `varying vec3 vP, vN, vL; varying vec2 vU; uniform sampler2D t, uR; uniform vec3 uSol; ${RUIDO}
        void main(){ vec3 c = texture2D(t, vU).rgb * 2.5; vec3 V2 = normalize(vP - cameraPosition); float ds = distance(vP, cameraPosition), cerca = 1. - smoothstep(1.2, 3.6, ds);
          float g1 = texture2D(uR, vL.xz * 2.3).r * .6 + texture2D(uR, vL.zx * 7.1 + .4).r * .4; c *= 1. + (g1 - .5) * .22 * cerca;                // grano fino que la textura no llega a tener
          float sol = smoothstep(.62, .95, c.r / max(c.b, .001)); c *= mix(vec3(1.), mix(vec3(.36, .50, .78), vec3(1.), getShadowMask()), sol);      // la sombra de quien está encima
          float br = pow(max(dot(reflect(V2, normalize(vN + vec3(g1 - .5, 0., .5 - g1) * .25)), uSol), 0.), 10.); c += vec3(1., .70, .42) * br * .22 * sol;
          vec2 k = floor(vL.xz * 420.); float h = h21(k), w = h21(k + 7.3); float ch = step(.9972, h) * pow(max(0., sin(w * 40. + dot(V2, vec3(91., 37., 63.)) * (3. + w * 4.))), 12.); c += vec3(1., .86, .68) * ch * 2.6 * sol * smoothstep(4.5, 1.2, ds);      // cristales que destellan
          float r = max(abs(vL.x), abs(vL.z)); gl_FragColor = vec4(c, 1. - smoothstep(${(CM.lado * .86).toFixed(2)}, ${(CM.lado * .99).toFixed(2)}, r)); }` });
    const nv = new T.Mesh(CM.nieve, nm); nv.receiveShadow = true; nv.frustumCulled = false; nv.renderOrder = 1; cimaG.add(nv);
    const pm = new T.ShaderMaterial({ uniforms: { t: { value: lisa(iPiedra, 8) } }, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 vU; uniform sampler2D t; void main(){ gl_FragColor = vec4(texture2D(t, vU).rgb * 2.5, 1.); }' });
    const pd = new T.Mesh(CM.piedras, pm); pd.frustumCulled = false; pd.renderOrder = 2; cimaG.add(pd);
    gran.position.set(CM.hito[0], CM.hito[1] - .03, CM.hito[2]); gran.rotation.y = -1.05; cimaG.add(gran);
    // nieve que levanta el viento
    const n = movil ? 500 : 1100, P = new Float32Array(n * 3), r = azar(77); for (let i = 0; i < n; i++) P.set([r(), r(), r()], i * 3); const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(P, 3));
    const pt = new T.Points(pg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: u.uT, e: { value: 1 } },
      vertexShader: `uniform float uT, e; varying float vA; void main(){ vec3 q = position; float v = .5 + q.y; vec3 p = vec3(fract(q.x - uT * .030 * v) * 8. - 4.5, 0., fract(q.z + uT * .055 * v) * 8. - 4.); p.y = -.058 * p.z * p.z + .02 + pow(q.y, 3.) * .58 + sin(uT * 1.3 * v + q.x * 40.) * .03;
        vec4 m = viewMatrix * modelMatrix * vec4(p, 1.); gl_Position = projectionMatrix * m; float d = -m.z; gl_PointSize = clamp(e * (.004 + .005 * q.x) / d, 1., 5. * e / 900.); vA = smoothstep(.35, 1.1, d) * (1. - smoothstep(3., 4., abs(p.z))) * (.35 + .65 * q.z); }`,
      fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .80, .60) * vA * (1. - r * r) * .55, 1.); if (r > 1.) discard; }' }));
    pt.frustumCulled = false; pt.renderOrder = 6; cimaG.add(pt); CM.e = pt.material.uniforms.e;
  }
  const enCima = si => { if (cimaG.visible === si) return; if (si) { soloSubida.length = 0; scene.children.forEach(o => { if (o !== cimaG && o !== yo && !o.isLight && o !== sol.target) soloSubida.push([o, o.visible]); }); soloSubida.forEach(q => q[0].visible = false); } else soloSubida.forEach(q => q[0].visible = q[1]); cimaG.visible = si; };
  scene.add(cimaG);

  /* ---------- hora del día ---------- */
  const H = (p, cen, hor, solc, amb, az, el, nie, noche, linea, nubesO) => ({ p, cen: new T.Color(cen), hor: new T.Color(hor), solc: new T.Color(solc), amb: new T.Color(amb), az, el, nie, noche, linea, nubesO });
  const DIA = [
    H(0, '#1f4670', '#e8a27c', '#ffb489', '#7d94b8', 60, 13, .0125, .16, .12, .10),
    H(.09, '#2f5d86', '#f4b48c', '#ffbd8e', '#7d90ab', 70, 19, .012, .02, .10, .2),
    H(.22, '#2f6a9a', '#c3d8e2', '#ffe2c0', '#7f95ae', 110, 38, .011, 0, .06, .35),
    H(.40, '#2c6a9c', '#c4dce6', '#fff0da', '#8399b0', 170, 52, .010, 0, .05, .3),
    H(.54, '#3b618a', '#f0c796', '#ffc585', '#7a88a2', 250, 22, .013, 0, .06, .4),
    H(.635, '#2e3560', '#f57f48', '#ff8a50', '#6f6d92', 278, 9, .015, .12, .10, .45),
    H(.72, '#0a1424', '#263853', '#2a3f60', '#42557a', 290, 24, .016, 1, .14, .15),
    H(1, '#070d18', '#1f2e48', '#22344f', '#36486a', 290, 24, .017, 1, .14, .15)];
  const ALBA = H(0, '#3d5f8f', '#e9b48c', '#ffb27a', '#8fa0c4', 104, 9, .0095, 0, 0, .0);
  const tmp = H(0, '#000', '#000', '#000', '#000', 0, 0, 0, 0, 0, 0);
  const hora = (a, b, k) => { ['cen', 'hor', 'solc', 'amb'].forEach(c => tmp[c].copy(a[c]).lerp(b[c], k)); ['az', 'el', 'nie', 'noche', 'linea', 'nubesO'].forEach(c => tmp[c] = lerp(a[c], b[c], k)); return tmp; };
  const blanco = new T.Color('#fff'), foco = new T.Vector3();
  const pinta = h => {
    { const k = tramo(h.p, .12, .24), k2 = tramo(h.p, .46, .61); u.uCa.value = CIELOS[k2 > 0 ? 1 : 0]; u.uCb.value = CIELOS[k2 > 0 ? 2 : 1]; u.uGa.value = k2 > 0 ? 0 : .18; u.uCm.value = suave(k2 > 0 ? k2 : k); }
    u.uCenit.value.copy(h.cen); u.uHoriz.value.copy(h.hor); u.uSolCol.value.copy(h.solc); u.uAmb.value.copy(h.amb); u.uNoche.value = h.noche; u.uNiebla.value = h.nie; u.uLinea.value = h.linea;
    const a = h.az * GR, e = h.el * GR; u.uSol.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    sol.color.copy(h.solc).convertSRGBToLinear(); sol.intensity = 2.5 * (1 - h.noche * .35);
    // la cámara de sombras avanza a saltos de un píxel, para que no tiemblen
    const sc = sol.shadow.camera, px = (sc.right - sc.left) / sol.shadow.mapSize.x * 4; foco.set(Math.round(foco.x / px) * px, Math.round(foco.y / px) * px, Math.round(foco.z / px) * px);
    sol.target.position.copy(foco); sol.position.copy(foco).addScaledVector(u.uSol.value, 16);
    hemi.color.copy(h.amb).convertSRGBToLinear().multiplyScalar(3.6 - h.noche * 1.3); hemi.groundColor.set('#6d6a4c').multiply(h.amb).convertSRGBToLinear().multiplyScalar(2.4); caminoU.uN.value = 1 - h.noche * .25;
    nubes.forEach(s => { s.material.color.copy(h.hor).lerp(blanco, .5 * (1 - h.noche)).multiplyScalar(1 - h.noche * .55).convertSRGBToLinear(); s.material.opacity = h.nubesO * s.userData.o * .3; });
  };

  const pos = new T.Vector3(), mira = new T.Vector3(), v1 = new T.Vector3(), v2 = new T.Vector3(), q1 = new T.Vector3(), q2 = new T.Vector3();
  const LADO = [[0, 0, 0], [.085, 0, 0], [.13, -1, 1], [.20, -1, 1], [.245, 1, 1], [.325, 1, 1], [.36, -1, 1], [.435, -1, 1], [.47, 1, 1], [.55, 1, 1], [.585, -1, 1], [.655, -1, 1], [.69, 0, 0], [1, 0, 0]];
  const encuadra = p => { const [, x, y] = entre(LADO, p); movil && W < 861 ? cam.setViewOffset(W, Hh, 0, y * .15 * Hh, W, Hh) : cam.setViewOffset(W, Hh, x * .11 * W, 0, W, Hh); };
  const raton = { x: 0, y: 0, sx: 0, sy: 0 };
  if (!movil) addEventListener('pointermove', e => { raton.x = e.clientX / innerWidth - .5; raton.y = e.clientY / innerHeight - .5; }, { passive: true });

  const eY = new T.Vector3(0, 0, 1);
  const ponYo = t => {
    const c = ruta.getPointAt(t), d = ruta.getTangentAt(t); enSuelo(c, .008); yo.position.copy(c); yo.rotation.y = Math.atan2(d.x, d.z); foco.copy(c);
    sombra.position.copy(c); sombra.position.y += .016; sombra.quaternion.setFromUnitVectors(eY, normalEn(c.x, c.z, .1)); caminoU.uA.value = t; return (Y(muestra(c.x + d.x * .2, c.z + d.z * .2)) - c.y + .008) / .2;
  };
  const suelta = () => cimaG.visible || matas.forEach(m => m.visible = m.userData.c.distanceToSquared(cam.position) < 95);

  let tPrev = 0, marcha = 0;
  const dibujaSubida = (p, s) => {
    enCima(false);
    const t = rutaEn(p), pen = ponYo(t);
    marcha = lerp(marcha, clamp(Math.abs(t - tPrev) * 1400), .12); tPrev = t; anda(t * LARGO, Math.max(p >= FIN ? 0 : .55, marcha) * (1 - tramo(p, FIN - .008, FIN)), clamp(pen * .9, 0, 1), s);
    u.uNieve.value = .12 + tramo(p, .3, .7) * .42;
    let i = 0; while (i < DIA.length - 2 && p > DIA[i + 1].p) i++; if (p > .66) foco.lerp(tienda, tramo(p, .66, .72)); { const h = hora(DIA[i], DIA[i + 1], tramo(p, DIA[i].p, DIA[i + 1].p)); h.p = p; pinta(h); }
    banderas.forEach((b, k) => { const o = clamp((t - PARADAS[k] + .012) / .02), e = o <= 0 ? .001 : 1 + 2.7 * Math.pow(o - 1, 3) + 1.7 * Math.pow(o - 1, 2); b.scale.set(e, e, e); b.visible = o > 0; if (o > 0 && Math.abs(t - PARADAS[k]) < .12) b.userData.ondea(s + k); b.rotation.y = Math.atan2(cam.position.x - b.position.x, cam.position.z - b.position.z) + .75; });       // el viento la pone de tres cuartos
    // fuego, tienda y puertas
    const noche = suave(tramo(p, .6, .72)), par = .85 + Math.sin(s * 9) * .08 + Math.sin(s * 23) * .07; fuU.uF.value = noche; hog.visible = p > .45;
    hog.getWorldPosition(v1); v1.y += .22; const dentro = suave(tramo(p, .775, .85));
    q1.set(.04, .30, -.62); camp.localToWorld(q1); fuego.position.copy(v1).lerp(q1, dentro); fuego.intensity = 3.4 * noche * lerp(par, .34, dentro); fuego.distance = 7;
    u.uLuz.value.copy(v1); u.uLuzI.value = 1.7 * noche * par; lonaM.emissiveIntensity = .95 * noche * (1 - dentro * .12);
    const ab = suave(tramo(p, .735, .815)); puertas.forEach(d => d.g.quaternion.setFromAxisAngle(d.eje, d.s * -2.35 * ab));
    pantalla(tramo(p, .80, .965));
    // cámara siguiendo al que camina
    const [, az, dist, alto, ma, mf] = entre(CAM, p), r = rumbo(t), k = movil ? 1.25 : 1;
    pos.set(yo.position.x - Math.sin(r + az) * dist * k, yo.position.y + alto * k, yo.position.z - Math.cos(r + az) * dist * k);
    mira.set(yo.position.x + Math.sin(r) * mf, yo.position.y + ma, yo.position.z + Math.cos(r) * mf);
    pos.y = Math.max(pos.y, Y(muestra(pos.x, pos.z)) + .30);
    if (p < .70) { const m = suave(tramo(p, .09, .12)), fr = 1 - suave(tramo(p, .66, .70)); let y = pos.y; for (let q = 0; q < .9; q += .06) y = Math.max(y, (Y(muestra(lerp(pos.x, mira.x, q), lerp(pos.z, mira.z, q))) + lerp(.3 + dist * .035 * (1 - q), .24 * (1 - q) + .02, m) - (mira.y - .1 * m) * q) / (1 - q)); pos.y = lerp(pos.y, y, fr); }   // que ninguna loma tape la vista
    // entrada en la tienda: de fuera a la pantalla del portátil
    if (p > .66) {
      const asp = cam.aspect, tanf = Math.tan(cam.fov * Math.PI / 360), lleno = Math.min(PH / (2 * tanf), PW / (2 * tanf * asp)) * .93;
      cristal.getWorldPosition(v1); cristal.getWorldDirection(v2);
      const f0 = q1.set(.35, .62, 3.5), f1 = q2.set(0, .44, 1.25); camp.localToWorld(f0); camp.localToWorld(f1);
      const a = suave(tramo(p, .66, .745)), b = suave(tramo(p, .755, .845)), c = suave(tramo(p, .84, .955));
      const centro = new T.Vector3(0, .42, 0); camp.localToWorld(centro);
      pos.lerp(f0, a); mira.lerp(centro, a); pos.lerp(f1, b); mira.lerp(v1, b);
      pos.lerp(new T.Vector3().copy(v1).addScaledVector(v2, lleno), c); mira.copy(mira.lerp(v1, c));
    }
    const lejos = 1 - tramo(p, .7, .84);
    cam.position.copy(pos); cam.near = p > .74 ? .012 : .08; cam.far = p > .74 ? 260 : 400; cam.lookAt(mira); cam.translateX(raton.sx * .5 * lejos); cam.translateY(-raton.sy * .25 * lejos); if (lejos > 0) cam.lookAt(mira);
  };
  const dibujaCima = (q, s) => {
    const c = cumbre; enCima(true); sombra.visible = false; yo.position.set(c.x, c.y + CM.pie, c.z); foco.copy(yo.position);
    yo.rotation.y = 1.5; celebra(s); u.uLuzI.value = 0; fuego.intensity = 0; pinta(ALBA); gran.userData.ondea(s); CM.e.value = canvas.height * 1.3;
    const e = suave(clamp(q)), az = -1.78 + e * .33 + Math.sin(s * .07) * .05, dist = lerp(5.6, movil ? 4.8 : 3.1, e);
    pos.set(c.x + Math.sin(az) * dist, c.y + lerp(1.5, .62, e), c.z + Math.cos(az) * dist);
    mira.set(c.x, c.y + lerp(.45, movil ? 1.0 : .86, e), c.z); cam.near = .08; cam.far = 400; cam.position.copy(pos); cam.lookAt(mira); cam.translateX(raton.sx * .45); cam.translateY(-raton.sy * .2); cam.lookAt(mira);
  };

  /* ---------- acabado: brillo, rayos de sol, color ---------- */
  const pc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), ps2 = new T.Scene(), cuad = new T.Mesh(new T.PlaneGeometry(2, 2)); cuad.frustumCulled = false; ps2.add(cuad);
  const rt = (o = {}) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...o });
  const A0 = rt({ depthBuffer: true, samples: 4 }), B1 = rt(), B2 = rt(), C1 = rt(), C2 = rt(), R1 = rt();
  const paso = (f, un) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: un, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 vU; uniform sampler2D t; ' + f });
  const mBri = paso('uniform vec2 px; void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) c += min(texture2D(t, vU + px * (vec2(float(i & 1), float(i >> 1)) * 2. - 1.)).rgb, vec3(8.)); c *= .25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(.62, 1.5, l), 1.); }', { t: { value: null }, px: { value: new T.Vector2() } });
  const mBor = paso('uniform vec2 px; void main(){ vec3 c = texture2D(t, vU).rgb * .2270; c += (texture2D(t, vU + px * 1.385).rgb + texture2D(t, vU - px * 1.385).rgb) * .3162 + (texture2D(t, vU + px * 3.231).rgb + texture2D(t, vU - px * 3.231).rgb) * .0703; gl_FragColor = vec4(c, 1.); }', { t: { value: null }, px: { value: new T.Vector2() } });
  const mRay = paso('uniform vec2 s; uniform float f; void main(){ vec2 d = (s - vU) / 26.; vec2 p = vU; vec3 c = vec3(0.); float w = 1.; for (int i = 0; i < 26; i++) { c += texture2D(t, p).rgb * w; w *= .945; p += d; } gl_FragColor = vec4(c * f / 14., 1.); }', { t: { value: null }, s: { value: new T.Vector2() }, f: { value: 0 } });
  const mFin = paso(`uniform sampler2D b, c2, r; uniform float uT, vi, rf; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){ vec3 c = texture2D(t, vU).rgb + texture2D(b, vU).rgb * .20 + texture2D(c2, vU).rgb * .22 + texture2D(r, vU).rgb * rf;
      c *= 1.0; c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.);                // curva de película (ACES)
      c = mix(c * 12.92, 1.055 * pow(max(c, 0.0001), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c = mix(c, c * c * (3. - 2. * c), .10 * vi); float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1. - .06 * vi); c += (vec3(.012, .004, -.012) * smoothstep(.35, .9, l) + vec3(-.006, .002, .014) * (1. - smoothstep(0., .4, l))) * vi;
      vec2 q = vU - .5; c *= 1. - dot(q, q) * .42 * vi; c += (h(vU * 900. + fract(uT)) - .5) / 160.; gl_FragColor = vec4(c, 1.); }`, { t: { value: A0.texture }, b: { value: B1.texture }, c2: { value: C1.texture }, r: { value: R1.texture }, uT: u.uT, vi: { value: 1 }, rf: { value: 1 } });
  const pasa = (m, a, d) => { if (a) m.uniforms.t.value = a.texture; cuad.material = m; renderer.setRenderTarget(d); renderer.render(ps2, pc); };
  const borron = (a, b) => { const p = mBor.uniforms.px.value; p.set(1 / a.width, 0); pasa(mBor, a, b); p.set(0, 1 / a.height); pasa(mBor, b, a); };
  const pintaTodo = plano => {
    renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(A0); renderer.clear(); renderer.render(scene, cam); const sa = renderer.shadowMap.enabled; renderer.shadowMap.enabled = false;
    mBri.uniforms.px.value.set(1 / A0.width, 1 / A0.height); pasa(mBri, A0, B1); borron(B1, B2); borron(B1, B2); pasa(mBor, B1, C1); borron(C1, C2); borron(C1, C2); borron(C1, C2);
    v1.copy(cam.position).addScaledVector(u.uSol.value, 100).project(cam); const fr = v1.z < 1 && u.uNoche.value < .6 ? clamp(1.35 - Math.max(Math.abs(v1.x), Math.abs(v1.y))) : 0; mFin.uniforms.rf.value = fr > 0 ? (cimaG.visible ? .09 : .30) : 0;
    if (fr > 0) { mRay.uniforms.s.value.set(v1.x * .5 + .5, v1.y * .5 + .5); mRay.uniforms.f.value = fr; pasa(mRay, B1, R1); }
    mFin.uniforms.vi.value = 1 - plano; pasa(mFin, null, null); renderer.shadowMap.enabled = sa;
  };

  /* ---------- bucle ---------- */
  let W = 0, Hh = 0;
  const talla = () => { const w = innerWidth, h = canvas.clientHeight || innerHeight; if (w === W && h === Hh) return; W = w; Hh = h; renderer.setPixelRatio(calidad); renderer.setSize(w, h, false); const a = canvas.width, b = canvas.height, t = (r, k) => r.setSize(Math.max(2, a / k | 0), Math.max(2, b / k | 0)); t(A0, 1); t(B1, 4); t(B2, 4); t(R1, 4); t(C1, 14); t(C2, 14); cam.aspect = w / h; cam.fov = w < h ? 54 : 42; };
  addEventListener('resize', talla); talla();
  const mundo = window.mundo = { tapa: false, p: 0, altura: 0, listo: true, rutaEn, alturaEn: p => muestra(...(c => [c.x, c.z])(ruta.getPointAt(rutaEn(p)))), info: renderer.info, scene, renderer, sol, suelo };
  mundo.dibuja = (p, s = 5) => { talla(); u.uT.value = s; yo.visible = sombra.visible = !(p >= 0 && p > .8); p >= 0 ? (ps = p, dibujaSubida(p, s)) : dibujaCima(1, s); encuadra(p >= 0 ? p : 0); cam.updateMatrixWorld(); suelta(); pintaTodo(p >= 0 ? tramo(p, .9, .96) : 0); };
  // niveles de calidad: 0 todo; 1 sin sombras de los montes; 2 sin sombras y menos hierba; 3 lo justo
  const tope = Math.min(devicePixelRatio || 1, 1.5); let nivel = 0; matas.forEach(m => m.userData.n = m.geometry.instanceCount);
  const ponNivel = n => { nivel = mundo.nivel = n; n ? delete suelo.defines.ALTA : suelo.defines.ALTA = 1; suelo.needsUpdate = true; const t = n >= 2 ? 512 : n || movil ? 1024 : 2048; if (sol.shadow.mapSize.x !== t) { sol.shadow.mapSize.setScalar(t); if (sol.shadow.map) { sol.shadow.map.dispose(); sol.shadow.map = null; } }
    matas.forEach(m => m.geometry.instanceCount = Math.round(m.userData.n * [1, .8, .45, 0][n])); calidad = Math.min(tope, [9, 1.25, 1, .75][n]); W = 0; talla(); }; mundo.ponNivel = ponNivel;
  const mide = async () => { const g = renderer.getContext(), px = new Uint8Array(4), una = () => { mundo.dibuja(.04); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }; una(); await respira(); una(); let m = 1e9; for (let i = 0; i < 5; i++) { await respira(); const a = performance.now(); una(); m = Math.min(m, performance.now() - a); } return m; };
  let ps = null, qs = 0, op = -1, antes = 0, nf = 0, suma = 0, previa = null, fijo = false;
  function cuadro(ms) {
    requestAnimationFrame(cuadro); const s = ms / 1000, vh = innerHeight;
    const r = escena.getBoundingClientRect(), rc = cima.getBoundingClientRect();
    const p = clamp(-r.top / (r.height - vh)), q = clamp((vh - rc.top) / Math.max(1, Math.min(rc.height, vh * 1.1)));
    let o = 0, modo = 0;
    if (r.top < vh * .75 && r.bottom > vh * .2) { modo = 1; o = clamp((vh * .75 - r.top) / (vh * .6)) * (1 - tramo(p, .972, .998)); }
    else if (rc.top < vh * .9) { modo = 2; o = suave(clamp((vh * .9 - rc.top) / (vh * .55))); }
    if (o !== op) { op = o; canvas.style.opacity = o.toFixed(3); canvas.style.visibility = o > 0 ? 'visible' : 'hidden'; }
    mundo.tapa = o > .985; mundo.modo = modo;
    if (o <= 0) { ps = null; antes = 0; nf = suma = 0; return; }
    const dt = Math.min(.1, antes ? s - antes : .016); antes = s; if (++nf > 20) suma += dt;
    const a = 1 - Math.exp(-dt * 9); raton.sx = lerp(raton.sx, raton.x, a * .4); raton.sy = lerp(raton.sy, raton.y, a * .4);
    ps = ps === null || Math.abs(ps - p) > .3 ? p : lerp(ps, p, a); qs = lerp(qs, q, a); mundo.p = ps;
    u.uT.value = s; nubes.forEach(n => { n.position.x = n.userData.x + Math.sin(s * .05 * n.userData.v * 4) * 5; });
    yo.visible = sombra.visible = !(modo === 1 && ps > .8);
    modo === 1 ? dibujaSubida(ps, s) : dibujaCima(qs, s);
    encuadra(modo === 1 ? ps : 0); cam.updateMatrixWorld(); suelta(); pintaTodo(modo === 1 ? tramo(ps, .9, .96) : 0);
    // si el equipo no llega a 40 fps, baja la resolución; si bajarla no ayuda (navegador limitado a 30 fps), la recupera
    if (nf === 65) { const media = suma / 45; nf = suma = 0;
      if (previa) { if (media > previa.t * .88) { ponNivel(previa.n); fijo = true; } previa = null; }
      else if (!fijo && media > .022 && nivel < 3) { previa = { t: media, n: nivel }; ponNivel(nivel + 1); } }
  }
  canvas.addEventListener('webglcontextlost', () => alFallar && alFallar());
  pinta(DIA[0]); if (movil) ponNivel(1); await respira();
  // antes del primer dibujo: se piden ya todos los shaders (el driver los compila en paralelo) y se suben las texturas
  // de una en una, dejando pintar a la página entre medias; así el primer dibujo no congela la página casi un segundo
  { const tx = new Set(), mira = v => { if (v && v.isTexture && !v.isRenderTargetTexture) tx.add(v); };
    const hijos = scene.children.slice(), fijos = hijos.filter(o => { let l = false; o.traverse(x => { l = l || x.isLight; }); return l; });   // las luces se quedan: cambian el shader
    hijos.forEach(o => fijos.includes(o) || scene.remove(o));
    // la otra variante del suelo (con y sin ALTA) también se compila y se queda guardada: así bajar la calidad no congela la escena
    const otro = suelo.clone(); otro.defines = suelo.defines.ALTA ? {} : { ALTA: 1 }; const prueba = new T.Mesh(new T.PlaneGeometry(.01, .01), otro); prueba.frustumCulled = false; prueba.receiveShadow = true; mundo.sueloB = otro;
    const avisa = renderer.debug.checkShaderErrors; renderer.debug.checkShaderErrors = false;   // sin esto, three espera a que acabe cada shader
    for (const o of [null, prueba, ...hijos.filter(o => !fijos.includes(o))]) { if (o) scene.add(o); renderer.compile(scene, cam); await sigue(); if (o === prueba) scene.remove(o); }
    scene.children.sort((a, b) => hijos.indexOf(a) - hijos.indexOf(b));
    // espera a que el driver acabe cada shader sin bloquear la página
    const gl = renderer.getContext(), par = gl.getExtension('KHR_parallel_shader_compile');
    for (const pr of renderer.info.programs) { const t0 = performance.now(); while (par && !gl.getProgramParameter(pr.program, par.COMPLETION_STATUS_KHR) && performance.now() - t0 < 500) await pausa(); await cede(); }
    scene.traverse(o => [].concat(o.material || []).forEach(m => { Object.values(m).forEach(mira); m.uniforms && Object.values(m.uniforms).forEach(x => mira(x && x.value)); }));
    // las imágenes se descomprimen otra vez como ImageBitmap a partir del archivo, en otro hilo: subir un <img> a la tarjeta gráfica pasa por la CPU (hasta 200 ms la nieve)
    const voltea = await (async () => { try { const c = document.createElement('canvas'); c.width = 1; c.height = 2; const x = c.getContext('2d'); x.fillStyle = '#f00'; x.fillRect(0, 0, 1, 1); x.fillStyle = '#00f'; x.fillRect(0, 1, 1, 1);   // ¿sabe este navegador darle la vuelta?
      const b = await createImageBitmap(c, { imageOrientation: 'flipY' }), d = document.createElement('canvas'); d.width = 1; d.height = 2; const y = d.getContext('2d'); y.drawImage(b, 0, 0); return y.getImageData(0, 0, 1, 1).data[2] > 128; } catch (e) { return false; } })();
    const bm = await Promise.all([...tx].map(t => voltea && t.image instanceof HTMLImageElement ? createImageBitmap(t.image.archivo || t.image, { imageOrientation: t.flipY ? 'flipY' : 'none', premultiplyAlpha: t.premultiplyAlpha ? 'premultiply' : 'none' }).catch(() => null) : null));
    [...tx].forEach((t, i) => { if (bm[i]) { t.image = bm[i]; t.flipY = false; t.needsUpdate = true; } });
    for (const t of tx) { renderer.initTexture(t); await sigue(); }
    // cada objeto se dibuja una vez, aunque esté oculto o fuera de cámara: así su geometría ya está en la tarjeta gráfica
    // y el driver ha terminado de preparar su shader, y la primera subida después de recargar va igual que las siguientes
    const pr = new T.WebGLRenderTarget(64, 64), guarda = [];
    scene.traverse(o => { guarda.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    const solo = hijos.filter(o => !fijos.includes(o));
    for (const o of solo) { solo.forEach(x => x.visible = x === o); renderer.setRenderTarget(pr); renderer.render(scene, cam); await sigue(); }
    guarda.forEach(([o, v, f]) => { o.visible = v; o.frustumCulled = f; }); renderer.setRenderTarget(null); pr.dispose(); renderer.debug.checkShaderErrors = avisa; }
  { let ms = await mide(); if (ms > 60) ponNivel(3); else if (ms > 24) ponNivel(2); else if (ms > 14) ponNivel(Math.max(1, nivel)); mundo.ms = ms; mundo.nivel = nivel; ps = null; await respira();
    for (const q of [0, .03, .08, .15, .25, .35, .45, .55, .65, .75, .85, .95]) { mundo.dibuja(q, 5 + q * 40); await pausa(); }
     mundo.dibuja(.73); await respira(); dibujaCima(1, 5); renderer.compile(scene, cam); await pausa(); await pausa(); mundo.dibuja(-1); ps = null; }
  requestAnimationFrame(cuadro); alListo && alListo(mundo);
};
