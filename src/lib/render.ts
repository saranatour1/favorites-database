import { buildMesh, STRIDE, type Mesh } from "./mesh";
import type { Part } from "../../convex/model";

/** HTML-in-Canvas, in Chrome 157 and later. TypeScript doesn't know it yet. */
type HtmlInCanvas = {
  texElementSubImage2D(target: number, level: number, x: number, y: number, element: Element, config?: { width: number; height: number }): void;
};
export const canDrawHtml =
  typeof WebGL2RenderingContext !== "undefined" &&
  "texElementSubImage2D" in WebGL2RenderingContext.prototype &&
  "requestPaint" in HTMLCanvasElement.prototype;

/** The window the light comes from, as seen from the viewer's side. */
const KEY = [-0.5, 0.78, 0.375];
const LIGHT = `
uniform vec3 lamp; // the way to the light
uniform vec4 reach; // middle of the item, and the radius the light covers
vec3 toLight(vec3 p) {
  vec3 across = normalize(cross(vec3(0., 1., .001), lamp));
  p = (p - reach.xyz) / reach.w;
  return vec3(dot(p, across), dot(p, cross(lamp, across)), -dot(p, lamp)) * .5 + .5;
}`;

const TONE = `
vec3 tone(vec3 c) {
  c *= .8;
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}`;

/** Soft shadows: sharp where things touch, wider further away. */
const SHADOW = `
uniform sampler2D depths;
uniform mediump sampler2DShadow blocked;
uniform vec4 pass; // light color, and its share of the picture. Share 0 draws it all at once.
float clear(vec3 at) {
  if (any(greaterThan(abs(at.xy - .5), vec2(.5)))) return 1.;
  return texture(blocked, vec3(at.xy, min(at.z - .004, .999)));
}
float lit(vec3 at, float spin) {
  if (any(greaterThan(abs(at.xy - .5), vec2(.5)))) return 1.;
  float ground = min(at.z - .004, .999), sum = 0., found = 0.;
  for (int i = 0; i < 10; i++) {
    float a = float(i) * 2.4 + spin, r = sqrt((float(i) + .5) / 10.) * .05;
    float d = texture(depths, at.xy + r * vec2(cos(a), sin(a))).r;
    if (d < ground) { sum += ground - d; found += 1.; }
  }
  if (found == 0.) return 1.;
  float size = clamp(sum / found * .22, .003, .05), light = 0.;
  for (int i = 0; i < 20; i++) {
    float a = float(i) * 2.4 + spin, r = sqrt((float(i) + .5) / 20.) * size;
    light += texture(blocked, vec3(at.xy + r * vec2(cos(a), sin(a)), ground));
  }
  return light / 20.;
}
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }`;

const DEPTH_VERTEX = `#version 300 es
layout(location=0) in vec3 position;
uniform mat4 view;
${LIGHT}
void main() { gl_Position = vec4(toLight((view * vec4(position, 1.)).xyz) * 2. - 1., 1.); }`;
const DEPTH_FRAGMENT = `#version 300 es
void main() {}`;

const ITEM_VERTEX = `#version 300 es
invariant gl_Position;
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
uniform mat4 view;
uniform vec4 lens; // x scale, y scale, 1 / camera distance, depth range
uniform vec2 shift; // moves the picture by part of a pixel, for clean edges
out vec3 vNormal;
out vec3 vPlace;
out vec3 vEye;
out vec4 vColor;
void main() {
  vec3 p = (view * vec4(position, 1.)).xyz;
  vNormal = mat3(view) * normal;
  vPlace = position;
  vEye = p;
  vColor = color;
  // One lens for both uses: lens.z = 0 is flat, for the room's pictures.
  float w = 1. - p.z * lens.z;
  gl_Position = vec4(p.xy * lens.xy + shift * w, -p.z / lens.w * w, w);
}`;

