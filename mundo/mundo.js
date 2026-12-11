/* La subida: el Puigmal en 3D, movido por el scroll.
   Relieve real (12 x 12 km), ruta desde Núria. 1 unidad = 100 m. */
window.iniciarMundo = async function ({ base, escena, cima, alFallar, alListo }) {
  const T = window.THREE, movil = innerWidth < 820 || matchMedia('(pointer: coarse)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
  const tramo = (p, a, b) => clamp((p - a) / (b - a)), suave = t => t * t * (3 - 2 * t);
  const EX = 1.45, BASE = 1900;                         // exageración vertical
  const canvas = document.getElementById('mundo');

  /* ---------- datos ---------- */
  const cargaImg = u => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
  const [datos, buf, foto] = await Promise.all([
    fetch(base + 'datos.json').then(r => { if (!r.ok) throw 0; return r.json(); }),
    fetch(base + 'relieve.bin').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }),
    cargaImg(base + 'foto.jpg')]);
  const M = datos.m, U = 120 / (M - 1), alt = Float32Array.from(new Uint16Array(buf), v => v / 10);

  const renderer = new T.WebGLRenderer({ canvas, antialias: !movil || devicePixelRatio < 2, powerPreference: 'high-performance' });
  renderer.outputEncoding = T.sRGBEncoding;
  let calidad = Math.min(devicePixelRatio || 1, movil ? 1.5 : 1.75);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .1, 400);

  /* ---------- relieve ---------- */
  const muestra = (x, z) => {
    const fx = clamp((x + 60) / U, 0, M - 1.001), fz = clamp((z + 60) / U, 0, M - 1.001), i = fx | 0, j = fz | 0, a = fx - i, b = fz - j, k = j * M + i;
    // mismo corte en triángulos que la malla, para que todo pise el suelo exacto
    const h00 = alt[k], h10 = alt[k + 1], h01 = alt[k + M], h11 = alt[k + M + 1];
    return a + b <= 1 ? h00 + (h10 - h00) * a + (h01 - h00) * b : h11 + (h01 - h11) * (1 - a) + (h10 - h11) * (1 - b);
  };
  const Y = h => (h - BASE) / 100 * EX;
  const ruta = new T.CatmullRomCurve3(datos.ruta.map(([x, z]) => new T.Vector3(x, 0, z)), false, 'centripetal');
  const LARGO = ruta.getLength(), CAMPO = .735;

  // rellano para la tienda y otro en la cumbre
  const campo = ruta.getPointAt(CAMPO), tan = ruta.getTangentAt(CAMPO);
  const lado = new T.Vector3(-tan.z, 0, tan.x);
  const tienda = campo.clone().addScaledVector(tan, 1.5).addScaledVector(lado, .1);
  const allana = (c, r, hh) => { for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const d = Math.hypot(i * U - 60 - c.x, j * U - 60 - c.z); if (d > r) continue;
    const w = suave(clamp((r - d) / (r * .5))); alt[j * M + i] = lerp(alt[j * M + i], hh, w); } };
  const medio = campo.clone().lerp(tienda, .6);
  allana(medio, 4.2, muestra(medio.x, medio.z));
  const enSuelo = (v, dy = 0) => { v.y = Y(muestra(v.x, v.z)) + dy; return v; };

  const geo = new T.PlaneGeometry(120, 120, M - 1, M - 1); geo.rotateX(-Math.PI / 2);
  { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Y(alt[i])); }
  geo.computeVertexNormals();
  const tex = new T.Texture(foto); tex.anisotropy = 8; tex.needsUpdate = true;

  const ruido = (() => {
    const n = 256, v = new Float32Array(n * n); let am = .5, sem = 7;
    const az = () => (sem = (sem * 16807) % 2147483647) / 2147483647;
    for (let c = 8; c <= 128; c *= 2, am *= .56) { const g = Float32Array.from({ length: c * c }, az);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const fx = x / n * c, fy = y / n * c, i = fx | 0, j = fy | 0, a = suave(fx - i), b = suave(fy - j), i2 = (i + 1) % c, j2 = (j + 1) % c;
        v[y * n + x] += am * lerp(lerp(g[j * c + i], g[j * c + i2], a), lerp(g[j2 * c + i], g[j2 * c + i2], a), b); } }
    let mn = 9, mx = -9; v.forEach(q => { mn = Math.min(mn, q); mx = Math.max(mx, q); });
    const d = new Uint8Array(n * n * 4), N = (x, y) => (v[((y + n) % n) * n + (x + n) % n] - mn) / (mx - mn);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const k = (y * n + x) * 4; d[k] = N(x, y) * 255; d[k + 1] = 128 + clamp((N(x + 1, y) - N(x - 1, y)) * 4, -1, 1) * 127; d[k + 2] = 128 + clamp((N(x, y + 1) - N(x, y - 1)) * 4, -1, 1) * 127; d[k + 3] = 255; }
    const t = new T.DataTexture(d, n, n, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  })();
  const RUIDO = `
    float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a * vn(p); p = p * 2.13 + 7.1; a *= .5; } return s; }`;
  const CIELO = `
    uniform vec3 uCenit, uHoriz, uSolCol, uSol; uniform float uNoche;
    vec3 cielo(vec3 d){
      float y = max(d.y, 0.);
      vec3 c = mix(uHoriz, uCenit, pow(clamp(y * 1.75, 0., 1.), .62));
      float s = max(dot(d, uSol), 0.);
      c += uSolCol * (pow(s, 6.) * .20 + pow(s, 60.) * .35) * (1. - uNoche);
      return c;
    }`;
  const u = {
    uCenit: { value: new T.Color() }, uHoriz: { value: new T.Color() }, uSolCol: { value: new T.Color() }, uSol: { value: new T.Vector3(0, 1, 0) }, uAmb: { value: new T.Color() },
    uNoche: { value: 0 }, uNiebla: { value: .02 }, uNieve: { value: 0 }, uT: { value: 0 }, uLinea: { value: .3 },
    uLuz: { value: new T.Vector3() }, uLuzI: { value: 0 }, uMapa: { value: tex }, uR: { value: ruido },
  };
  const suelo = new T.Mesh(geo, new T.ShaderMaterial({
    uniforms: u, extensions: { derivatives: true },
    vertexShader: `varying vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      varying vec3 vP, vN; uniform sampler2D uMapa, uR; uniform vec3 uAmb, uLuz; uniform float uNiebla, uNieve, uLinea, uLuzI;
      ${CIELO}
      void main(){
        vec3 V = vP - cameraPosition; float dist = length(V); V /= dist;
        float cerca = 1. - smoothstep(6., 26., dist);
        vec3 Ng = normalize(vN), w3 = pow(abs(Ng), vec3(3.)); w3 /= w3.x + w3.y + w3.z;
        vec3 a1 = texture2D(uR, vP.xz * .11).rgb;
        vec3 bx = texture2D(uR, vP.zy * .42).rgb, by = texture2D(uR, vP.xz * .42).rgb, bz = texture2D(uR, vP.xy * .42).rgb;
        vec3 cx = texture2D(uR, vP.zy * 1.7).rgb, cy = texture2D(uR, vP.xz * 1.7).rgb, cz = texture2D(uR, vP.xy * 1.7).rgb;
        float n1 = a1.r, nb2 = bx.r * w3.x + by.r * w3.y + bz.r * w3.z, n3 = cx.r * w3.x + cy.r * w3.y + cz.r * w3.z;
        float n2 = mix(nb2, nb2 * .5 + n3 * .5, cerca);
        vec3 gx = (bx - .502) + (cx - .502) * cerca, gy = (by - .502) + (cy - .502) * cerca, gz = (bz - .502) + (cz - .502) * cerca;
        vec3 bum = vec3(gy.g, 0., gy.b) * w3.y + vec3(gz.g, gz.b, 0.) * w3.z + vec3(0., gx.b, gx.g) * w3.x;
        vec3 N = normalize(Ng - bum * (.55 + .75 * cerca));
        float alti = vP.y / ${EX.toFixed(2)} + ${(BASE / 100).toFixed(1)};       // en cientos de metros
        vec3 f = texture2D(uMapa, vec2((vP.x + 60.) / 120., 1. - (vP.z + 60.) / 120.)).rgb;
        f = pow(f, vec3(.82)) * 1.12;
        float llano = normalize(vN).y;
        vec3 hierba = mix(vec3(.25, .31, .17), vec3(.47, .45, .25), n1);
        vec3 roca = mix(vec3(.27, .27, .28), vec3(.50, .47, .43), n2);
        vec3 det = mix(roca, hierba, smoothstep(.62, .86, llano - (n1 - .5) * .35) * smoothstep(28.6, 23., alti + n1 * 3.));
        vec3 c = mix(f, det, .32 + .62 * cerca);
        c *= .78 + .5 * n2 * (.35 + .65 * cerca);
        // nieve: cubre de arriba abajo
        float cota = mix(34., 22.5, uNieve);
        float nv = smoothstep(cota - .5, cota + 1.2, alti + (n1 - .5) * 3.4 + (N.y - .78) * 5.);
        c = mix(c, vec3(.90, .94, .99), nv * .95);
        // luz
        float d = max(dot(N, uSol), 0.), w = max(dot(normalize(vN), uSol), 0.);
        vec3 luz = uAmb * (.55 + .45 * N.y) + uSolCol * (d * .75 + w * .25);
        vec3 L = uLuz - vP; float dl = length(L);
        luz += vec3(1., .50, .20) * uLuzI * max(dot(N, L / dl) * .7 + .3, 0.) / (1. + dl * dl * 1.5);
        c *= luz;
        // curvas de nivel cada 50 m
        float q = alti * 2., fw = fwidth(q); float l = abs(fract(q - .5) - .5) / max(fw, 1e-4);
        float maes = step(.5, 1. - abs(mod(floor(q + .5), 4.)));
        c = mix(c, vec3(1., .55, .35), (1. - smoothstep(.6, 1.5, l)) * (1. - smoothstep(.18, .5, fw)) * uLinea * (.35 + .65 * maes));
        // aire
        float nb = 1. - exp(-pow(dist * uNiebla, 1.5));
        float borde = smoothstep(46., 59.5, max(abs(vP.x), abs(vP.z)));
        c = mix(c, cielo(normalize(vec3(V.x, max(V.y, .015), V.z))), clamp(max(nb, borde), 0., 1.));
        gl_FragColor = vec4(c, 1.);
      }` }));
  scene.add(suelo);

  const bov = new T.Mesh(new T.SphereGeometry(190, 32, 20), new T.ShaderMaterial({
    uniforms: u, side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }`,
    fragmentShader: `varying vec3 vD; uniform float uT; ${RUIDO}${CIELO}
      void main(){ vec3 d = normalize(vD); vec3 c = cielo(d);
        float s = max(dot(d, uSol), 0.); c += uSolCol * smoothstep(.9992, .9996, s) * (1. - uNoche);
        // nubes altas
        if (d.y > .02){ vec2 q = d.xz / (d.y + .18) * 1.5 + uT * .006; float n = smoothstep(.50, .86, fbm(q * vec2(1., 2.2))); c = mix(c, mix(uHoriz, vec3(1.), .28), n * .42 * smoothstep(.02, .25, d.y) * (1. - uNoche * .85)); }
        // estrellas
        if (uNoche > .01 && d.y > 0.){ vec2 g = vec2(atan(d.z, d.x) * 34., d.y * 52.); vec2 id = floor(g); float r = h21(id);
          vec2 o = vec2(h21(id + 3.1), h21(id + 7.7)) * .7 + .15; float k = 1. - smoothstep(.0, .09 + .06 * r, length(fract(g) - o));
          c += vec3(.85, .9, 1.) * k * step(.62, r) * (.55 + .45 * sin(uT * 1.6 + r * 60.)) * uNoche * smoothstep(0., .25, d.y); }
        gl_FragColor = vec4(c, 1.); }` }));
  bov.frustumCulled = false; bov.renderOrder = -1; scene.add(bov);

  /* ---------- luces de los objetos ---------- */
  const hemi = new T.HemisphereLight(0xffffff, 0x445566, 1), sol = new T.DirectionalLight(0xffffff, 1), fuego = new T.PointLight(0xff8a3c, 0, 9, 1.6);
  scene.add(hemi, sol, sol.target, fuego);
  const mat = (c, o = {}) => new T.MeshLambertMaterial({ color: new T.Color(c).convertSRGBToLinear(), flatShading: true, ...o });
  const malla = (g, m, x = 0, y = 0, z = 0, padre) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); if (padre) padre.add(o); return o; };
  const caja = (a, b, c) => new T.BoxGeometry(a, b, c);

  /* ---------- bosque ---------- */
  {
    const n = movil ? 1100 : datos.bosque.length, g1 = new T.ConeGeometry(.115, .34, 6), g2 = new T.ConeGeometry(.085, .27, 6);
    const lista = datos.bosque.slice(0, n), o = new T.Object3D(), col = new T.Color();
    [[g1, .17], [g2, .33]].forEach(([g, y], k) => {
      const im = new T.InstancedMesh(g, mat('#ffffff'), n);
      lista.forEach(([x, z], i) => { const r = (i * 7919 % 1000) / 1000, s = .7 + r * .75;
        o.position.set(x, Y(muestra(x, z)) + y * s - .03, z); o.rotation.y = r * 6; o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
        im.setColorAt(i, col.setHSL(.33 + r * .06, .32, (k ? .17 : .12) + r * .05).convertSRGBToLinear()); });
      im.frustumCulled = false; scene.add(im);
    });
    // piedras sueltas junto al camino
    const np = movil ? 160 : 420, ip = new T.InstancedMesh(new T.DodecahedronGeometry(.1, 0), mat('#8d8a86'), np);
    for (let i = 0; i < np; i++) { const r = k => { const v = Math.sin(i * 12.9 + k * 78.2) * 43758.5; return v - Math.floor(v); };
      const c = ruta.getPointAt(.15 + r(1) * .85), a = r(2) * 6.28, d = .32 + r(3) * r(3) * 5; o.position.set(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d); enSuelo(o.position, 0);
      if (Math.hypot(o.position.x - medio.x, o.position.z - medio.z) < 2.4) o.position.y -= 5;
      const s = .18 + r(4) * r(4) * 1.1; o.scale.set(s, s * (.5 + r(5) * .5), s * (.7 + r(6) * .5)); o.rotation.set(r(7) * 3, r(8) * 6, 0); o.updateMatrix(); ip.setMatrixAt(i, o.matrix); }
    ip.frustumCulled = false; scene.add(ip);
  }

  /* ---------- Núria ---------- */
  {
    const c = enSuelo(ruta.getPointAt(0)), g = new T.Group(), pared = mat('#b9b1a4'), tej = mat('#3c444d'), luz = new T.MeshBasicMaterial({ color: 0xffc27a });
    const casa = (w, h, d, x, z) => { malla(caja(w, h, d), pared, x, h / 2, z, g);
      const t = malla(new T.CylinderGeometry(0, d * .74, h * .55, 4, 1), tej, x, h + h * .27, z, g); t.rotation.y = Math.PI / 4; t.scale.set(w / d, 1, 1); t.geometry.rotateY(0);
      for (let k = 0; k < Math.floor(w / .14); k++) malla(caja(.035, .05, .012), luz, x - w / 2 + .1 + k * .14, h * .55, z + d / 2, g); };
    casa(1.25, .42, .34, 0, 0); casa(.34, .62, .36, 0, .02); casa(.5, .3, .3, -.95, .25);
    g.position.copy(c).add(new T.Vector3(1.1, -.03, .2)); enSuelo(g.position, -.04); g.rotation.y = -.5; scene.add(g);
    const lago = malla(new T.CircleGeometry(.75, 24), new T.MeshBasicMaterial({ color: 0x5d8fa0, transparent: true, opacity: .75 })); lago.rotation.x = -Math.PI / 2; lago.scale.set(1.3, .7, 1);
    lago.position.copy(c).add(new T.Vector3(1.7, 0, 1.3)); enSuelo(lago.position, .06); scene.add(lago);
  }

  /* ---------- camino que se va dibujando ---------- */
  const K = 900, caminoU = { uA: { value: 0 }, uN: { value: 1 }, uC: { value: new T.Vector2(CAMPO + .004, CAMPO + 3.6 / LARGO) } };
  {
    const pos = [], t = [], ix = [], w = .028;
    for (let i = 0; i <= K; i++) { const k = i / K, c = ruta.getPointAt(k), d = ruta.getTangentAt(k);
      for (const s of [-1, 1]) { const v = new T.Vector3(c.x - d.z * w * s, 0, c.z + d.x * w * s); enSuelo(v, .022); pos.push(v.x, v.y, v.z); t.push(k); }
      if (i < K) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('t', new T.Float32BufferAttribute(t, 1)); g.setIndex(ix);
    const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: caminoU, transparent: true, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute float t; varying float vT; varying float vD; void main(){ vT = t; vec4 p = modelViewMatrix * vec4(position, 1.); vD = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying float vT; varying float vD; uniform float uA, uN; uniform vec2 uC; void main(){ if (vT > uC.x && vT < uC.y) discard; float h = step(vT, uA); float r = step(.5, fract(vT * ${(LARGO * 4).toFixed(1)}));
        float a = mix(r * .5, 1., h) * (1. - smoothstep(30., 60., vD)); vec3 c = mix(vec3(1.), vec3(1., .42, .24), h); c = mix(c, vec3(1., .85, .6), h * smoothstep(.02, 0., uA - vT) * .8); gl_FragColor = vec4(c * uN, a); }` }));
    m.frustumCulled = false; scene.add(m);
  }

  /* ---------- banderín ---------- */
  const haceBandera = (alto, w, h) => {
    const g = new T.Group(); malla(new T.CylinderGeometry(.008, .008, alto, 5), mat('#e9edf0'), 0, alto / 2, 0, g);
    const gt = new T.PlaneGeometry(w, h, 10, 1); gt.translate(w / 2, 0, 0);
    const t = malla(gt, new T.MeshLambertMaterial({ color: new T.Color('#ff6b3d').convertSRGBToLinear(), emissive: 0x5a1a08, side: T.DoubleSide }), 0, alto - h / 2, 0, g), b = gt.attributes.position.array.slice();
    g.userData.ondea = s => { const p = gt.attributes.position; for (let i = 0; i < p.count; i++) { const x = b[i * 3] / w; p.setZ(i, Math.sin(x * 5 - s * 6) * .16 * h * x); p.setY(i, b[i * 3 + 1] * (1 - x * .25)); } p.needsUpdate = true; };
    return g;
  };
  const PARADAS = [.09, .235, .375, .515, .655];      // punto de la ruta de cada etapa
  const banderas = PARADAS.map(t => { const c = ruta.getPointAt(t), d = ruta.getTangentAt(t), g = haceBandera(.5, .24, .14); g.position.set(c.x - d.z * -.2, 0, c.z + d.x * -.2); enSuelo(g.position, -.02); g.scale.setScalar(.001); scene.add(g); return g; });

  /* ---------- excursionista ---------- */
  const yo = new T.Group(), cuerpo = new T.Group(), A = {};
  {
    const chaq = mat('#3fa79b'), pant = mat('#27313c'), bota = mat('#5b3b26'), piel = mat('#dda583'), pelo = mat('#2a1a12'), moch = mat('#ff6b3d'), moch2 = mat('#c9451c'), palo = mat('#d7dde2');
    yo.add(cuerpo);
    malla(caja(.115, .15, .075), chaq, 0, .265, 0, cuerpo); malla(caja(.1, .03, .07), pant, 0, .18, 0, cuerpo);
    malla(caja(.1, .145, .07), moch, 0, .28, -.072, cuerpo); malla(caja(.07, .06, .03), moch2, 0, .25, -.115, cuerpo);
    const est = malla(new T.CylinderGeometry(.02, .02, .12, 8), mat('#5ec4b6'), 0, .365, -.072, cuerpo); est.rotation.z = Math.PI / 2;
    const cab = new T.Group(); cab.position.set(0, .375, .005); cuerpo.add(cab); A.cab = cab;
    malla(new T.IcosahedronGeometry(.042, 1), piel, 0, 0, 0, cab);
    [[0, .03, -.006, .036], [-.026, .02, -.01, .026], [.026, .02, -.01, .026], [0, .016, -.03, .03], [-.015, .04, .016, .02], [.016, .038, .016, .021]].forEach(([x, y, z, r]) => malla(new T.IcosahedronGeometry(r, 0), pelo, x, y, z, cab));
    const miembro = (x, y, w, l, m, pie) => { const g = new T.Group(); g.position.set(x, y, 0); malla(caja(w, l * .52, w), m, 0, -l * .25, 0, g); const b = new T.Group(); b.position.y = -l * .5; malla(caja(w * .9, l * .5, w * .9), m, 0, -l * .22, 0, b);
      pie === 'bota' ? malla(caja(w * 1.1, .03, w * 1.9), bota, 0, -l * .5 + .012, .014, b) : malla(caja(w * .9, w * .9, w * .9), piel, 0, -l * .5, 0, b); g.add(b); cuerpo.add(g); g.userData.b = b; return g; };
    A.pi = miembro(-.03, .18, .042, .18, pant, 'bota'); A.pd = miembro(.03, .18, .042, .18, pant, 'bota');
    A.bi = miembro(-.075, .33, .034, .15, chaq); A.bd = miembro(.075, .33, .034, .15, chaq);
    A.palos = [A.bi, A.bd].map(b => { const p = malla(new T.CylinderGeometry(.004, .004, .27, 4), palo, 0, -.175, .02, b.userData.b); return p; });
    yo.scale.setScalar(1.12); scene.add(yo);
  }
  const sombra = malla(new T.CircleGeometry(.14, 20), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .32, depthWrite: false })); sombra.rotation.x = -Math.PI / 2; scene.add(sombra);

  const anda = (dist, fuerza) => {   // el paso depende de lo recorrido, como las ruedas de un coche
    const f = dist * 13, s = Math.sin(f), c = Math.cos(f);
    A.pi.rotation.x = -s * .62 * fuerza; A.pd.rotation.x = s * .62 * fuerza;
    A.pi.userData.b.rotation.x = Math.max(0, -c) * .9 * fuerza; A.pd.userData.b.rotation.x = Math.max(0, c) * .9 * fuerza;
    A.bi.rotation.set(s * .5 * fuerza - .25, 0, 0); A.bd.rotation.set(-s * .5 * fuerza - .25, 0, 0);
    A.bi.userData.b.rotation.x = A.bd.userData.b.rotation.x = -.75;
    A.palos.forEach(p => { p.visible = true; p.rotation.x = .75; });
    cuerpo.position.y = Math.abs(c) * .012 * fuerza; cuerpo.rotation.set(.1 * fuerza + .03, s * .06 * fuerza, 0); A.cab.rotation.set(-.08, 0, 0);
  };
  const celebra = t => {
    anda(0, 0); A.palos.forEach(p => p.visible = false);
    A.bd.rotation.set(-2.75 + Math.sin(t * 2) * .06, 0, .28); A.bd.userData.b.rotation.x = -.15; A.bi.rotation.set(.1, 0, -.12); A.bi.userData.b.rotation.x = -.2;
    cuerpo.position.y = 0; cuerpo.rotation.set(-.04, 0, 0); A.cab.rotation.set(-.14, Math.sin(t * .5) * .25, 0);
  };

  /* ---------- campamento ---------- */
  enSuelo(tienda); const camp = new T.Group(); camp.position.copy(tienda); camp.rotation.y = Math.atan2(-tan.x, -tan.z); scene.add(camp);   // la puerta (+z) mira hacia quien llega
  const AN = .74, AL = .98, FO = 1.7;                   // medio ancho, alto, fondo
  const lonaM = new T.MeshLambertMaterial({ color: new T.Color('#f0683a').convertSRGBToLinear(), emissive: new T.Color('#ff7a35').convertSRGBToLinear(), emissiveIntensity: 0, side: T.DoubleSide });
  const puertas = [];
  {
    const tri = pts => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3)); g.computeVertexNormals(); return g; };
    const a = [-AN, 0, 0], b = [AN, 0, 0], c = [0, AL, 0], a2 = [-AN, 0, -FO], b2 = [AN, 0, -FO], c2 = [0, AL * .93, -FO];
    [[a, c, c2], [a, c2, a2], [b, b2, c2], [b, c2, c], [a2, c2, b2]].forEach(p => malla(tri(p), lonaM, 0, 0, 0, camp));
    const fondo = malla(new T.PlaneGeometry(AN * 2, FO), mat('#2b3440', { side: T.DoubleSide }), 0, .015, -FO / 2, camp); fondo.rotation.x = -Math.PI / 2;
    // costuras y piquetas
    const cost = mat('#ffd2b5', { emissive: 0x7a4326 }); const barra = (p, q, r = .009) => { const v1 = new T.Vector3(...p), v2 = new T.Vector3(...q), o = malla(new T.CylinderGeometry(r, r, v1.distanceTo(v2), 5), cost, 0, 0, 0, camp); o.position.copy(v1).lerp(v2, .5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v2.clone().sub(v1).normalize()); };
    barra(a, c); barra(b, c); barra(c, c2); barra(a, [-AN - .45, 0, .3], .004); barra(b, [AN + .45, 0, .3], .004);
    // dos hojas que giran sobre cada lado
    [-1, 1].forEach(s => { const g = new T.Group(), eje = new T.Vector3(-s * AN, AL, 0).normalize(); g.position.set(s * AN, 0, .004);
      malla(tri([[0, 0, 0], [-s * AN, 0, 0], [-s * AN, AL, 0]]), lonaM, 0, 0, 0, g); camp.add(g); puertas.push({ g, eje, s }); });
    // dentro: caja, portátil, farol y saco
    const c0 = malla(caja(.62, .2, .4), mat('#6b4a32'), 0, .1, -1.2, camp); malla(caja(.64, .02, .42), mat('#8a6242'), 0, .2, -1.2, camp);
    const saco = malla(new T.CylinderGeometry(.1, .12, .95, 10), mat('#3fa79b'), -.45, .1, -.75, camp); saco.rotation.x = Math.PI / 2;
    malla(caja(.18, .24, .14), mat('#ff6b3d'), .44, .12, -1.0, camp);
    malla(new T.CylinderGeometry(.03, .035, .08, 8), new T.MeshBasicMaterial({ color: 0xffd9a0 }), .24, .25, -1.28, camp);
    malla(caja(.36, .012, .22), mat('#aab4be'), 0, .216, -1.13, camp);
  }
  const PW = .36, PH = .225, pant = new T.Group(); pant.position.set(0, .222, -1.24); pant.rotation.x = -.16; camp.add(pant);
  const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 800; const cx = cv.getContext('2d'), tp = new T.CanvasTexture(cv); tp.anisotropy = 8; tp.encoding = T.sRGBEncoding;
  malla(caja(PW + .016, PH + .016, .01), mat('#3a444f'), 0, PH / 2 + .004, -.007, pant);
  const cristal = malla(new T.PlaneGeometry(PW, PH), new T.MeshBasicMaterial({ map: tp, toneMapped: false }), 0, PH / 2 + .004, .001, pant);
  let textoPrev = -1;
  const pantalla = k => {   // terminal que se escribe con el scroll y acaba fundiéndose con el fondo de la web
    const q = Math.round(k * 90); if (q === textoPrev) return; textoPrev = q;
    cx.globalAlpha = 1; cx.fillStyle = '#0c1116'; cx.fillRect(0, 0, 1280, 800); cx.globalAlpha = 1 - tramo(k, .82, .98);
    const l = (t, x, y, c, s = 38) => { cx.fillStyle = c; cx.font = `500 ${s}px "IBM Plex Mono",monospace`; cx.fillText(t, x, y); };
    const c1 = 'ls proyectos/', c2 = './abrir.sh', n1 = Math.floor(tramo(k, 0, .2) * c1.length), n2 = Math.floor(tramo(k, .5, .7) * c2.length);
    l('oriol@campamento:~$', 90, 190, '#5ec4b6'); l(c1.slice(0, n1) + (k < .24 ? '▍' : ''), 560, 190, '#eef2f5');
    [['cimas/', 'mapa 3D de montañas'], ['lester/', 'asistente de voz'], ['mis-finanzas/', 'cuentas en el móvil'], ['mandotv/', 'mando para la tele']].forEach(([a, b], i) => { if (k > .26 + i * .05) { l(a, 90, 280 + i * 68, '#ff6b3d'); l(b, 560, 280 + i * 68, '#8b98a5'); } });
    if (k > .48) { l('oriol@campamento:~$', 90, 580, '#5ec4b6'); l(c2.slice(0, n2) + '▍', 560, 580, '#eef2f5'); }
    cx.globalAlpha = 1; tp.needsUpdate = true;
  };
  // hoguera
  const hog = new T.Group(); hog.position.set(1.15, 0, 1.05); camp.add(hog);
  for (let i = 0; i < 4; i++) { const t = malla(new T.CylinderGeometry(.018, .022, .26, 6), mat('#4b3122'), 0, .04, 0, hog); t.rotation.set(Math.PI / 2 - .3, 0, i * Math.PI / 2 + .4, 'YXZ'); t.rotation.y = i * Math.PI / 2; }
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; malla(new T.DodecahedronGeometry(.038, 0), mat('#77726c'), Math.cos(a) * .17, .02, Math.sin(a) * .17, hog); }
  const llamas = [['#ff6b3d', .07, .17], ['#ffa04d', .05, .15], ['#ffe0a0', .03, .1], ['#ff7a3d', .04, .12], ['#ffb86b', .035, .11]].map(([c, r, h], k) => { const g = new T.ConeGeometry(r, h, 7); g.translate(0, h / 2, 0); return malla(g, new T.MeshBasicMaterial({ color: c, transparent: true, opacity: .85 }), [0, .02, -.01, -.055, .05][k], .03, [0, .01, .03, .03, -.03][k], hog); });
  const halo = new T.Sprite(new T.SpriteMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: 0xff7a35, opacity: 0, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,.8)'); r.addColorStop(.35, 'rgba(255,255,255,.22)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })() })); halo.position.y = .14; halo.scale.setScalar(1.1); hog.add(halo);

  /* ---------- nubes ---------- */
  const nubes = [];
  {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    for (let i = 0; i < 34; i++) { const a = i * 2.4, r = Math.sqrt(i / 34) * 34, x = 64 + Math.cos(a) * r * 1.1, y = 66 + Math.sin(a) * r * .62, R = 24 - r * .28, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
    const tn = new T.CanvasTexture(c), N = movil ? 16 : 34;
    for (let i = 0; i < N; i++) { const r = k => { const v = Math.sin(i * 91.7 + k * 47.3) * 9631.7; return v - Math.floor(v); };
      const s = new T.Sprite(new T.SpriteMaterial({ map: tn, transparent: true, depthWrite: false, opacity: 0 })), a = i / N * 6.28 + r(1) * .4, d = 13 + r(2) * 30;
      s.position.set(Math.cos(a) * d, Y(2080 + r(3) * 420), Math.sin(a) * d); const e = 12 + r(4) * 15; s.scale.set(e * 1.6, e * .62, 1); s.userData = { x: s.position.x, v: .12 + r(5) * .25, o: .45 + r(6) * .4 }; scene.add(s); nubes.push(s); }
  }

  /* ---------- cumbre ---------- */
  const cumbre = enSuelo(ruta.getPointAt(1)), gran = haceBandera(1.15, .52, .3); gran.position.copy(cumbre).add(new T.Vector3(.1, -.05, .26)); gran.rotation.y = -1.25; scene.add(gran);
  const hd = new Uint8Array(M * M * 4); alt.forEach((h, i) => { hd[i * 4] = clamp((h - 1800) / 1120) * 255; hd[i * 4 + 3] = 255; });
  const ht = new T.DataTexture(hd, M, M, T.RGBAFormat); ht.magFilter = ht.minFilter = T.LinearFilter; ht.needsUpdate = true;
  const COTA = 2470, mar = new T.Mesh(new T.PlaneGeometry(360, 360), new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...u, uH: { value: ht } },
    vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }',
    fragmentShader: `varying vec3 vP; uniform sampler2D uR, uH; uniform float uT, uNiebla; uniform vec3 uAmb; ${CIELO}
      void main(){ vec2 q = vP.xz; float n = texture2D(uR, q * .016 + uT * .0016).r * .62 + texture2D(uR, q * .052 - uT * .0022).r * .38;
        float n2 = texture2D(uR, (q + uSol.xz * 1.4) * .016 + uT * .0016).r * .62 + texture2D(uR, (q + uSol.xz * 1.4) * .052 - uT * .0022).r * .38;
        vec2 t = (q + 60.) / 120.; float dentro = step(max(abs(q.x), abs(q.y)), 59.); float h = mix(1800., texture2D(uH, t).r * 1120. + 1800., dentro);
        float orilla = smoothstep(0., 150., ${COTA}. + (n - .5) * 160. - h);
        vec3 V = vP - cameraPosition; float d = length(V); V /= d;
        vec3 c = mix(uAmb * 1.15, vec3(1., .86, .78), .42) + uSolCol * (clamp((n - n2) * 3.2, -.25, .6) + .12);
        c = mix(c, cielo(normalize(vec3(V.x, .015, V.z))), 1. - exp(-pow(d * uNiebla * 1.15, 1.5)));
        gl_FragColor = vec4(c, orilla * smoothstep(.22, .46, n) * .96); }` }));
  mar.rotation.x = -Math.PI / 2; mar.position.y = Y(COTA); mar.frustumCulled = false; mar.visible = false; scene.add(mar);
  { const g = new T.Group(); for (let i = 0; i < 16; i++) { const a = i * 2.4, n = i / 16, d = malla(new T.DodecahedronGeometry(.075 - n * .035, 0), mat(i % 3 ? '#837f7a' : '#a19c95'), Math.cos(a) * .12 * (1 - n), n * .2, Math.sin(a) * .12 * (1 - n), g); d.rotation.set(a, a * 2, 0); } g.position.copy(gran.position); g.position.y += .03; scene.add(g); }

  /* ---------- hora del día ---------- */
  const H = (p, cen, hor, solc, amb, az, el, nie, noche, linea, nubesO) => ({ p, cen: new T.Color(cen), hor: new T.Color(hor), solc: new T.Color(solc), amb: new T.Color(amb), az, el, nie, noche, linea, nubesO });
  const DIA = [
    H(0, '#1b3a5e', '#dc9070', '#ffac85', '#7288ab', 92, 12, .0125, .22, .16, .1),
    H(.09, '#2d5478', '#f2a57c', '#ffb083', '#71819a', 98, 15, .012, .04, .18, .3),
    H(.22, '#3c7096', '#c7d6da', '#ffe0bd', '#7b8ea3', 125, 34, .012, 0, .14, .5),
    H(.40, '#39749f', '#c9dde2', '#fff0da', '#8a9bac', 190, 56, .011, 0, .10, .45),
    H(.54, '#3f5f80', '#eec08c', '#ffc07c', '#77839a', 262, 20, .013, 0, .16, .5),
    H(.635, '#2b2f4d', '#f0723f', '#ff7a44', '#6d6988', 280, 8, .015, .12, .2, .5),
    H(.72, '#080e18', '#223046', '#20304a', '#3a4a66', 290, -4, .016, 1, .22, .2),
    H(1, '#060a12', '#1c2940', '#1a2840', '#2f3e58', 290, -6, .017, 1, .2, .2)];
  const ALBA = H(0, '#16253c', '#e0805a', '#ffa873', '#75829f', 99, 2.6, .010, .22, .06, .5);
  const tmp = H(0, '#000', '#000', '#000', '#000', 0, 0, 0, 0, 0, 0);
  const hora = (a, b, k) => { ['cen', 'hor', 'solc', 'amb'].forEach(c => tmp[c].copy(a[c]).lerp(b[c], k)); ['az', 'el', 'nie', 'noche', 'linea', 'nubesO'].forEach(c => tmp[c] = lerp(a[c], b[c], k)); return tmp; };
  const pinta = h => {
    u.uCenit.value.copy(h.cen); u.uHoriz.value.copy(h.hor); u.uSolCol.value.copy(h.solc); u.uAmb.value.copy(h.amb); u.uNoche.value = h.noche; u.uNiebla.value = h.nie; u.uLinea.value = h.linea;
    const a = h.az * Math.PI / 180, e = h.el * Math.PI / 180; u.uSol.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    sol.color.copy(h.solc); sol.intensity = 1.15 * (1 - h.noche * .75); sol.position.copy(yo.position).addScaledVector(u.uSol.value, 10); if (h.el < 2) sol.position.y = yo.position.y + 2; sol.target.position.copy(yo.position);
    hemi.color.copy(h.amb).multiplyScalar(1.5 - h.noche * .45); hemi.groundColor.copy(h.amb).multiplyScalar(.55); caminoU.uN.value = 1 - h.noche * .25;
    nubes.forEach(s => { s.material.color.copy(h.hor).lerp(new T.Color('#ffffff'), .45 * (1 - h.noche)).multiplyScalar(1 - h.noche * .55); s.material.opacity = h.nubesO * s.userData.o; });
  };

  /* ---------- cámara: rumbo respecto a la marcha, distancia, altura, adónde mira ---------- */
  //    p     az    dist  alto  mira: alto, adelante
  const CAM = [
    [0.00, -.55, 33, 13.5, 4.2, 9],
    [0.05, -.35, 21, 8.0, 2.6, 5],
    [0.105, .50, 3.3, 1.15, .55, .7],
    [0.19, 1.15, 2.5, .62, .38, .2],
    [0.28, .15, 3.6, 1.25, .75, 1.6],
    [0.37, -1.05, 2.7, .75, .42, .2],
    [0.46, -2.55, 3.2, 1.0, .30, -.6],
    [0.55, -3.9, 5.2, 2.0, .35, .5],
    [0.625, -5.35, 3.4, 1.1, .45, .6],
    [0.69, -6.1, 3.4, 1.0, .45, 1.2]];
  const entre = (tabla, p) => { let i = 0; while (i < tabla.length - 2 && p > tabla[i + 1][0]) i++; const a = tabla[i], b = tabla[i + 1], k = suave(tramo(p, a[0], b[0])); return a.map((v, j) => lerp(v, b[j], k)); };
  const rumbo = t => { const a = ruta.getPointAt(clamp(t - .06)), b = ruta.getPointAt(clamp(t + .06)); return Math.atan2(b.x - a.x, b.z - a.z); };
  const pos = new T.Vector3(), mira = new T.Vector3(), v1 = new T.Vector3(), v2 = new T.Vector3(), q1 = new T.Vector3(), q2 = new T.Vector3();
  const LADO = [[0, 0, 0], [.085, 0, 0], [.13, -1, 1], [.20, -1, 1], [.245, 1, 1], [.325, 1, 1], [.36, -1, 1], [.435, -1, 1], [.47, 1, 1], [.55, 1, 1], [.585, -1, 1], [.655, -1, 1], [.69, 0, 0], [1, 0, 0]];
  const encuadra = p => { const [, x, y] = entre(LADO, p); movil && W < 861 ? cam.setViewOffset(W, Hh, 0, y * .15 * Hh, W, Hh) : cam.setViewOffset(W, Hh, x * .11 * W, 0, W, Hh); };
  const raton = { x: 0, y: 0, sx: 0, sy: 0 };
  if (!movil) addEventListener('pointermove', e => { raton.x = e.clientX / innerWidth - .5; raton.y = e.clientY / innerHeight - .5; }, { passive: true });

  const ponYo = (t, p) => {
    const c = ruta.getPointAt(t), d = ruta.getTangentAt(t); enSuelo(c); yo.position.copy(c); yo.rotation.y = Math.atan2(d.x, d.z);
    sombra.position.copy(c); sombra.position.y += .03; caminoU.uA.value = t;
  };

  const INI = .085, FIN = .675;                        // tramo de scroll en el que camina
  const rutaEn = p => lerp(.012, CAMPO, tramo(p, INI, FIN));
  let tPrev = 0, marcha = 0;
  const dibujaSubida = (p, s) => {
    const t = rutaEn(p); ponYo(t, p);
    marcha = lerp(marcha, clamp(Math.abs(t - tPrev) * 900), .12); tPrev = t; anda(t * LARGO, Math.max(.35, marcha) * (p >= FIN ? .0 : 1));
    u.uNieve.value = .12 + tramo(p, .3, .7) * .42;
    // día
    let i = 0; while (i < DIA.length - 2 && p > DIA[i + 1].p) i++; pinta(hora(DIA[i], DIA[i + 1], tramo(p, DIA[i].p, DIA[i + 1].p)));
    banderas.forEach((b, k) => { const o = clamp((t - PARADAS[k] + .012) / .02), e = o <= 0 ? .001 : 1 + 2.7 * Math.pow(o - 1, 3) + 1.7 * Math.pow(o - 1, 2); b.scale.set(e, e, e); b.userData.ondea(s + k); b.rotation.y = .6; });
    // fuego, tienda y puertas
    const noche = suave(tramo(p, .6, .72)), par = .85 + Math.sin(s * 9) * .08 + Math.sin(s * 23) * .07;
    llamas.forEach((l, k) => { l.scale.set(noche * (.9 + Math.sin(s * 11 + k * 2) * .12), noche * (.85 + Math.sin(s * 14 + k) * .25) + .001, noche * .95 + .001); l.rotation.y = s * 2 + k; });
    halo.material.opacity = noche * par * .75;
    hog.getWorldPosition(v1); v1.y += .22; const dentro = suave(tramo(p, .775, .85));
    q1.set(.1, .42, -.75); camp.localToWorld(q1); fuego.position.copy(v1).lerp(q1, dentro); fuego.intensity = 2.6 * noche * lerp(par, .9, dentro); fuego.distance = 7;
    mar.visible = false; u.uLuz.value.copy(v1); u.uLuzI.value = 1.5 * noche * par; lonaM.emissiveIntensity = .34 * noche;
    const ab = suave(tramo(p, .735, .815)); puertas.forEach(d => d.g.quaternion.setFromAxisAngle(d.eje, d.s * -2.35 * ab));
    pantalla(tramo(p, .80, .965));
    // cámara siguiendo al que camina
    const [, az, dist, alto, ma, mf] = entre(CAM, p), r = rumbo(t), k = movil ? 1.25 : 1;
    pos.set(yo.position.x - Math.sin(r + az) * dist * k, yo.position.y + alto * k, yo.position.z - Math.cos(r + az) * dist * k);
    mira.set(yo.position.x + Math.sin(r) * mf, yo.position.y + ma, yo.position.z + Math.cos(r) * mf);
    pos.y = Math.max(pos.y, Y(muestra(pos.x, pos.z)) + .32);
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
    const c = ruta.getPointAt(1); enSuelo(c); yo.position.copy(c); yo.position.x -= .02; enSuelo(yo.position); sombra.position.copy(yo.position); sombra.position.y += .03; caminoU.uA.value = 1;
    yo.rotation.y = 1.5; celebra(s); u.uNieve.value = .95; banderas.forEach(b => b.scale.setScalar(1)); u.uLuzI.value = 0; fuego.intensity = 0; lonaM.emissiveIntensity = .2; llamas.forEach(l => l.scale.setScalar(.001));
    pinta(ALBA); gran.userData.ondea(s); mar.visible = true; halo.material.opacity = 0; nubes.forEach(n => n.material.opacity = 0);
    const e = suave(clamp(q)), az = -1.95 + e * .5 + s * .008, dist = lerp(15, movil ? 5.6 : 4.5, e);
    pos.set(c.x + Math.sin(az) * dist, c.y + lerp(4.5, .75, e), c.z + Math.cos(az) * dist); pos.y = Math.max(pos.y, Y(muestra(pos.x, pos.z)) + .3);
    mira.set(c.x, c.y + lerp(.5, movil ? 1.5 : 1.28, e), c.z); cam.near = .08; cam.far = 400; cam.position.copy(pos); cam.lookAt(mira); cam.translateX(raton.sx * .7); cam.translateY(-raton.sy * .3); cam.lookAt(mira);
  };

  /* ---------- bucle ---------- */
  let W = 0, Hh = 0;
  const talla = () => { const w = innerWidth, h = canvas.clientHeight || innerHeight; if (w === W && h === Hh) return; W = w; Hh = h; renderer.setPixelRatio(calidad); renderer.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 54 : 42; };
  addEventListener('resize', talla); talla();
  const mundo = window.mundo = { tapa: false, p: 0, altura: 0, listo: true, rutaEn, alturaEn: p => muestra(...(c => [c.x, c.z])(ruta.getPointAt(rutaEn(p)))) };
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
    if (o <= 0) { ps = null; antes = 0; return; }
    const dt = Math.min(.1, antes ? s - antes : .016); suma += dt; antes = s;
    const a = 1 - Math.exp(-dt * 9); raton.sx = lerp(raton.sx, raton.x, a * .4); raton.sy = lerp(raton.sy, raton.y, a * .4);
    ps = ps === null || Math.abs(ps - p) > .3 ? p : lerp(ps, p, a); qs = lerp(qs, q, a); mundo.p = ps;
    u.uT.value = s; nubes.forEach(n => { n.position.x = n.userData.x + Math.sin(s * .05 * n.userData.v * 4) * 5; });
    yo.visible = sombra.visible = !(modo === 1 && ps > .8);
    modo === 1 ? dibujaSubida(ps, s) : dibujaCima(qs, s);
    encuadra(modo === 1 ? ps : 0); renderer.render(scene, cam);
    // si el equipo no llega a 40 fps, baja la resolución; si bajarla no ayuda (navegador limitado a 30 fps), la recupera
    if (++nf === 60) { const media = suma / 60; nf = suma = 0;
      if (previa) { if (media > previa.t * .88) { calidad = previa.q; fijo = true; W = 0; talla(); } previa = null; }
      if (!fijo && media > .025 && calidad > .8) { previa = { t: media, q: calidad }; calidad = Math.max(.8, calidad * .75); W = 0; talla(); } }
  }
  renderer.compile(scene, cam); canvas.addEventListener('webglcontextlost', () => alFallar && alFallar());
  requestAnimationFrame(cuadro); alListo && alListo(mundo);
};
