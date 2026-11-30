<script setup lang="ts">
/**
 * Relationship map (three.js). You sit at the centre; each ring is a pipeline stage, so warmer relationships sit closer.
 * Organizations own an angular sector on the outer edge; contacts sit inside their organization's sector at their stage's radius.
 * GPU points + line segments, orthographic pixel camera, wheel zoom, drag pan, hover + click picking.
 */
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as THREE from "three";
import type { Contact, Intro, Org } from "@web/stores/net";
import { STAGES } from "@web/stores/net";

const props = defineProps<{ contacts: Contact[]; orgs: Org[]; intros: Intro[]; fitOf: (c: Contact) => number | null; dim: Set<string>; theme: string; selected: string | null }>();
const emit = defineEmits<{ select: [id: string | null] }>();
const host = ref<HTMLDivElement>();
const tip = ref<{ x: number; y: number; title: string; sub: string } | null>(null);
const ringLabels = ref<{ x: number; y: number; t: string }[]>([]);
const orgLabels = ref<{ x: number; y: number; t: string; a: number }[]>([]);
let rebuild = () => {}, destroy = () => {};

onMounted(() => {
  const el = host.value!;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  el.appendChild(renderer.domElement);
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none;cursor:grab";
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  let W = 1, H = 1, R = 300;
  // Resolve a CSS custom property to an opaque colour; rgba() tokens are composited over the card surface.
  const css = (n: string): THREE.Color => {
    const v = getComputedStyle(el).getPropertyValue(n).trim() || "#9887ef";
    const m = v.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\s*\)/);
    if (!m) return new THREE.Color(v);
    const a = m[4] == null ? 1 : Number(m[4]), base = n === "--s1" ? new THREE.Color(0, 0, 0) : css("--s1");
    return new THREE.Color(Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255).lerp(base, 1 - a);
  };

  // Nodes
  type N = { id: string; kind: "you" | "org" | "contact"; x: number; y: number; tx: number; ty: number; size: number; color: THREE.Color; title: string; sub: string; org?: string };
  let nodes: N[] = [];
  const geo = new THREE.BufferGeometry();
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uDpr: { value: 1 }, uRing: { value: new THREE.Color("#ffffff") } },
    vertexShader: "attribute float size; attribute float alpha; attribute float ring; varying vec3 vColor; varying float vA; varying float vR; uniform float uDpr; void main(){ vColor = color; vA = alpha; vR = ring; gl_PointSize = size * uDpr; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "varying vec3 vColor; varying float vA; varying float vR; uniform vec3 uRing; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard; float edge = smoothstep(0.5, 0.42, r); vec3 c = mix(vColor, uRing, vR * smoothstep(0.34, 0.4, r)); gl_FragColor = vec4(c, edge * vA); }",
    vertexColors: true,
  });
  const points = new THREE.Points(geo, mat); points.renderOrder = 2; scene.add(points);
  const lgeo = new THREE.BufferGeometry();
  const lines = new THREE.LineSegments(lgeo, new THREE.LineBasicMaterial({ vertexColors: true, depthWrite: false }));
  scene.add(lines);
  const ringGroup = new THREE.Group(); scene.add(ringGroup);
  let edges: [number, number, THREE.Color][] = [];
  let bg = new THREE.Color(0, 0, 0);
  const tmp = new THREE.Color();
  let posA: Float32Array, colA: Float32Array, sizeA: Float32Array, alphaA: Float32Array, ringA: Float32Array, lposA: Float32Array, lcolA: Float32Array;

  const radiusFor = (stageIdx: number) => R * (0.22 + (6 - stageIdx) * 0.11);
  function layout() {
    const live = props.contacts;
    const byOrg = new Map<string, Contact[]>();
    live.forEach((c) => { const k = c.organization_id ?? (c.organization_name?.trim().toLowerCase() || "__independent"); byOrg.set(k, [...(byOrg.get(k) ?? []), c]); });
    const groups = [...byOrg.entries()].sort((a, b) => b[1].length - a[1].length);
    const total = Math.max(1, live.length);
    const prev = new Map(nodes.map((n) => [n.id, n]));
    const next: N[] = [{ id: "you", kind: "you", x: 0, y: 0, tx: 0, ty: 0, size: 26, color: css("--primary-hi"), title: "You", sub: `${live.length} relationships` }];
    const stageCols = STAGES.map((_, i) => css(`--o${i + 1}`));
    let angle = -Math.PI / 2;
    groups.forEach(([key, cs]) => {
      const span = Math.max(0.08, (cs.length / total) * Math.PI * 2);
      const mid = angle + span / 2;
      const org = props.orgs.find((o) => o.id === key);
      const name = org?.name ?? cs[0].organization_name ?? "Independent";
      if (key !== "__independent" && (cs.length > 1 || org)) {
        const or = R * 1.02;
        const p = prev.get("org:" + key);
        next.push({ id: "org:" + key, kind: "org", x: p?.x ?? 0, y: p?.y ?? 0, tx: Math.cos(mid) * or, ty: Math.sin(mid) * or, size: 12 + Math.min(14, cs.length * 1.6), color: css("--tx-3"), title: name, sub: `${cs.length} contact${cs.length > 1 ? "s" : ""}`, org: key });
      }
      cs.sort((a, b) => STAGES.findIndex((s) => s.key === b.stage) - STAGES.findIndex((s) => s.key === a.stage)).forEach((c, i) => {
        const si = Math.max(0, STAGES.findIndex((s) => s.key === c.stage));
        const a = angle + span * ((i + 0.5) / cs.length);
        const jitter = ((parseInt(c.id.slice(0, 6), 16) % 100) / 100 - 0.5) * R * 0.06;
        const r = radiusFor(si) + jitter;
        const f = props.fitOf(c);
        const p = prev.get(c.id);
        next.push({ id: c.id, kind: "contact", x: p?.x ?? Math.cos(a) * r * 0.2, y: p?.y ?? Math.sin(a) * r * 0.2, tx: Math.cos(a) * r, ty: Math.sin(a) * r, size: 7 + ((f ?? 30) / 100) * 11, color: stageCols[si], title: c.display_name, sub: `${c.title ?? ""}${c.organization_name ? ` · ${c.organization_name}` : ""} · ${STAGES[si].label}${f != null ? ` · fit ${f}` : ""}`, org: "org:" + key });
      });
      angle += span;
    });
    nodes = next;
    const idx = new Map(nodes.map((n, i) => [n.id, i]));
    bg = css("--s1");
    const line = css("--tx-3").lerp(bg, 0.6), warm = css("--ai"), intro = css("--o4");
    mat.uniforms.uRing.value.copy(css("--tx-1"));
    edges = [];
    nodes.forEach((n, i) => {
      if (n.kind !== "contact") return;
      const oi = idx.get(n.org!); if (oi != null) edges.push([oi, i, line]);
      const c = props.contacts.find((x) => x.id === n.id)!;
      if (STAGES.findIndex((s) => s.key === c.stage) >= 3) edges.push([0, i, warm]);
    });
    props.intros.forEach((x) => { const a = idx.get(x.connector_id), b = x.target_contact_id ? idx.get(x.target_contact_id) : undefined; if (a != null && b != null) edges.push([a, b, intro]); });
    const n = nodes.length;
    posA = new Float32Array(n * 3); colA = new Float32Array(n * 3); sizeA = new Float32Array(n); alphaA = new Float32Array(n); ringA = new Float32Array(n);
    geo.setAttribute("position", new THREE.BufferAttribute(posA, 3)); geo.setAttribute("color", new THREE.BufferAttribute(colA, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(sizeA, 1)); geo.setAttribute("alpha", new THREE.BufferAttribute(alphaA, 1)); geo.setAttribute("ring", new THREE.BufferAttribute(ringA, 1));
    lposA = new Float32Array(edges.length * 6); lcolA = new Float32Array(edges.length * 6);
    lgeo.setAttribute("position", new THREE.BufferAttribute(lposA, 3)); lgeo.setAttribute("color", new THREE.BufferAttribute(lcolA, 3));
    // Stage rings
    ringGroup.clear();
    STAGES.forEach((_, i) => {
      const pts = Array.from({ length: 129 }, (_, k) => new THREE.Vector3(Math.cos((k / 128) * Math.PI * 2) * radiusFor(i), Math.sin((k / 128) * Math.PI * 2) * radiusFor(i), -1));
      ringGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: css("--tx-3").lerp(bg, 0.82) })));
    });
    if (reduce) nodes.forEach((p) => { p.x = p.tx; p.y = p.ty; });
  }

  // Camera / interaction
  let zoom = 1, panX = 0, panY = 0, hover = -1, dragging = false, moved = false, lastX = 0, lastY = 0;
  function resize() {
    W = el.clientWidth; H = el.clientHeight; R = Math.min(W, H) * 0.42;
    const dpr = Math.min(window.devicePixelRatio || 1, 3, Math.sqrt(9_000_000 / Math.max(1, W * H)));
    renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); mat.uniforms.uDpr.value = dpr;
    layout(); updateCam();
  }
  function updateCam() { camera.left = -W / 2 / zoom + panX; camera.right = W / 2 / zoom + panX; camera.top = H / 2 / zoom + panY; camera.bottom = -H / 2 / zoom + panY; camera.updateProjectionMatrix(); }
  const toWorld = (cx: number, cy: number) => { const r = el.getBoundingClientRect(); return { x: (cx - r.left - W / 2) / zoom + panX, y: -(cy - r.top - H / 2) / zoom + panY }; };
  const toScreen = (x: number, y: number) => ({ x: (x - panX) * zoom + W / 2, y: -(y - panY) * zoom + H / 2 });
  function pick(cx: number, cy: number) { const w = toWorld(cx, cy); let best = -1, bd = Infinity; nodes.forEach((n, i) => { const d = Math.hypot(n.x - w.x, n.y - w.y) * zoom; if (d < Math.max(10, n.size / 2 + 4) && d < bd) { bd = d; best = i; } }); return best; }
  const onMove = (e: PointerEvent) => {
    if (dragging) { const dx = e.clientX - lastX, dy = e.clientY - lastY; if (Math.abs(dx) + Math.abs(dy) > 2) moved = true; panX -= dx / zoom; panY += dy / zoom; lastX = e.clientX; lastY = e.clientY; updateCam(); return; }
    hover = pick(e.clientX, e.clientY);
    const r = el.getBoundingClientRect();
    tip.value = hover >= 0 ? { x: e.clientX - r.left, y: e.clientY - r.top, title: nodes[hover].title, sub: nodes[hover].sub } : null;
    renderer.domElement.style.cursor = hover >= 0 ? "pointer" : "grab";
  };
  const onDown = (e: PointerEvent) => { dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY; renderer.domElement.setPointerCapture(e.pointerId); renderer.domElement.style.cursor = "grabbing"; };
  const onUp = (e: PointerEvent) => { dragging = false; renderer.domElement.style.cursor = "grab"; if (!moved) { const i = pick(e.clientX, e.clientY); emit("select", i >= 0 && nodes[i].kind === "contact" ? nodes[i].id : null); } };
  const onWheel = (e: WheelEvent) => { e.preventDefault(); const before = toWorld(e.clientX, e.clientY); zoom = Math.min(4, Math.max(0.5, zoom * Math.exp(-e.deltaY * 0.0015))); const after = toWorld(e.clientX, e.clientY); panX += before.x - after.x; panY += before.y - after.y; updateCam(); };
  const onLeave = () => { hover = -1; tip.value = null; };
  renderer.domElement.addEventListener("pointermove", onMove); renderer.domElement.addEventListener("pointerdown", onDown); renderer.domElement.addEventListener("pointerup", onUp);
  renderer.domElement.addEventListener("wheel", onWheel, { passive: false }); renderer.domElement.addEventListener("pointerleave", onLeave);
  const ro = new ResizeObserver(resize); ro.observe(el);

  let raf = 0, t0 = performance.now();
  const tick = (now: number) => {
    const t = (now - t0) / 1000;
    const sel = props.selected ? nodes.findIndex((n) => n.id === props.selected) : -1;
    const focus = hover >= 0 ? hover : sel;
    const linked = new Set<number>(); if (focus >= 0) edges.forEach(([a, b]) => { if (a === focus) linked.add(b); if (b === focus) linked.add(a); });
    nodes.forEach((n, i) => {
      if (!reduce) { n.x += (n.tx - n.x) * 0.08; n.y += (n.ty - n.y) * 0.08; }
      const bob = reduce || n.kind === "you" ? 0 : Math.sin(t * 0.8 + i * 1.7) * 1.2;
      posA[i * 3] = n.x + bob; posA[i * 3 + 1] = n.y + Math.cos(t * 0.7 + i) * (reduce ? 0 : 1.2); posA[i * 3 + 2] = n.kind === "org" ? 0 : 1;
      colA[i * 3] = n.color.r; colA[i * 3 + 1] = n.color.g; colA[i * 3 + 2] = n.color.b;
      const dimmed = props.dim.has(n.id) || (focus >= 0 && i !== focus && !linked.has(i) && n.kind !== "you");
      alphaA[i] = dimmed ? 0.16 : n.kind === "org" ? 0.55 : 0.95;
      sizeA[i] = n.size * (i === focus ? 1.35 : 1);
      ringA[i] = i === sel ? 1 : 0;
    });
    edges.forEach(([a, b, c], k) => {
      const A = nodes[a], B = nodes[b]; const on = focus < 0 || a === focus || b === focus;
      const dimmed = props.dim.has(A.id) || props.dim.has(B.id);
      const f = dimmed ? 0.08 : on ? (focus >= 0 ? 1 : 0.5) : 0.1;
      lposA.set([posA[a * 3], posA[a * 3 + 1], 0, posA[b * 3], posA[b * 3 + 1], 0], k * 6);
      tmp.copy(c).lerp(bg, 1 - f);
      lcolA.set([tmp.r, tmp.g, tmp.b, tmp.r, tmp.g, tmp.b], k * 6);
    });
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.attributes.size.needsUpdate = true; geo.attributes.alpha.needsUpdate = true; geo.attributes.ring.needsUpdate = true;
    lgeo.attributes.position.needsUpdate = true; lgeo.attributes.color.needsUpdate = true;
    if (Math.floor(t * 10) % 3 === 0) {
      ringLabels.value = STAGES.map((s, i) => { const p = toScreen(0, radiusFor(i)); return { x: p.x, y: p.y, t: s.short }; });
      orgLabels.value = zoom >= 0.8 ? nodes.filter((n) => n.kind === "org").map((n) => { const p = toScreen(n.x, n.y); return { x: p.x, y: p.y, t: n.title, a: Math.atan2(n.y, n.x) }; }) : [];
    }
    renderer.render(scene, camera);
    raf = requestAnimationFrame(tick);
  };
  resize(); raf = requestAnimationFrame(tick);
  rebuild = () => layout();
  destroy = () => { cancelAnimationFrame(raf); ro.disconnect(); renderer.dispose(); geo.dispose(); lgeo.dispose(); mat.dispose(); renderer.domElement.remove(); };
});
watch(() => [props.contacts, props.orgs, props.intros], () => rebuild());
// The theme class flips inside a view transition; re-read the palette once it has settled.
watch(() => props.theme, () => { setTimeout(() => rebuild(), 60); setTimeout(() => rebuild(), 760); });
onBeforeUnmount(() => destroy());
</script>