const ITEM_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vPlace;
in vec3 vEye;
in vec4 vColor;
uniform float rimLight;
out vec4 pixel;
${LIGHT}
${SHADOW}
${TONE}
const vec3 KEY = vec3(${KEY.join()});
const vec3 ACROSS = normalize(cross(vec3(0., 1., 0.), KEY));
const vec3 ALONG = cross(KEY, ACROSS);
float speck(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  #define H(o) fract(sin(dot(i + o, vec3(12.9898, 78.233, 37.719))) * 43758.5453)
  return mix(mix(mix(H(vec3(0,0,0)), H(vec3(1,0,0)), f.x), mix(H(vec3(0,1,0)), H(vec3(1,1,0)), f.x), f.y),
             mix(mix(H(vec3(0,0,1)), H(vec3(1,0,1)), f.x), mix(H(vec3(0,1,1)), H(vec3(1,1,1)), f.x), f.y), f.z);
}
const vec3 RIM = normalize(vec3(.85, .3, -.42));
/** What a shiny thing sees: a blue room, a pale desk, a tall window, a strip of lamp light. */
vec3 room(vec3 r, float blur) {
  vec3 c = mix(mix(vec3(.10, .12, .16), vec3(.44, .41, .37), smoothstep(.1, -.7, r.y)), vec3(.34, .36, .41), smoothstep(-.1, .9, r.y));
  vec2 w = vec2(dot(r, ACROSS), dot(r, ALONG));
  vec2 pane = smoothstep(vec2(.34, .5) + blur, vec2(.34, .5) - blur, abs(w));
  float bars = mix(smoothstep(.0, .05, abs(w.x)) * smoothstep(.0, .05, abs(w.y)), 1., min(blur * 5., 1.));
  c += vec3(2.9, 2.5, 2.05) * pane.x * pane.y * bars * step(0., dot(r, KEY));
  c += vec3(1.1, .6, .36) * smoothstep(.3 + blur, .1 - blur * .3, abs(r.x - .86)) * smoothstep(-.6, .2, r.y);
  return c;
}
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 base = pow(vColor.rgb, vec3(2.2));
  float finish = vColor.a;
  // No real surface is perfectly even. Detail too fine to see fades out.
  float fine = clamp(1.4 - length(fwidth(vPlace)) * 9., 0., 1.);
  float patchy = speck(vPlace * .55) * .6 + speck(vPlace * 1.7) * .4 - .5;
  vec3 rough = vec3(speck(vPlace * 9.), speck(vPlace * 9. + 40.), speck(vPlace * 9. + 80.)) - .5;
  if (finish < .2) {
    vec3 thread = sin(vPlace * 34.);
    n = normalize(n + (rough * .13 + vec3(thread.y, thread.x, thread.y) * .05) * fine);
    base *= 1. + patchy * .16 + (thread.x * thread.y * .04 + rough.x * .07) * fine;
  } else if (finish < .9) {
    bool metal = finish > .5 && finish < .75;
    n = normalize(n + rough * (metal ? .045 : .008) * fine);
    // Blasted aluminium glitters very finely.
    if (metal) base *= 1. + (speck(vPlace * 42.) - .5) * .3 * clamp(1.5 - length(fwidth(vPlace)) * 24., .25, 1.);
    base *= 1. + patchy * .09;
  }
  float facing = dot(n, lamp);
  bool whole = pass.a == 0.;
  float open = facing > -.1 ? whole ? lit(toLight(vEye + n * reach.w * .012), noise(gl_FragCoord.xy) * 6.28) : clear(toLight(vEye + n * reach.w * .012)) : 0.;
  float key = smoothstep(-.12, 1., facing) * open;
  float rim = pow(max(dot(n, RIM), 0.), 1.5);
  vec3 sky = mix(vec3(.25, .225, .20), vec3(.28, .30, .35), n.y * .5 + .5);
  sky *= mix(.5, 1., smoothstep(0., reach.w * .22, vPlace.y)); // Less reaches the foot of it.
  vec3 light = whole ? sky + vec3(1.92, 1.74, 1.5) * key + vec3(.62, .34, .2) * rim * rimLight * .5 : pass.rgb * max(facing, 0.) * open;

  vec3 eye = normalize(vec3(0., 0., reach.w * 5.) - vEye + reach.xyz * vec3(1., 1., 0.));
  vec3 r = reflect(-eye, n);
  float glance = pow(1. - max(dot(n, eye), 0.), 5.);
  float seen = mix(.35, 1., open);
  // One pass in many: the light it brings, and its share of the reflections.
  float share = whole ? 1. : pass.a;
  vec3 shade;
  if (finish > .9) {
    // Screens show a soft wash of their color, never a picture of anything.
    vec2 q = vPlace.xy * .05;
    float wash = smoothstep(.25, .8, speck(vec3(q + speck(vec3(q * 1.6, 3.)) * 1.3, 7.)));
    float band = smoothstep(.35, .75, speck(vec3(q * vec2(1.5, .7) + wash, 21.)));
    if (reach.w > 12.) base = base * (.03 + wash * 1.25) + vec3(.55, .16, .05) * band * wash * .55;
    shade = (base * 1.15 + room(r, .03) * (.02 + glance * .4)) * share;
  } else if (finish > .75) {
    // Glass over a fine grating: panels cut at an angle, each throwing its own rainbow.
    float cut = step(vPlace.x * .9 + 9.2, vPlace.y) * .31 + step(vPlace.y, 6.4 - vPlace.x * .7) * .17;
    float turn = r.x * 1.1 + r.y * .9 + cut;
    vec3 rainbow = clamp(1.6 * cos(6.283 * (turn * 1.5 + vec3(0., .33, .67))) + .25, 0., 1.);
    float flare = smoothstep(.3, .0, abs(fract(turn * .9 + .12) - .5));
    shade = base * light * (.82 + cut * .6) + rainbow * flare * .55 * (light + .25 * share) + room(r, .04) * (.05 + glance * .6) * seen * share;
  } else if (finish > .5) {
    shade = base * (light * .4 + room(r, .22) * .95 * seen * share) + room(r, .08) * (.06 + glance * .5) * seen * share;
  } else if (finish > .2) {
    shade = base * light + room(r, .05) * (.05 + glance * .55) * seen * share;
  } else {
    shade = base * light;
    shade += base * pow(1. - max(dot(n, eye), 0.), 2.5) * .3 * light; // Cloth catches light at its edge.
    shade += room(r, .5) * .012 * share;
  }
  pixel = whole ? vec4(tone(shade), 1.) : vec4(shade, pass.a);
}`;

/** The shadow an item drops on whatever it stands on. */
const GROUND_VERTEX = `#version 300 es
uniform vec4 corners[4];
uniform vec3 spots[4];
out vec3 vAt;
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vAt = spots[gl_VertexID];
  gl_Position = corners[gl_VertexID];
}`;
const GROUND_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vAt;
in vec2 uv;
uniform float alpha;
out vec4 pixel;
${LIGHT}
${SHADOW}
void main() {
  float dark = pass.a == 0. ? 1. - lit(toLight(vAt), noise(gl_FragCoord.xy) * 6.28) : (1. - clear(toLight(vAt))) * pass.r;
  float edge = smoothstep(1., .55, length(uv - .5) * 2.);
  pixel = vec4(vec3(.045, .008, .0) * dark, dark) * edge * alpha;
}`;

