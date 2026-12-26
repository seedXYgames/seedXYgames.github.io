// Live 3D for the page: the player's character and any item, built by the game's own code.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { TargetCamera } from '@babylonjs/core/Cameras/targetCamera';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { Coat, gleam } from '@game/client/coat';
import { detectorParts } from '@game/client/detectors';
import { Figure, LEAP, type Hop } from '@game/client/figure';
import type { Geo } from '@game/client/geo';
import { sculpt } from '@game/client/metalwork';
import { magnetParts, probeParts, spadeParts } from '@game/client/tools';
import { ARMOURS, DETECTORS, DIGGERS, FACE, HAIRS, MAGNETS, PINPOINTERS, SKINS, type ArmourStyle, type Body, type Outfit } from '@game/shared/catalog';
import { finish, natural } from '@game/shared/finish';
import { hashString } from '@game/shared/rng';
import { FineGeo, gearMatter, matter, type Kind } from './fine';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** One transparent canvas that draws only while it is on screen, turned by dragging or with the arrow keys. */
class Stage {
  readonly engine: Engine; readonly scene: Scene; readonly eye: TargetCamera;
  turn = 0; tilt = 0; held = false; private spin = 0; private seen = true;
  constructor(readonly canvas: HTMLCanvasElement, frame: (dt: number) => void) {
    this.engine = new Engine(canvas, true, { alpha: true, premultipliedAlpha: false, stencil: false, powerPreference: 'low-power' }, false);
    this.engine.setHardwareScalingLevel(1 / Math.min(2, devicePixelRatio || 1));
    this.scene = new Scene(this.engine); this.scene.clearColor = new Color4(0, 0, 0, 0); this.scene.autoClear = true; this.scene.skipPointerMovePicking = true;
    this.eye = new TargetCamera('eye', Vector3.Zero(), this.scene); this.eye.minZ = 0.05; this.eye.maxZ = 40;
    const draw = (): void => {
      const dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
      if (!this.held) { this.turn += this.spin * dt; this.spin *= Math.exp(-dt * 3); }
      frame(dt); this.scene.render();
    };
    const go = (): void => { this.engine.stopRenderLoop(); if (this.seen && !document.hidden) this.engine.runRenderLoop(draw); };
    new IntersectionObserver((l) => { this.seen = l[l.length - 1].isIntersecting; go(); }).observe(canvas);
    document.addEventListener('visibilitychange', go);
    new ResizeObserver(() => this.engine.resize()).observe(canvas);
    let x = 0, y = 0;
    canvas.addEventListener('pointerdown', (e) => { this.held = true; x = e.clientX; y = e.clientY; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (!this.held) return; const d = (e.clientX - x) * 0.01; this.turn += d; this.spin = d * 40; this.tilt = Math.max(-0.6, Math.min(0.6, this.tilt + (e.clientY - y) * 0.006)); x = e.clientX; y = e.clientY; });
    for (const n of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(n, () => { this.held = false; });
    canvas.addEventListener('keydown', (e) => { const d = e.key === 'ArrowLeft' ? -0.3 : e.key === 'ArrowRight' ? 0.3 : 0; if (d) { this.turn += d; e.preventDefault(); } });
    go();
  }
}

export type Act = 'search' | 'dig' | 'pinpoint' | 'run' | 'jump' | 'cheer';
export interface Seeker { suit: ArmourStyle; plus: number; color: number; detector: string; act: Act }
const PACK: Outfit = { backL: { key: 'sticker-fox', color: 0 }, backC: { key: 'sticker-grail', color: 3 }, backR: { key: 'sticker-ufo', color: 10 }, lid: { key: 'sticker-smile', color: 2 } };

export function seeker(canvas: HTMLCanvasElement, look: Seeker, ready?: () => void): { set(v: Partial<Seeker>): void; stranger(): void; ready: boolean } {
  let body: Body = { sex: 'male', skin: 1, build: 1, hair: 0, cut: 0, beard: 0, nose: 1, specs: 0 }, at = 0, tick = 0, told = false;
  const hop: Hop = { y: 0, v: 0, up: false, wind: 0 };
  const st = new Stage(canvas, (dt) => {
    at += dt; tick += dt; gleam.t += dt;
    // which side the light comes from never changes, like in the inventory
    const run = look.act === 'run', speed = run ? 4.4 : 0, tool = look.act === 'dig' ? 'digger' : look.act === 'pinpoint' ? 'pinpointer' : look.act === 'cheer' ? 'none' : 'detector';
    const swing = calm.matches ? 0.2 : Math.sin(at * 1.7) * 0.42, r = look.act === 'dig' ? 0.62 : look.act === 'pinpoint' ? 0.55 : 0.92;
    const a = look.act === 'search' || look.act === 'jump' ? swing : look.act === 'pinpoint' ? swing * 0.4 : 0.1;
    if (look.act === 'dig' && tick > 1.7) { tick = 0; f.dig(); }
    if (look.act === 'cheer' && tick > 2.6) { tick = 0; f.cheer(); }
    if (look.act === 'jump' && tick > 1.9) { tick = 0; hop.up = true; hop.wind = 0.09; hop.v = LEAP; hop.y = 0; }
    if (hop.up) { if (hop.wind > 0) hop.wind -= dt; else { hop.v -= 11.5 * dt; hop.y += hop.v * dt; if (hop.y <= 0) { hop.y = 0; hop.v = 0; hop.up = false; } } }
    f.pose(dt, 0, 0, 0, 0, speed, tool, new Vector3(Math.sin(a) * r, look.act === 'pinpoint' ? 0.03 : 0.02, Math.cos(a) * r), false, hop.y);
    const w = st.engine.getAspectRatio(st.eye), d = Math.max(1.98, 1.75 / w) / (2 * Math.tan(0.2)), q = st.turn;
    st.eye.fov = 0.4; st.eye.position.set(Math.sin(q) * d, 1.15 + st.tilt * 2, 0.22 + Math.cos(q) * d); st.eye.setTarget(new Vector3(0, 0.8, 0.22));
    sun.direction.set(-Math.sin(q - 0.7), -0.95, -Math.cos(q - 0.7)).normalize(); rim.direction.set(Math.sin(q + 0.5), -0.35, Math.cos(q + 0.5)).normalize();
    if (!told && f.root.getChildMeshes().filter((m) => m.name === 'head' || m.name === 'body').every((m) => m.getTotalVertices() > 0)) { told = api.ready = true; ready?.(); }
  });
  st.turn = 0.55;
  const { scene } = st, hemi = new HemisphericLight('sky', new Vector3(0, 1, 0), scene), sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene), rim = new DirectionalLight('rim', new Vector3(0, -1, 0), scene);
  hemi.intensity = 0.74; hemi.diffuse = new Color3(1, 0.98, 0.95); hemi.groundColor = new Color3(0.44, 0.42, 0.42); sun.intensity = 0.78; sun.diffuse = new Color3(1, 0.95, 0.85); rim.intensity = 0.35; rim.diffuse = new Color3(0.7, 0.85, 1);
  const mat = new StandardMaterial('figure', scene); mat.specularColor.set(0.06, 0.06, 0.05); new Coat(mat);
  const f = new Figure(scene, mat, (m) => { m.receiveShadows = false; });
  const dress = (): void => {
    const suit = ARMOURS.find((s) => s.style === look.suit) ?? ARMOURS[0], outfit: Outfit = { ...PACK };
    for (const [slot, key] of Object.entries(suit.keys)) outfit[slot as keyof typeof suit.keys] = { key, color: look.color, ...(look.plus ? { plus: look.plus } : {}) };
    f.levels = { detector: look.plus, digger: look.plus, pinpointer: look.plus, magnet: look.plus };
    f.dress(body, outfit, look.detector, 'vanga', 'calabrone', 'kraken');
  };
  dress();
  const api = {
    ready: false,
    set(v: Partial<Seeker>) { if (v.act && v.act !== look.act) { tick = 9; hop.up = false; hop.y = 0; } Object.assign(look, v); dress(); },
    stranger() { const r = (n: number) => Math.floor(Math.random() * n), woman = Math.random() < 0.5; body = { sex: woman ? 'female' : 'male', skin: r(SKINS.length), build: r(3), hair: r(HAIRS.length), cut: r(FACE.cut), beard: woman ? 0 : r(FACE.beard), nose: r(FACE.nose), specs: r(FACE.specs) }; dress(); },
  };
  return api;
}