<template>
  <div ref="host" style="position:absolute;inset:0;overflow:hidden">
    <span v-for="l in ringLabels" :key="l.t" class="mh-mono" :style="{ position: 'absolute', left: l.x + 'px', top: l.y - 14 + 'px', transform: 'translateX(-50%)', fontSize: '10px', letterSpacing: '.08em', color: 'var(--tx-3)', pointerEvents: 'none', textTransform: 'uppercase' }">{{ l.t }}</span>
    <span v-for="l in orgLabels" :key="l.t" :style="{ position: 'absolute', left: l.x + Math.cos(l.a) * 18 + 'px', top: l.y - Math.sin(l.a) * 18 + 'px', transform: `translate(${Math.cos(l.a) >= 0 ? '0' : '-100%'}, -50%)`, fontSize: '11.5px', fontWeight: 600, color: 'var(--tx-2)', pointerEvents: 'none', whiteSpace: 'nowrap' }">{{ l.t }}</span>
    <div v-if="tip" class="mh-card" :style="{ position: 'absolute', left: tip.x + 14 + 'px', top: tip.y + 14 + 'px', padding: '8px 10px', pointerEvents: 'none', maxWidth: '280px', zIndex: 3 }"><b style="font-weight:600;font-size:13px;display:block">{{ tip.title }}</b><span class="mh-small">{{ tip.sub }}</span></div>
  </div>
</template>