const QUAD_VERTEX = `#version 300 es
uniform vec4 corners[4]; // Already on screen, with w for perspective.
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = corners[gl_VertexID];
}`;

const QUAD_FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
uniform float alpha;
out vec4 pixel;
void main() { pixel = texture(image, uv) * alpha; }`;

/** Turns the summed light of many passes into a picture. */
const DEVELOP_FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
uniform float alpha;
out vec4 pixel;
${TONE}
void main() {
  vec4 sum = texture(image, uv);
  float cover = min(sum.a, 1.);
  pixel = vec4(tone(sum.rgb / max(cover, 1e-4)) * cover, cover) * alpha;
}`;
const SCREEN = [-1, -1, 0, 1, 1, -1, 0, 1, -1, 1, 0, 1, 1, 1, 0, 1];

type Pass = { lamp: number[]; color: number[]; fall: number; shift: number[] };
/** Light from all around, taken one direction at a time: a soft window, and a dim warm room. */
const PASSES = (() => {
  const halton = (i: number, base: number) => {
    let [f, r] = [1, 0];
    for (; i > 0; i = Math.floor(i / base)) r += (i % base) * (f /= base);
    return r;
  };
  const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
  const [SUN, SKY] = [24, 48];
  const passes: Pass[] = [];
  for (let i = 0; i < SUN; i++) {
    const [a, r] = [i * 2.4, Math.sqrt((i + 0.5) / SUN) * 0.13];
    const lamp = unit([KEY[0] + Math.cos(a) * r, KEY[1] + Math.sin(a) * r * 0.6, KEY[2] + Math.sin(a) * r * 0.8]);
    passes.push({ lamp, color: [2.25, 2.04, 1.76].map((c) => c / SUN), fall: 0.66 / SUN, shift: [] });
  }
  for (let i = 0; i < SKY; i++) {
    const y = 1 - (2 * i + 1) / SKY;
    const [a, r] = [i * 2.39996, Math.sqrt(1 - y * y)];
    const lamp = [Math.cos(a) * r, y, Math.sin(a) * r];
    // Bright towards the window, a lamp behind on the right, warm wood from below.
    const side = Math.max(-lamp[0], 0);
    const back = Math.max(lamp[0] * 0.8 - lamp[2] * 0.6, 0) ** 3;
    const from = y > 0 ? [0.26 + side * 0.5 + back * 1.5, 0.28 + side * 0.47 + back * 0.9, 0.33 + side * 0.44 + back * 0.55] : [0.27, 0.245, 0.215];
    passes.push({ lamp, color: from.map((c) => (c * 4) / SKY), fall: y > 0 ? (0.5 * 4 * y) / SKY / 2 : 0, shift: [] });
  }
  passes.forEach((pass, i) => (pass.shift = [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]));
  return passes;
})();