const VERTEX = `precision highp float;attribute vec3 position;attribute vec3 normal;attribute vec4 color;uniform mat4 world;uniform mat4 viewProjection;varying vec3 vP,vN,vO;varying vec4 vC;
void main(){vec4 w=world*vec4(position,1.0);vP=w.xyz;vO=position;vN=mat3(world)*normal;vC=color;gl_Position=viewProjection*w;}`;
/** Polished metal, stones and leather under a small studio of soft lamps, with no pictures to download. */
const FRAGMENT = `precision highp float;varying vec3 vP,vN,vO;varying vec4 vC;uniform vec3 eye;uniform float wear;
float h(vec3 p){p=fract(p*0.3183+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float lampAt(vec3 d,vec3 c,float r,float s){return smoothstep(r-s,r+s,dot(d,normalize(c)));}
vec3 studio(vec3 d,float s){vec3 c=mix(vec3(0.05,0.04,0.035),vec3(0.36,0.40,0.45),smoothstep(-0.7,0.9,d.y));c+=vec3(1.0,0.93,0.82)*2.3*lampAt(d,vec3(-0.6,0.8,0.7),0.86,0.05+s);c+=vec3(0.7,0.86,1.0)*1.1*lampAt(d,vec3(0.95,0.25,0.35),0.9,0.05+s);c+=vec3(1.0,0.8,0.6)*0.55*lampAt(d,vec3(0.1,-0.4,1.0),0.88,0.1+s);c+=vec3(0.9)*0.5*smoothstep(0.1+s*0.4,0.0,abs(d.y-0.12));return c;}
void main(){vec3 v=normalize(eye-vP),n=normalize(vN);if(dot(n,v)<0.0)n=-n;float k=vC.a*5.0;vec3 base=pow(vC.rgb,vec3(2.2)),c;
 vec3 q=mat3(0.36,0.48,-0.8,-0.8,0.6,0.0,0.48,0.64,0.6)*vO;float dirt=smoothstep(0.2,0.8,n3(q*9.0)*0.55+n3(q.yzx*23.0+3.0)*0.45);
 if(k<1.5)n=normalize(n+(vec3(n3(q*17.0),n3(q*17.0+9.0),n3(q*17.0+21.0))-0.5)*wear*0.3);
 vec3 r=reflect(-v,n);float f=pow(1.0-max(dot(n,v),0.0),5.0),lit=0.45+0.55*max(dot(n,normalize(vec3(-0.5,0.8,0.8))),0.0);
 if(k<1.5){c=mix(base,vec3(1.0),f*0.6)*studio(r,wear*0.35)*1.2+base*lit*0.16;c*=mix(1.0,0.5+0.7*dirt,wear*0.8);}
 else if(k<2.5){vec3 i=refract(-v,n,0.62);c=base*(studio(-i,0.02)*1.5+0.35)+studio(r,0.0)*(0.12+f);}
 else if(k<3.5){c=base*lit*1.15+studio(r,0.2)*(0.12+f*0.5);}
 else c=base*lit*1.3+studio(r,0.35)*(0.03+f*0.2);
 c=c*(2.51*c+0.03)/(c*(2.43*c+0.59)+0.14);gl_FragColor=vec4(pow(clamp(c,0.0,1.0),vec3(1.0/2.2)),1.0);}`;
