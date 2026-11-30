<script setup lang="ts">
/**
 * Sign-in hero: ~2,600 GPU-rendered particles (three.js) that morph between the product's three jobs —
 * Network → Opportunities → Interviews — and react to the pointer (repel, light up, reach-out lines).
 */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";

const props = withDefaults(defineProps<{ form: number; count?: number; theme: string }>(), { count: 2600 });
const host = ref<HTMLDivElement>();
const labels = ref<HTMLSpanElement[]>([]);
const CLUSTERS = [
  { name: "HEC EMBA ALUMNI", w: 1.3 }, { name: "DATA CENTERS", w: 1.4 }, { name: "EXECUTIVE SEARCH", w: 0.9 },
  { name: "AI INFRASTRUCTURE", w: 1.0 }, { name: "MENTORS", w: 0.6 }, { name: "TELECOM", w: 1.2 }, { name: "CLOUD", w: 0.85 },
];
const STAGES = ["DISCOVER", "APPLY", "INTERVIEW", "OFFER"];
const labelTexts = [...CLUSTERS.map((c) => c.name), "YOU", ...STAGES, "AI PANEL · LISTENING"];
let cleanup = () => {};

onMounted(() => {
  const el = host.value!;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });
  el.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(0, 1, 0, 1, -10, 10);
  const N = props.count;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
  const vel = new Float32Array(N * 2), r1 = new Float32Array(N), g1 = new Float32Array(N), g2 = new Float32Array(N), k = new Float32Array(N);
  const role = new Uint8Array(N), cl = new Uint8Array(N);
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const wsum = CLUSTERS.reduce((s, c) => s + c.w, 0);
  for (let i = 0; i < N; i++) {
    r1[i] = Math.random(); g1[i] = gauss(); g2[i] = gauss(); k[i] = 0.018 + Math.random() * 0.03;
    size[i] = Math.random() < 0.82 ? 2.2 : Math.random() < 0.8 ? 3.2 : 4.6;
    const r = Math.random();
    role[i] = r < 0.05 ? 0 : r < 0.1 ? 1 : r < 0.24 ? 3 : 2;
    let p = Math.random() * wsum, c = 0; while (p > CLUSTERS[c].w && c < CLUSTERS.length - 1) { p -= CLUSTERS[c].w; c++; }
    cl[i] = role[i] === 1 ? Math.floor(Math.random() * CLUSTERS.length) : c;
    pos[i * 3] = Math.random() * 800; pos[i * 3 + 1] = Math.random() * 400;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    uniforms: { uDpr: { value: 1 }, uAlpha: { value: 0.9 } },
    vertexShader: "attribute float size; varying vec3 vColor; uniform float uDpr; void main(){ vColor = color; gl_PointSize = size * uDpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "varying vec3 vColor; uniform float uAlpha; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard; float a = smoothstep(0.5, 0.05, r); gl_FragColor = vec4(vColor, a * uAlpha); }",
  });
  scene.add(new THREE.Points(geo, mat));
  // reach-out + scaffolding lines
  const MAXL = 32, lpos = new Float32Array(MAXL * 6), lcol = new Float32Array(MAXL * 6);
  const lgeo = new THREE.BufferGeometry();
  lgeo.setAttribute("position", new THREE.BufferAttribute(lpos, 3)); lgeo.setAttribute("color", new THREE.BufferAttribute(lcol, 3));
  const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  scene.add(lines);

  let W = 1, H = 1, dpr = 1;
  const cpos: { x: number; y: number; a: number; hot: number }[] = CLUSTERS.map(() => ({ x: 0, y: 0, a: 0, hot: 0 }));
  const resize = () => {
    W = el.clientWidth || 1; H = el.clientHeight || 1;
    dpr = Math.min(devicePixelRatio || 1, 3, Math.sqrt(9e6 / (W * H)));
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false);
    camera.right = W; camera.bottom = H; camera.updateProjectionMatrix(); mat.uniforms.uDpr.value = dpr;
    const rx = Math.min(W * 0.36, 360), ry = H * 0.34;
    CLUSTERS.forEach((_, i) => { const a = -Math.PI / 2 + i * ((Math.PI * 2) / CLUSTERS.length) + 0.25; cpos[i] = { x: W / 2 + Math.cos(a) * rx, y: H / 2 + Math.sin(a) * ry, a, hot: 0 }; });
  };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(el);
  const mouse = { x: -9999, y: -9999, nx: 0, ny: 0, inside: false };
  const panel = el.parentElement ?? el;
  const onMove = (e: PointerEvent) => { const r = el.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.nx = (mouse.x / r.width - 0.5) * 2; mouse.ny = (mouse.y / r.height - 0.5) * 2; mouse.inside = mouse.y > -40 && mouse.y < r.height + 40; };
  const onLeave = () => { mouse.inside = false; mouse.x = mouse.y = -9999; };
  panel.addEventListener("pointermove", onMove); panel.addEventListener("pointerleave", onLeave);

  const fade = [1, 0, 0];
  const t0 = performance.now();
  let raf = 0;
  const vio = new THREE.Color(), aq = new THREE.Color(), tmp = new THREE.Color();
  const frame = (now: number) => {
    const t = (now - t0) / 1000, F = props.form, light = props.theme === "light";
    vio.set(light ? "#5B3FD9" : "#B9A8FF"); aq.set(light ? "#0E7C72" : "#4FE3D1");
    for (let f = 0; f < 3; f++) fade[f] += ((f === F ? 1 : 0) - fade[f]) * 0.06;
    mat.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    const cx = W / 2 + mouse.nx * 14, cy = H / 2 + mouse.ny * 9, R = 120, R2 = R * R;
    for (let i = 0; i < N; i++) {
      let tx: number, ty: number;
      const ro_ = role[i];
      if (F === 0) {
        if (ro_ === 0) { tx = cx + g1[i] * 10; ty = cy + g2[i] * 10; }
        else if (ro_ === 1) { const c = cpos[cl[i]], u = (r1[i] + t * 0.22) % 1; tx = cx + (c.x - W / 2) * u; ty = cy + (c.y - H / 2) * u; }
        else if (ro_ === 2) { const c = cpos[cl[i]], s = 15 + 12 * CLUSTERS[cl[i]].w; tx = c.x + mouse.nx * 14 + g1[i] * s; ty = c.y + mouse.ny * 9 + g2[i] * s * 0.8; }
        else { const a = r1[i] * Math.PI * 2 + t * 0.03, rr = 1.15 + Math.abs(g1[i]) * 0.18; tx = cx + Math.cos(a) * Math.min(W * 0.36, 360) * rr; ty = cy + Math.sin(a) * H * 0.34 * rr; }
      } else if (F === 1) {
        const maxU = 0.18 + Math.pow(r1[i], 0.55) * 0.82, u = ((r1[i] * 7.3 + t * 0.09) % 1) * maxU, x0 = W * 0.1, x1 = W * 0.88;
        const spread = H * 0.33 * Math.pow(1 - u, 1.15) + 3;
        tx = x0 + (x1 - x0) * u + mouse.nx * 10; ty = cy + Math.max(-1.2, Math.min(1.2, g1[i] * 0.5)) * spread;
        if (ro_ === 0) { tx = x1 + g1[i] * 6; ty = cy + g2[i] * 6; }
      } else {
        const xu = r1[i], band = (i % 5) - 2, env = Math.sin(Math.PI * xu), speak = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.4) * Math.sin(t * 0.63 + 1.2));
        tx = W * 0.1 + xu * W * 0.8 + mouse.nx * 10;
        ty = cy + Math.sin(xu * 16 + t * 3.2 + band * 0.7) * H * 0.2 * env * speak * (1 - Math.abs(band) * 0.18) + band * 5 + g2[i] * 2.2;
      }
      const ix = i * 3;
      let vx = vel[i * 2] * 0.86 + (tx - pos[ix]) * k[i], vy = vel[i * 2 + 1] * 0.86 + (ty - pos[ix + 1]) * k[i];
      const dx = pos[ix] - mouse.x, dy = pos[ix + 1] - mouse.y, d2 = dx * dx + dy * dy;
      let hot = false;
      if (d2 < R2 && d2 > 0.01) { const d = Math.sqrt(d2), f = (1 - d / R) * 2.4; vx += (dx / d) * f; vy += (dy / d) * f; hot = true; }
      vel[i * 2] = vx; vel[i * 2 + 1] = vy; pos[ix] += vx; pos[ix + 1] += vy;
      const bright = hot || (F === 0 && ro_ === 1) || (F === 1 && ro_ === 0);
      tmp.copy(bright ? aq : vio).multiplyScalar(bright ? 1 : size[i] > 4 ? 0.95 : size[i] > 3 ? 0.7 : 0.45);
      col[ix] = tmp.r; col[ix + 1] = tmp.g; col[ix + 2] = tmp.b;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    // lines: spokes in network form + cursor reach-out to the 3 nearest communities
    let n = 0;
    const seg = (x1: number, y1: number, x2: number, y2: number, c: THREE.Color, a: number) => {
      if (n >= MAXL) return; const o = n * 6;
      lpos.set([x1, y1, 0, x2, y2, 0], o); lcol.set([c.r * a, c.g * a, c.b * a, c.r * a * 0.2, c.g * a * 0.2, c.b * a * 0.2], o); n++;
    };
    if (fade[0] > 0.02) {
      cpos.forEach((c) => seg(cx, cy, c.x + mouse.nx * 14, c.y + mouse.ny * 9, vio, 0.25 * fade[0]));
      if (mouse.inside) cpos.map((c, i) => ({ i, d: Math.hypot(c.x - mouse.x, c.y - mouse.y) })).sort((a, b) => a.d - b.d).slice(0, 3)
        .forEach((p, j) => { seg(mouse.x, mouse.y, cpos[p.i].x + mouse.nx * 14, cpos[p.i].y + mouse.ny * 9, aq, (0.9 - j * 0.25) * fade[0]); cpos[p.i].hot = 1 - j * 0.3; });
    }
    lgeo.setDrawRange(0, n * 2); lgeo.attributes.position.needsUpdate = true; lgeo.attributes.color.needsUpdate = true;
    // labels (DOM, positioned per frame — no reactive work)
    const L = labels.value;
    cpos.forEach((c, i) => {
      const lab = L[i]; if (!lab) return; c.hot *= 0.92;
      const below = Math.sin(c.a) > -0.2, off = 20 + 12 * CLUSTERS[i].w;
      lab.style.transform = `translate(${c.x + mouse.nx * 14}px, ${c.y + mouse.ny * 9 + (below ? off + 4 : -off - 12)}px) translateX(-50%)`;
      lab.style.opacity = String(fade[0] * (0.7 + c.hot * 0.3)); lab.style.color = c.hot > 0.3 ? "var(--ai)" : "var(--tx-3)";
    });
    const you = L[CLUSTERS.length]; if (you) { you.style.transform = `translate(${cx}px, ${cy + 26}px) translateX(-50%)`; you.style.opacity = String(fade[0]); }
    STAGES.forEach((_, j) => {
      const lab = L[CLUSTERS.length + 1 + j]; if (!lab) return;
      const u = [0, 0.34, 0.67, 1][j], x = W * 0.1 + W * 0.78 * u + mouse.nx * 10, sp = H * 0.33 * Math.pow(1 - u, 1.15) + 10;
      lab.style.transform = `translate(${x}px, ${cy - sp - 30}px) translateX(-50%)`; lab.style.opacity = String(fade[1]); lab.style.color = j === 3 ? "var(--ai)" : "var(--tx-3)";
    });
    const pan = L[L.length - 1]; if (pan) { pan.style.transform = `translate(${cx}px, ${cy - H * 0.32}px) translateX(-50%)`; pan.style.opacity = String(fade[2]); pan.style.color = "var(--ai)"; }
    renderer.render(scene, camera);
    if (!reduce) raf = requestAnimationFrame(frame);
  };
  if (reduce) { for (let s = 0; s < 240; s++) frame(t0); } else raf = requestAnimationFrame(frame);
  cleanup = () => { cancelAnimationFrame(raf); ro.disconnect(); panel.removeEventListener("pointermove", onMove); panel.removeEventListener("pointerleave", onLeave); geo.dispose(); lgeo.dispose(); mat.dispose(); renderer.dispose(); renderer.domElement.remove(); };
});
onBeforeUnmount(() => cleanup());
watch(() => props.theme, () => undefined);
</script>

<template>
  <div ref="host" style="position:absolute;inset:0;overflow:hidden" role="img" :aria-label="['Network: you at the centre of seven professional communities', 'Opportunities: relationships flowing through a pipeline to an offer', 'Interviews: a voice waveform while an AI panel listens'][form]">
    <span v-for="(t, i) in labelTexts" :key="t" :ref="(e) => { if (e) labels[i] = e as HTMLSpanElement; }" class="mh-mono" style="position:absolute;left:0;top:0;font-size:10.5px;font-weight:500;letter-spacing:.06em;white-space:nowrap;pointer-events:none;opacity:0;will-change:transform">{{ t }}</span>
  </div>
</template>