export type Pose = { yaw: number; pitch: number };
/** Where an item is on screen: its middle, in CSS pixels, and its scale. */
export type Placement = Pose & { x: number; y: number; perCm: number; depth: number };

type Loaded = Mesh & { array: WebGLVertexArrayObject; buffer: WebGLBuffer };
const NAMES = ["view", "lens", "rimLight", "corners", "spots", "alpha", "reach", "depths", "blocked", "lamp", "pass", "shift"] as const;
type Names = (typeof NAMES)[number];
const SHADOW_SIZE = 1024;
type Program = { program: WebGLProgram; at: Record<Names, WebGLUniformLocation | null> };

/** Draws items and HTML panels. Nothing runs between calls. */
export class Renderer {
  private gl: WebGL2RenderingContext;
  private item: Program;
  private quad: Program;
  private ground: Program;
  private depth: Program;
  private develop: Program;
  private mark: Program;
  /** Where the passes add up, when this browser can. */
  private film: { frame: WebGLFramebuffer; image: WebGLTexture; depth: WebGLRenderbuffer; size: string } | null = null;
  readonly canRefine: boolean;
  private done = 0;
  private shadow: WebGLFramebuffer;
  private copy: WebGLFramebuffer;
  private noArray: WebGLVertexArrayObject;
  private meshes = new Map<string, Loaded>();
  private panels = new Map<number, { texture: WebGLTexture; size: string }>();
  private density = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) throw new Error("This browser can't draw 3D.");
    this.gl = gl;
    this.item = link(gl, ITEM_VERTEX, ITEM_FRAGMENT);
    this.quad = link(gl, QUAD_VERTEX, QUAD_FRAGMENT);
    this.ground = link(gl, GROUND_VERTEX, GROUND_FRAGMENT);
    this.depth = link(gl, DEPTH_VERTEX, DEPTH_FRAGMENT);
    this.mark = link(gl, ITEM_VERTEX, DEPTH_FRAGMENT);
    this.develop = link(gl, QUAD_VERTEX, DEVELOP_FRAGMENT);
    this.canRefine = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
    this.noArray = gl.createVertexArray();
    this.copy = gl.createFramebuffer();
    this.shadow = gl.createFramebuffer();
    // One depth texture, read two ways: as distances, and as a soft yes or no.
    gl.activeTexture(gl.TEXTURE1);
    const depths = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, depths);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depths, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, depths);
    for (const [unit, filter, compare] of [[1, gl.NEAREST, gl.NONE], [2, gl.LINEAR, gl.COMPARE_REF_TO_TEXTURE]]) {
      const sampler = gl.createSampler();
      gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, filter);
      gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, filter);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(sampler, gl.TEXTURE_COMPARE_MODE, compare);
      gl.bindSampler(unit, sampler);
    }
    gl.activeTexture(gl.TEXTURE0);
    for (const { program, at } of [this.item, this.ground]) {
      gl.useProgram(program);
      gl.uniform1i(at.depths, 1);
      gl.uniform1i(at.blocked, 2);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Uploads an item once and keeps the last dozen. */
  load(id: string, parts: () => Part[]): Mesh {
    const gl = this.gl;
    let mesh = this.meshes.get(id);
    if (mesh) {
      this.meshes.delete(id); // Moves it to the end, as the newest.
    } else {
      mesh = { ...buildMesh(parts()), array: gl.createVertexArray(), buffer: gl.createBuffer() };
      gl.bindVertexArray(mesh.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
      gl.vertexAttribPointer(1, 3, gl.BYTE, true, STRIDE, 12);
      gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
      for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
      const oldest = this.meshes.keys().next();
      if (this.meshes.size >= 12 && !oldest.done) this.forget(oldest.value);
    }
    this.meshes.set(id, mesh);
    return mesh;
  }

  /**
   * A flat picture of an item, with its shadow, for its place in the room.
   * Sizes are in centimetres: the item's own, and the margin its shadow needs.
   */
  picture(id: string, parts: Part[], pose: Pose, pixelsPerCm: number, target: HTMLCanvasElement, stands = true) {
    let mesh = this.load(id, () => parts) as Loaded;
    const view = turned(pose, [0, 0, 0]);
    const box = project(mesh, view);
    const size = { width: box.right - box.left, height: box.top - box.bottom };
    const fall = stands ? size.height : 0;
    const margin = { left: 0.5 + fall * 0.12, right: 0.5 + fall * 0.8, top: 0.5, bottom: 0.5 + fall * 0.16 };
    const width = size.width + margin.left + margin.right;
    const height = size.height + margin.top + margin.bottom;
    const scale = Math.min(pixelsPerCm, 2000 / Math.max(width, height));
    this.begin(Math.ceil(width * scale), Math.ceil(height * scale), 1);
    view[12] -= (box.left - margin.left + box.right + margin.right) / 2;
    view[13] -= (box.top + margin.top + box.bottom - margin.bottom) / 2;
    const lens = [2 / width, 2 / height, 0, 600];
    const [w, h] = [this.canvas.width, this.canvas.height];
    const keep = () => {
      if (target.width !== w) target.width = w;
      if (target.height !== h) target.height = h;
      const flat = target.getContext("2d")!;
      flat.clearRect(0, 0, w, h);
      flat.drawImage(this.canvas, 0, 0);
    };
    this.drawItem(mesh, view, lens, 1, stands ? 0.8 : 0);
    keep();
    /** Works out the real light, a little at a time. Returns false once it's done. */
    let done = 0;
    const refine = () => {
      if (!this.canRefine) return false;
      mesh = this.load(id, () => parts) as Loaded; // Other items may have pushed it out.
      this.begin(w, h, 1);
      this.expose(mesh, view, lens, stands ? 0.9 : 0, done, done + 4);
      done += 4;
      if (done < PASSES.length) return true;
      this.show(1);
      keep();
      return false;
    };
    return { size: { ...size, margin }, refine };
  }

  /** Clears the canvas and sets its size, in CSS pixels. */
  begin(width: number, height: number, density: number) {
    const gl = this.gl;
    const [w, h] = [Math.round(width * density), Math.round(height * density)];
    this.density = density;
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  /** Draws a loaded item, and its shadow when it stands on something. */
  thing(id: string, placement: Placement, shadow: number) {
    const set = this.frame(id, placement);
    if (set) this.drawItem(set.mesh, set.view, set.lens, 2.2, shadow);
  }

  /**
   * Works out the real light for an item that stands still, a few directions
   * at a time. Returns true once it can be shown with `show`.
   */
  refine(id: string, placement: Placement, shadow: number, restart: boolean) {
    if (!this.canRefine) return false;
    if (restart) this.done = 0;
    const set = this.frame(id, placement);
    if (!set) return false;
    if (this.done < PASSES.length) {
      this.expose(set.mesh, set.view, set.lens, shadow, this.done, this.done + 6);
      this.done += 6;
    }
    return this.done >= PASSES.length;
  }

  /** Draws the worked-out light over what's on the canvas. */
  show(alpha: number) {
    if (this.film) this.drawQuad(SCREEN, alpha, this.film.image, this.develop);
  }

  private frame(id: string, { x, y, perCm, yaw, pitch, depth }: Placement) {
    const mesh = this.meshes.get(id);
    if (!mesh) return null;
    const [w, h] = [this.canvas.width / this.density, this.canvas.height / this.density];
    const centre = mesh.min.map((v, i) => (v + mesh.max[i]) / 2);
    const radius = Math.hypot(...mesh.max.map((v, i) => v - centre[i]));
    const view = turned({ yaw, pitch }, centre);
    view[12] += (x - w / 2) / perCm;
    view[13] += (h / 2 - y) / perCm;
    // depth 0 is flat, like the pictures in the room. depth 1 is close up.
    const lens = [(2 * perCm) / w, (2 * perCm) / h, depth / (radius * 5), radius * 8];
    return { mesh, view, lens };
  }

  /** Copies live HTML into a texture. Call it from the canvas's paint event. */
  copyPanel(key: number, element: HTMLElement, density: number) {
    const gl = this.gl;
    const [w, h] = [Math.ceil(element.offsetWidth * density), Math.ceil(element.offsetHeight * density)];
    let panel = this.panels.get(key);
    if (panel?.size !== `${w}x${h}`) {
      this.forgetPanel(key);
      panel = { texture: gl.createTexture(), size: `${w}x${h}` };
      gl.bindTexture(gl.TEXTURE_2D, panel.texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    // Copying draws over what's there, so the last copy has to go first.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.copy);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, panel!.texture, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, panel!.texture);
    (gl as unknown as HtmlInCanvas).texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element, { width: w, height: h });
    this.panels.set(key, panel!);
  }

  /** Draws a copied panel where `matrix` puts the element on the page. */
  panel(key: number, element: HTMLElement, matrix: DOMMatrix, alpha: number) {
    const panel = this.panels.get(key);
    if (!panel) return;
    const [w, h] = [this.canvas.width / this.density, this.canvas.height / this.density];
    const [right, bottom] = [element.offsetWidth, element.offsetHeight];
    const corners = [[0, 0], [right, 0], [0, bottom], [right, bottom]].flatMap(([x, y]) => {
      const p = matrix.transformPoint({ x, y });
      return [(p.x / w) * 2 - p.w, p.w - (p.y / h) * 2, 0, p.w];
    });
    this.drawQuad(corners, alpha, panel.texture);
  }

  forgetPanel(key: number) {
    this.gl.deleteTexture(this.panels.get(key)?.texture ?? null);
    this.panels.delete(key);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private forget(id: string) {
    const mesh = this.meshes.get(id)!;
    this.gl.deleteBuffer(mesh.buffer);
    this.gl.deleteVertexArray(mesh.array);
    this.meshes.delete(id);
  }

  /** Adds passes `first` to `last` to the film. */
  private expose(mesh: Loaded, view: Float32Array, lens: number[], shadow: number, first: number, last: number) {
    const gl = this.gl;
    const [w, h] = [this.canvas.width, this.canvas.height];
    if (this.film?.size !== `${w}x${h}`) {
      if (this.film) {
        gl.deleteFramebuffer(this.film.frame);
        gl.deleteTexture(this.film.image);
        gl.deleteRenderbuffer(this.film.depth);
      }
      this.film = { frame: gl.createFramebuffer(), image: gl.createTexture(), depth: gl.createRenderbuffer(), size: `${w}x${h}` };
      gl.bindTexture(gl.TEXTURE_2D, this.film.image);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindRenderbuffer(gl.RENDERBUFFER, this.film.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.film.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.film.image, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.film.depth);
    }
    if (first === 0) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.film.frame);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    for (const pass of PASSES.slice(first, last)) this.drawItem(mesh, view, lens, 0, shadow, pass);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private drawItem(mesh: Loaded, view: Float32Array, lens: number[], rim: number, shadow: number, pass?: Pass) {
    const gl = this.gl;
    const lamp = pass?.lamp ?? KEY;
    const centre = mesh.min.map((v, i) => (v + mesh.max[i]) / 2);
    const radius = Math.hypot(...mesh.max.map((v, i) => v - centre[i]));
    const reach = [...place(view, centre), radius * 1.02];

    // First from the window's side, to learn what the light can't reach.
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.disable(gl.BLEND);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.depth.program);
    gl.uniformMatrix4fv(this.depth.at.view, false, view);
    gl.uniform4fv(this.depth.at.reach, reach);
    gl.uniform3fv(this.depth.at.lamp, lamp);
    gl.bindVertexArray(mesh.array);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    gl.bindFramebuffer(gl.FRAMEBUFFER, pass ? this.film!.frame : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    if (shadow > 0 && (!pass || pass.fall > 0)) {
      const r = radius * 2.6;
      const spots = [[-r, r], [r, r], [-r, -r], [r, -r]].map(([x, z]) => place(view, [centre[0] + x, mesh.min[1], centre[2] + z]));
      gl.useProgram(this.ground.program);
      gl.uniform4fv(this.ground.at.corners, spots.flatMap(([x, y, z]) => [x * lens[0], y * lens[1], 0.999 * (1 - z * lens[2]), 1 - z * lens[2]]));
      gl.uniform3fv(this.ground.at.spots, spots.flat());
      gl.uniform4fv(this.ground.at.reach, reach);
      gl.uniform1f(this.ground.at.alpha, shadow);
      gl.uniform3fv(this.ground.at.lamp, lamp);
      gl.uniform4fv(this.ground.at.pass, pass ? [pass.fall, 0, 0, 1] : [0, 0, 0, 0]);
      if (!pass) gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      if (pass) {
        // Only where the item isn't, so the passes add up cleanly.
        gl.clear(gl.DEPTH_BUFFER_BIT);
        this.fill(mesh, view, lens, reach, lamp, rim, pass, false);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(this.ground.program);
      }
      gl.bindVertexArray(this.noArray);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (pass) {
      this.fill(mesh, view, lens, reach, lamp, rim, pass, false);
      gl.enable(gl.BLEND);
    }
    gl.blendFunc(gl.ONE, pass ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    this.fill(mesh, view, lens, reach, lamp, rim, pass, true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  /** Draws the item itself. Without color it only marks how near it is. */
  private fill(mesh: Loaded, view: Float32Array, lens: number[], reach: number[], lamp: number[], rim: number, pass: Pass | undefined, color: boolean) {
    const gl = this.gl;
    const [w, h] = [this.canvas.width, this.canvas.height];
    const { program, at } = color ? this.item : this.mark;
    gl.useProgram(program);
    gl.uniform3fv(at.lamp, lamp);
    gl.uniform4fv(at.pass, pass ? [...pass.color, 1 / PASSES.length] : [0, 0, 0, 0]);
    gl.uniform2fv(at.shift, pass ? [(pass.shift[0] * 2) / w, (pass.shift[1] * 2) / h] : [0, 0]);
    gl.uniformMatrix4fv(at.view, false, view);
    gl.uniform4fv(at.lens, lens);
    gl.uniform4fv(at.reach, reach);
    gl.uniform1f(at.rimLight, rim);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.colorMask(color, color, color, color);
    gl.bindVertexArray(mesh.array);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    gl.colorMask(true, true, true, true);
  }

  private drawQuad(corners: number[], alpha: number, texture: WebGLTexture, { program, at } = this.quad) {
    const gl = this.gl;
    gl.useProgram(program);
    gl.uniform4fv(at.corners, corners);
    gl.uniform1f(at.alpha, alpha);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.bindVertexArray(this.noArray);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
}

const place = (m: Float32Array, p: number[]) =>
  [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]);

/** Turns by yaw, then tips by pitch, around `centre`. Column-major. */
function turned({ yaw, pitch }: Pose, [x, y, z]: number[]) {
  const [s, c, t, k] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  const m = new Float32Array([c, t * s, -k * s, 0, 0, k, t, 0, s, -t * c, k * c, 0, 0, 0, 0, 1]);
  for (let i = 0; i < 3; i++) m[12 + i] = -(m[i] * x + m[4 + i] * y + m[8 + i] * z);
  return m;
}

function project({ data, count }: Mesh, m: Float32Array) {
  const at = new DataView(data);
  const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [0, 4, 8].map((o) => at.getFloat32(i * STRIDE + o, true));
    const u = m[0] * x + m[4] * y + m[8] * z;
    const v = m[1] * x + m[5] * y + m[9] * z;
    box.left = Math.min(box.left, u);
    box.right = Math.max(box.right, u);
    box.bottom = Math.min(box.bottom, v);
    box.top = Math.max(box.top, v);
  }
  return box;
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const logs = gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s));
    throw new Error(`Shader: ${[gl.getProgramInfoLog(program), ...logs].join("\n")}`);
  }
  const at = Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)]));
  return { program, at: at as Program["at"] };
}