const KIND: Record<Kind, number> = { metal: 0.2, gem: 0.4, pearl: 0.6, matte: 0.8, leather: 1 };

export function vitrine(canvas: HTMLCanvasElement): { show(key: string, group: string, serial?: string): void } {
  let pop = 1;
  const st = new Stage(canvas, (dt) => {
    if (!st.held && !calm.matches) st.turn += dt * 0.55;
    pop = Math.min(1, pop + dt * 2.6); const s = 1 + 2.2 * (pop - 1) ** 3 + 1.2 * (pop - 1) ** 2;
    root.scaling.setAll(Math.max(0.01, s)); root.rotation.set(0.12 + st.tilt, st.turn, 0); root.position.y = calm.matches ? 0 : Math.sin(performance.now() / 900) * 0.012;
    const d = 0.56 / Math.tan(0.21) / Math.min(1, st.engine.getAspectRatio(st.eye));
    st.eye.fov = 0.42; st.eye.position.set(0, 0.12, d); st.eye.setTarget(Vector3.Zero()); mat.setVector3('eye', st.eye.position);
  });
  const root = new TransformNode('piece', st.scene);
  const mat = new ShaderMaterial('studio', st.scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT }, { attributes: ['position', 'normal', 'color'], uniforms: ['world', 'viewProjection', 'eye', 'wear'] });
  mat.backFaceCulling = false;
  const add = (g: FineGeo): Mesh => {
    const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
    g.kinds.forEach((k, t) => { for (let q = 0; q < 3; q++) { const i = g.idx[t * 3 + q]; idx.push(idx.length); pos.push(g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]); nor.push(g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2]); col.push(g.col[i * 4], g.col[i * 4 + 1], g.col[i * 4 + 2], KIND[k]); } });
    const m = new Mesh('part', st.scene), d = new VertexData(); d.positions = pos; d.normals = nor; d.colors = col; d.indices = idx; d.applyToMesh(m);
    m.material = mat; m.parent = root; m.isPickable = false; m.hasVertexAlpha = false; return m;
  };
  const Fine = class extends FineGeo { constructor(seed = 1) { super(seed, gearMatter); } } as unknown as typeof Geo;
  return {
    show(key, group, serial) {
      for (const m of root.getChildMeshes()) m.dispose(false, false);
      let wear = 0.12;
      if (group === 'finds') {
        const { rgb, grade } = finish(key, serial), g = new FineGeo(hashString(key), matter(rgb ?? natural(key), grade));
        sculpt(g, key, rgb, grade); g.fit(0.5); add(g); wear = [0.95, 0.5, 0.18, 0.02][grade];
      } else if (group === 'detector') {
        const { shaft, coil } = detectorParts((DETECTORS.find((d) => d.key === key) ?? DETECTORS[0]).key, Fine), a = add(shaft as FineGeo), b = add(coil as FineGeo);
        // laid across the view, coil at the bottom
        const K = 0.6;
        a.scaling.setAll(K); b.scaling.setAll(K); a.rotation.x = 0.95; a.position.set(0, 0.17, -0.1); b.position.copyFrom(a.position).addInPlace(new Vector3(0, -Math.sin(0.95), Math.cos(0.95)).scale(K));
      } else {
        const g = (group === 'digger' ? spadeParts(DIGGERS.find((d) => d.key === key) ?? DIGGERS[0], Fine).geo : group === 'pinpointer' ? probeParts(PINPOINTERS.find((d) => d.key === key) ?? PINPOINTERS[0], Fine).geo : magnetParts(MAGNETS.find((d) => d.key === key) ?? MAGNETS[0], Fine)) as FineGeo;
        g.fit(0.5); const m = add(g); m.rotation.x = group === 'magnet' ? -0.5 : 1.1;
      }
      mat.setFloat('wear', wear); st.turn = group === 'finds' ? -0.35 : 0.9; st.tilt = 0; pop = calm.matches ? 1 : 0;
    },
  };
}
