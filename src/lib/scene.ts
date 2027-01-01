import type { Part } from "../../convex/model";
import { buildMesh, STRIDE, type Mesh } from "./mesh";

type HtmlInCanvas = {
  texElementSubImage2D(target: number, level: number, x: number, y: number, element: Element, config: { width: number; height: number }): void;
};
export type DrawableCanvas = HTMLCanvasElement & {
  requestPaint(): void;
  updateElementGeometry?(element: Element, options: { canvasTransform: DOMMatrix }): void;
};
export const canDrawHtml =
  typeof WebGL2RenderingContext !== "undefined" &&
  "texElementSubImage2D" in WebGL2RenderingContext.prototype &&
  "requestPaint" in HTMLCanvasElement.prototype;

export type Vec = [number, number, number];
type Matrix = Float32Array;

export type Camera = { eye: Vec; look: Vec; fov: number; shift: [number, number] };
export type Thing = { id: string; parts: () => Part[]; at: Vec; yaw?: number; scale?: number; seed?: number };
export type Look = { centre: Vec; radius: number };
export type Shade = { spare: number[]; dim: number; soft: number };

const SUN = unit([-0.6, 0.5, 0.62]);

const COMMON = `#version 300 es
precision highp float;
uniform vec3 lamp;
uniform vec4 reach;
vec3 toLight(vec3 p) {
  vec3 across = normalize(cross(vec3(0., 1., .001), lamp));
  p = (p - reach.xyz) / reach.w;
  return vec3(dot(p, across), dot(p, cross(lamp, across)), -dot(p, lamp)) * .5 + .5;
}`;

const TONE = `
uniform vec4 spare;
uniform float dim;
uniform float soft;
uniform sampler2D glow;
uniform float lift;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 tone(vec3 c) {
  c *= .86;
  c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
  return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
}
vec3 print(vec3 c, vec2 at) {
  float light = 1. - dim * smoothstep(0., 1., length(max(abs(at - spare.xy) - spare.zw * .6, 0.)) / soft);
  if (lift > 0.) light += .48 * lift * texture(glow, at / vec2(textureSize(glow, 0) * 2)).r;
  c *= light;
  return max(tone(c) + (grain(at) - .5) * .022, 0.);
}`;

const DEPTH_VERTEX = `${COMMON}
layout(location=0) in vec3 position;
uniform mat4 model;
void main() { gl_Position = vec4(toLight((model * vec4(position, 1.)).xyz) * 2. - 1., 1.); }`;
const DEPTH_FRAGMENT = `#version 300 es
void main() {}`;

const VERTEX = `${COMMON}
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
uniform mat4 model;
uniform mat4 camera;
uniform vec2 nudge;
out vec3 vNormal;
out vec3 vPlace;
out vec3 vWorld;
out vec4 vColor;
void main() {
  vec4 world = model * vec4(position, 1.);
  vNormal = mat3(model) * normal;
  vPlace = position;
  vWorld = world.xyz;
  vColor = color;
  gl_Position = camera * world;
  gl_Position.xy += nudge * gl_Position.w;
}`;

const FRAGMENT = `${COMMON}
in vec3 vNormal;
in vec3 vPlace;
in vec3 vWorld;
in vec4 vColor;
uniform vec3 eye;
uniform vec4 pass;
uniform bool sunny;
uniform int kind;
uniform vec2 self;
uniform sampler2D depths;
uniform mediump sampler2DShadow blocked;
out vec4 pixel;
${TONE}
const vec3 SUN = vec3(${SUN.join()});

float speck(vec3 p) {
  vec3 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  #define H(o) fract(sin(dot(i + o, vec3(12.9898, 78.233, 37.719))) * 43758.5453)
  return mix(mix(mix(H(vec3(0,0,0)), H(vec3(1,0,0)), f.x), mix(H(vec3(0,1,0)), H(vec3(1,1,0)), f.x), f.y),
             mix(mix(H(vec3(0,0,1)), H(vec3(1,0,1)), f.x), mix(H(vec3(0,1,1)), H(vec3(1,1,1)), f.x), f.y), f.z);
}
float cloud(vec3 p) { return speck(p) * .55 + speck(p * 2.1 + 7.) * .28 + speck(p * 4.3 + 19.) * .17; }

float clear(vec3 at) {
  if (any(greaterThan(abs(at - .5), vec3(.5)))) return 1.;
  return texture(blocked, vec3(at.xy, at.z - .0016));
}
float lit(vec3 at, float spin) {
  if (any(greaterThan(abs(at - .5), vec3(.5)))) return 1.;
  float ground = at.z - .0022, sum = 0., found = 0.;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 2.4 + spin, r = sqrt((float(i) + .5) / 8.) * .02;
    float d = texture(depths, at.xy + r * vec2(cos(a), sin(a))).r;
    if (d < ground) { sum += ground - d; found += 1.; }
  }
  if (found == 0.) return 1.;
  float size = clamp(sum / found * .07, .0007, .02), light = 0.;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.4 + spin, r = sqrt((float(i) + .5) / 12.) * size;
    light += texture(blocked, vec3(at.xy + r * vec2(cos(a), sin(a)), ground));
  }
  return light / 12.;
}

float window(vec3 p, vec3 anchor, vec2 size) {
  vec3 across = normalize(cross(vec3(0., 1., 0.), SUN)), along = cross(SUN, across), q = p - anchor;
  vec3 hit = q + lamp * (190. - dot(q, SUN)) / max(dot(lamp, SUN), .2);
  vec2 at = vec2(dot(hit, across), dot(hit, along));
  vec2 soft = pass.a == 0. ? vec2(3.) : vec2(.5);
  vec2 frame = smoothstep(size + soft, size - soft, abs(at));
  vec2 step2 = vec2(size.x * 2. / 3., size.y), bar = abs(mod(at + size + step2 * .5, step2) - step2 * .5);
  vec2 open = smoothstep(vec2(1.9) - soft * .5, vec2(1.9) + soft * .5, bar);
  return frame.x * frame.y * open.x * open.y;
}
float beam(vec3 p) {
  return max(window(p, vec3(-52., 88., 20.), vec2(74., 62.)), window(p, vec3(262., 104., 50.), vec2(70., 78.)));
}

vec3 room(vec3 r, float blur) {
  vec3 across = normalize(cross(vec3(0., 1., 0.), SUN)), along = cross(SUN, across);
  vec3 c = mix(mix(vec3(.13, .07, .05), vec3(.20, .15, .12), smoothstep(.1, -.7, r.y)), vec3(.24, .16, .13), smoothstep(-.1, .9, r.y));
  vec2 w = vec2(dot(r, across), dot(r, along));
  vec2 pane = smoothstep(vec2(.3, .44) + blur, vec2(.3, .44) - blur, abs(w));
  float bars = mix(smoothstep(.0, .05, abs(w.x)) * smoothstep(.0, .05, abs(w.y)), 1., min(blur * 5., 1.));
  c += vec3(2.5, 1.9, 1.3) * pane.x * pane.y * bars * step(0., dot(r, SUN));
  c += vec3(.5, .24, .13) * smoothstep(.34 + blur, .1 - blur * .3, abs(r.x - .86)) * smoothstep(-.6, .2, r.y);
  return c;
}

vec3 picture(vec3 base, vec2 q) {
  q /= self.y;
  float high = q.y;
  vec3 c = mix(base * 1.15 + vec3(.05, .03, .02), base * .34, smoothstep(.0, .95, high));
  vec2 sun = vec2(.22 * sin(self.x * 5.), .5 + .1 * sin(self.x * 3.));
  c += (base + .12) * .55 * smoothstep(.13, .125, length(q - sun));
  for (int i = 0; i < 4; i++) {
    float f = float(i), top = .42 - f * .105 + (cloud(vec3(q.x * (2.2 + f * 1.3) + self.x * 9. + f * 4., f, self.x)) - .5) * (.3 - f * .03);
    c = mix(c, base * (.42 - f * .1), smoothstep(.004, -.004, high - top));
  }
  return c * .62;
}

void main() {
  vec3 n = normalize(vNormal), e = normalize(eye - vWorld);
  if (kind == 0 && !gl_FrontFacing) n = -n;
  vec3 base = pow(vColor.rgb, vec3(2.2));
  float finish = vColor.a, near = length(fwidth(vPlace));
  float fine = clamp(1.4 - near * 9., 0., 1.);
  float shine = 0.;
  if (kind == 1) {
    float a = cloud(vec3(vWorld.xy * .035, 1.)), b = cloud(vec3(vWorld.xy * vec2(.22, .3), 4.));
    base = mix(vec3(.27, .066, .032), vec3(.42, .125, .064), a) * (.86 + b * .28);
    float broad = clamp(1.3 - near * 1.6, 0., 1.);
    n.xy += (vec2(cloud(vec3(vWorld.xy * .5, 9.)), cloud(vec3(vWorld.xy * .5, 30.))) - .5) * .3 * broad;
    n.xy += (vec2(cloud(vec3(vWorld.xy * 2.4, 9.)), cloud(vec3(vWorld.xy * 2.4, 30.))) - .5) * .16 * fine;
    if (vWorld.y < 9.) base = vec3(.27, .07, .035) * mix(1., .25, smoothstep(8.2, 8.8, vWorld.y));
    n = normalize(n);
  } else if (kind == 2) {
    float plank = floor(vWorld.x / 15.), offset = fract(sin(plank * 91.7) * 437.) * 200.;
    float piece = plank + floor((vWorld.z + offset) / 120.) * 17.;
    float tint = fract(sin(piece * 12.9) * 4375.);
    float wood = cloud(vec3(vWorld.x * .9, piece * 3., vWorld.z * .05)), vein = cloud(vec3(vWorld.x * 3.2, piece, vWorld.z * .12));
    base = mix(vec3(.13, .045, .018), vec3(.28, .115, .05), wood * .7 + tint * .35) * (.75 + vein * .45);
    float gap = abs(fract(vWorld.x / 15.) - .5) * 15.;
    base *= mix(.2, 1., smoothstep(7.5, 7.25, gap));
    n = normalize(n + vec3((vein - .5) * .1, 0., 0.));
    shine = .5;
  } else {
    float patchy = speck(vPlace * .55) * .6 + speck(vPlace * 1.7) * .4 - .5;
    vec3 rough = vec3(speck(vPlace * 9.), speck(vPlace * 9. + 40.), speck(vPlace * 9. + 80.)) - .5;
    if (finish > .1 && finish < .2) {
      vec3 q = vPlace * 7.;
      float a = speck(q), pebble = smoothstep(.25, .7, a);
      n = normalize(n + (vec3(speck(q + vec3(.35, 0., 0.)), speck(q + vec3(0., .35, 0.)), speck(q + vec3(0., 0., .35))) - a) * -1.3 * fine);
      base *= mix(1., mix(.45, 1.2, pebble), fine) * (1. + patchy * .2);
    } else if (finish < .2) {
      vec3 thread = sin(vPlace * 34.);
      n = normalize(n + (rough * .13 + vec3(thread.y, thread.x, thread.y) * .05) * fine);
      base *= 1. + patchy * .16 + (thread.x * thread.y * .04 + rough.x * .07) * fine;
    } else if (finish < .9) {
      bool metal = finish > .5 && finish < .75;
      n = normalize(n + rough * (metal ? .045 : .01) * fine);
      if (metal) base *= 1. + (speck(vPlace * 42.) - .5) * .3 * clamp(1.5 - near * 24., .25, 1.);
      base *= 1. + patchy * .1;
    }
  }

  bool whole = pass.a == 0.;
  float facing = dot(n, lamp), open = 0.;
  if (facing > 0.) {
    vec3 at = toLight(vWorld + n * reach.w * .002);
    open = whole ? lit(at, grain(gl_FragCoord.xy) * 6.28) : clear(at);
    if (whole || sunny) open *= beam(vWorld);
  }
  vec3 sky = mix(vec3(.13, .07, .045), vec3(.20, .165, .15), n.y * .5 + .5) + vec3(.10, .09, .085) * max(-n.x, 0.);
  vec3 light = whole ? sky + vec3(2.7, 2.04, 1.38) * max(facing, 0.) * open : pass.rgb * max(facing, 0.) * open;
  if (all(greaterThan(vWorld, vec3(202.9, 7., 2.))) && all(lessThan(vWorld, vec3(329.2, 202., 58.)))) {
    vec3 way = vec3(258., 172., 84.) - vWorld;
    float far = length(way);
    light += vec3(1.5, 1.08, .7) * (max(dot(n, way / far), 0.) * .85 + .15) * 7200. / (far * far + 2400.) * .42 * (whole ? 1. : pass.a);
  }

  vec3 r = reflect(-e, n);
  float glance = pow(1. - max(dot(n, e), 0.), 5.);
  float seen = mix(.25, 1., open), share = whole ? 1. : pass.a;
  vec3 shade;
  if (kind != 0) {
    shade = base * light + room(r, .3) * (shine * (.012 + glance * .16)) * seen * share;
  } else if (finish > .9) {
    shade = base * .95;
    if (self.y > 11.) shade = picture(base, vPlace.xy);
    shade = (shade + room(r, .04) * (.012 + glance * .35)) * share;
  } else if (finish > .75) {
    float cut = step(vPlace.x * .9 + 9.2, vPlace.z + 8.) * .31 + step(vPlace.z + 8., 6.4 - vPlace.x * .7) * .17;
    float turn = r.x * 1.1 + r.y * .9 + cut;
    vec3 rainbow = clamp(1.6 * cos(6.283 * (turn * 1.5 + vec3(0., .33, .67))) + .25, 0., 1.);
    float flare = smoothstep(.3, .0, abs(fract(turn * .9 + .12) - .5));
    shade = base * light * (.82 + cut * .6) + rainbow * flare * .3 * (light + .12 * share) + room(r, .04) * (.05 + glance * .6) * seen * share;
  } else if (finish > .5) {
    shade = base * (light * .3 + room(r, .13) * 1.7 * seen * share) + room(r, .08) * (.05 + glance * .5) * seen * share;
  } else if (finish > .1) {
    shade = base * light + room(r, finish < .2 ? .3 : .09) * ((finish < .2 ? .035 : .035) + glance * .4) * seen * share;
  } else {
    shade = base * light;
    shade += base * pow(1. - max(dot(n, e), 0.), 2.5) * .3 * light;
  }
  pixel = vec4(whole ? print(shade, gl_FragCoord.xy) : shade, 1.);
}`;

const TRACE_VERTEX = `#version 300 es
layout(location=0) in vec3 position;
uniform mat4 model;
uniform mat4 camera;
void main() { gl_Position = camera * model * vec4(position, 1.); }`;
const TRACE_FRAGMENT = `#version 300 es
precision highp float;
uniform float code;
out vec4 pixel;
void main() { pixel = vec4(code); }`;

const QUAD_VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;
const ADD_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
out vec4 pixel;
void main() { pixel = texelFetch(image, ivec2(gl_FragCoord.xy), 0); }`;
const DEVELOP_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform float count;
out vec4 pixel;
${TONE}
void main() {
  vec4 sum = texelFetch(image, ivec2(gl_FragCoord.xy), 0);
  float cover = min(sum.a / count, 1.);
  pixel = vec4(print(sum.rgb * float(PASSES) / count / max(cover, 1e-4), gl_FragCoord.xy) * cover, cover);
}`;

const PAGE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D image;
uniform sampler2D wall;
uniform float count;
out vec4 pixel;
void main() {
  vec2 size = vec2(textureSize(image, 0));
  vec4 ink = texelFetch(image, ivec2(gl_FragCoord.x, size.y - gl_FragCoord.y), 0);
  vec3 light = count > 0. ? texelFetch(wall, ivec2(gl_FragCoord.xy), 0).rgb / count * float(PASSES) : vec3(.27);
  pixel = vec4(ink.rgb * mix(.93, 1.08, smoothstep(.0, .5, light.r)), ink.a);
}`;

type Pass = { lamp: Vec; color: Vec; nudge: [number, number]; sunny: boolean };
function passes() {
  const halton = (i: number, base: number) => {
    let [f, r] = [1, 0];
    for (; i > 0; i = Math.floor(i / base)) r += (i % base) * (f /= base);
    return r - 0.5;
  };
  const [suns, skies] = [26, 46];
  const spread = 0.02;
  const list: Pass[] = [];
  for (let i = 0; i < suns; i++) {
    const [a, r] = [i * 2.4, Math.sqrt((i + 0.5) / suns) * spread];
    const lamp = unit([SUN[0] + Math.cos(a) * r, SUN[1] + Math.sin(a) * r * 0.7, SUN[2] + Math.sin(a) * r * 0.7]);
    const color = [2.7, 2.04, 1.38].map((c) => c / suns) as Vec;
    list.push({ lamp, color, nudge: [0, 0], sunny: true });
  }
  for (let i = 0; i < skies; i++) {
    const y = 1 - (2 * i + 1) / skies;
    const [a, r] = [i * 2.39996, Math.sqrt(1 - y * y)];
    const lamp: Vec = [Math.cos(a) * r, y, Math.sin(a) * r];
    const [side, back] = [Math.max(-lamp[0], 0) * Math.max(lamp[2] + 0.4, 0), Math.max(lamp[0] * 0.5 - lamp[2] * 0.8, 0)];
    const room = y > -0.1 ? [0.13 + side * 0.3 + back * 0.34, 0.105 + side * 0.28 + back * 0.15, 0.1 + side * 0.27 + back * 0.085] : [0.12, 0.055, 0.03];
    list.push({ lamp, color: room.map((c) => (c * 4) / skies) as Vec, nudge: [0, 0], sunny: false });
  }
  const mixed: Pass[] = [];
  const [sun, sky] = [list.slice(0, suns), list.slice(suns)];
  const order = sky.map((_, i) => sky[(i * 17) % skies]);
  while (sun.length || order.length) mixed.push(...[sun.shift(), order.shift(), ...(order.length > sun.length * 1.2 ? [order.shift()] : [])].filter((p) => !!p));
  mixed.forEach((pass, i) => (pass.nudge = [halton(i + 1, 2), halton(i + 1, 3)]));
  return mixed;
}

type Loaded = Mesh & { array: WebGLVertexArrayObject; buffer: WebGLBuffer };
type Film = { frame: WebGLFramebuffer; image: WebGLTexture; depth: WebGLRenderbuffer | null; size: string };
const SHADOW_SIZE = 2048;
const NAMES = ["lamp", "reach", "model", "camera", "nudge", "eye", "pass", "sunny", "kind", "self", "depths", "blocked", "image", "count", "wall", "spare", "dim", "soft", "glow", "lift", "code"] as const;
type Program = { program: WebGLProgram; at: Record<(typeof NAMES)[number], WebGLUniformLocation | null> };

type Layer = "back" | "front";

export class Scene {
  private gl: WebGL2RenderingContext;
  private depth: Program;
  private solid: Program;
  private add: Program;
  private develop: Program;
  private print: Program;
  private trace: Program;
  private traced: Record<string, Film> = {};
  private page: { image: WebGLTexture; size: string } | null = null;
  private meshes = new Map<string, Loaded>();
  private shadow: WebGLFramebuffer;
  private cast = "";
  private films: Record<string, Film> = {};
  private light = passes();
  private done = 0;
  private copy: WebGLFramebuffer | null = null;
  readonly canRefine: boolean;
  lift = 0;
  shade: Shade = { spare: [0, 0, 1, 1], dim: 0, soft: 0.3 };

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("This browser can't draw 3D.");
    this.gl = gl;
    this.depth = link(gl, DEPTH_VERTEX, DEPTH_FRAGMENT);
    this.solid = link(gl, VERTEX, FRAGMENT);
    this.add = link(gl, QUAD_VERTEX, ADD_FRAGMENT);
    const counted = (shader: string) => shader.replaceAll("PASSES", String(this.light.length));
    this.develop = link(gl, QUAD_VERTEX, counted(DEVELOP_FRAGMENT));
    this.print = link(gl, QUAD_VERTEX, counted(PAGE_FRAGMENT));
    this.trace = link(gl, TRACE_VERTEX, TRACE_FRAGMENT);
    for (const { program, at } of [this.solid, this.develop]) {
      gl.useProgram(program);
      gl.uniform1i(at.glow, 4);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    this.canRefine = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
    this.shadow = gl.createFramebuffer();
    const depths = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, depths);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depths, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, depths);
    for (const [slot, filter, compare] of [[1, gl.NEAREST, gl.NONE], [2, gl.LINEAR, gl.COMPARE_REF_TO_TEXTURE]]) {
      const sampler = gl.createSampler();
      gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, filter);
      gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, filter);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.samplerParameteri(sampler, gl.TEXTURE_COMPARE_MODE, compare);
      gl.bindSampler(slot, sampler);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(this.solid.program);
    gl.uniform1i(this.solid.at.depths, 1);
    gl.uniform1i(this.solid.at.blocked, 2);
    gl.enable(gl.DEPTH_TEST);
  }

  load(id: string, parts: () => Part[]): Mesh {
    return this.meshes.get(id) ?? this.keep(id, buildMesh(parts()));
  }

  private keep(id: string, mesh: Mesh) {
    const gl = this.gl;
    const loaded = { ...mesh, array: gl.createVertexArray(), buffer: gl.createBuffer() };
    gl.bindVertexArray(loaded.array);
    gl.bindBuffer(gl.ARRAY_BUFFER, loaded.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.vertexAttribPointer(1, 3, gl.BYTE, true, STRIDE, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    this.meshes.set(id, loaded);
    return loaded;
  }

  only(ids: Set<string>) {
    for (const [id, mesh] of this.meshes) {
      if (ids.has(id) || id.startsWith("plane")) continue;
      this.gl.deleteBuffer(mesh.buffer);
      this.gl.deleteVertexArray(mesh.array);
      this.meshes.delete(id);
    }
  }

  resize(width: number, height: number) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  draw(things: Thing[], camera: Camera, look: Look, layer: Layer) {
    const gl = this.gl;
    const cast = JSON.stringify([things.map(({ id, at, yaw, scale }) => [id, at, yaw, scale]), look]);
    if (cast !== this.cast) this.throwShadows(things, look, SUN);
    this.cast = cast;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (layer === "front") gl.clear(gl.DEPTH_BUFFER_BIT);
    else this.clear();
    this.fill(things, camera, look, layer, { lamp: SUN, color: [0, 0, 0], nudge: [0, 0], sunny: true }, 0);
  }

  restart() {
    this.done = 0;
  }

  refine(things: Thing[], camera: Camera, look: Look, layers: Layer[], steps: number) {
    const gl = this.gl;
    for (const pass of this.light.slice(this.done, this.done + steps)) {
      this.cast = "";
      this.throwShadows(things, look, pass.lamp);
      for (const layer of layers) {
        const one = this.film("one", true);
        const sum = this.film(layer, false);
        gl.bindFramebuffer(gl.FRAMEBUFFER, one.frame);
        this.clear();
        this.fill(things, camera, look, layer, pass, 1 / this.light.length);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sum.frame);
        if (this.done === 0) gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        this.quad(this.add, one.image);
      }
      this.done++;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.done / this.light.length;
  }

  show(layer: Layer) {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.develop.program);
    gl.uniform1f(this.develop.at.count, this.done);
    this.darken(this.develop);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.quad(this.develop, this.film(layer, false).image);
  }

  private darken({ at }: Program) {
    const [w, h] = [this.canvas.width, this.canvas.height];
    const [x, y, wide, tall] = this.shade.spare;
    this.gl.uniform4f(at.spare, x * w, (1 - y) * h, wide * w, tall * h);
    this.gl.uniform1f(at.dim, this.shade.dim);
    this.gl.uniform1f(at.soft, h * this.shade.soft);
    this.gl.uniform1f(at.lift, this.lift);
  }

  clear() {
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT | this.gl.DEPTH_BUFFER_BIT);
  }

  copyPage(element: Element) {
    const gl = this.gl;
    const [width, height] = [this.canvas.width, this.canvas.height];
    if (this.page?.size !== `${width}x${height}`) {
      if (this.page) gl.deleteTexture(this.page.image);
      this.page = { image: gl.createTexture(), size: `${width}x${height}` };
      gl.bindTexture(gl.TEXTURE_2D, this.page.image);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      this.copy ??= gl.createFramebuffer();
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.copy);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.page.image, 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, this.page.image);
    (gl as unknown as HtmlInCanvas).texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element, { width, height });
  }

  glow(things: Thing[], camera: Camera, id: string) {
    const gl = this.gl;
    const [w, h] = [Math.ceil(this.canvas.width / 2), Math.ceil(this.canvas.height / 2)];
    const film = this.outlines("glow", w, h);
    gl.viewport(0, 0, w, h);
    this.follow(things, camera, this.canvas.width / this.canvas.height, (thing) => (thing.id === id ? 1 : 0));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, film.image);
    gl.activeTexture(gl.TEXTURE0);
  }

  at(things: Thing[], camera: Camera, { x, y, width, height }: { x: number; y: number; width: number; height: number }, reach: number) {
    const gl = this.gl;
    const side = reach * 2 + 1;
    this.outlines("touch", side, side);
    gl.viewport(reach - Math.round(x), reach + 1 + Math.round(y) - height, width, height);
    this.follow(things, camera, width / height, (_, i) => (i + 1) / 255);
    const codes = new Uint8Array(side * side * 4);
    gl.readPixels(0, 0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, codes);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let best = { far: reach * reach + 1, id: null as string | null };
    for (let i = 0; i < side * side; i++) {
      const thing = things[codes[i * 4] - 1];
      const far = ((i % side) - reach) ** 2 + (Math.floor(i / side) - reach) ** 2;
      if (thing && !thing.id.startsWith("furniture") && far < best.far) best = { far, id: thing.id };
    }
    return best.id;
  }

  private follow(things: Thing[], camera: Camera, aspect: number, code: (thing: Thing, i: number) => number) {
    const gl = this.gl;
    const { program, at } = this.trace;
    const lens = project(camera, aspect);
    this.clear();
    gl.useProgram(program);
    gl.uniformMatrix4fv(at.camera, false, lens);
    things.forEach((thing, i) => {
      const mesh = this.load(thing.id, thing.parts) as Loaded;
      const model = stand(thing);
      if (hidden(mesh, model, lens)) return;
      gl.uniformMatrix4fv(at.model, false, model);
      gl.uniform1f(at.code, code(thing, i));
      gl.bindVertexArray(mesh.array);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    });
  }

  private outlines(name: string, w: number, h: number) {
    const gl = this.gl;
    const size = `${w}x${h}`;
    let film = this.traced[name];
    if (film?.size !== size) {
      if (film) {
        gl.deleteFramebuffer(film.frame);
        gl.deleteTexture(film.image);
        gl.deleteRenderbuffer(film.depth);
      }
      film = this.traced[name] = { frame: gl.createFramebuffer(), image: gl.createTexture(), depth: gl.createRenderbuffer(), size };
      gl.bindTexture(gl.TEXTURE_2D, film.image);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, film.frame);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, film.image, 0);
      gl.bindRenderbuffer(gl.RENDERBUFFER, film.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, film.depth);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, film.frame);
    return film;
  }

  showPage(lit?: Layer, part?: { left: number; top: number; width: number; height: number }, scale = 1) {
    const gl = this.gl;
    if (this.page?.size !== `${this.canvas.width}x${this.canvas.height}`) return;
    gl.useProgram(this.print.program);
    gl.uniform1i(this.print.at.wall, 3);
    gl.uniform1f(this.print.at.count, lit ? this.done : 0);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, lit ? this.film(lit, false).image : null);
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (part) {
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(part.left * scale, this.canvas.height - (part.top + part.height) * scale, part.width * scale, part.height * scale);
    }
    this.quad(this.print, this.page.image);
    gl.disable(gl.SCISSOR_TEST);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private quad({ program }: Program, image: WebGLTexture) {
    const gl = this.gl;
    gl.useProgram(program);
    gl.disable(gl.DEPTH_TEST);
    gl.bindTexture(gl.TEXTURE_2D, image);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
  }

  private film(name: string, solid: boolean) {
    const gl = this.gl;
    const [w, h] = [this.canvas.width, this.canvas.height];
    const old = this.films[name];
    if (old?.size === `${w}x${h}`) return old;
    if (old) {
      gl.deleteFramebuffer(old.frame);
      gl.deleteTexture(old.image);
      gl.deleteRenderbuffer(old.depth);
    }
    const film: Film = { frame: gl.createFramebuffer(), image: gl.createTexture(), depth: solid ? gl.createRenderbuffer() : null, size: `${w}x${h}` };
    gl.bindTexture(gl.TEXTURE_2D, film.image);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, film.frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, film.image, 0);
    if (film.depth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, film.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, film.depth);
    }
    return (this.films[name] = film);
  }

  private throwShadows(things: Thing[], look: Look, lamp: Vec) {
    const gl = this.gl;
    const { program, at } = this.depth;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadow);
    gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform3fv(at.lamp, lamp);
    gl.uniform4fv(at.reach, [...look.centre, look.radius]);
    for (const thing of things) {
      const mesh = this.load(thing.id, thing.parts) as Loaded;
      const size = extent(mesh) * (thing.scale ?? 1);
      if (Math.hypot(...thing.at.map((v, i) => v - look.centre[i])) - size > look.radius * 1.3) continue;
      gl.uniformMatrix4fv(at.model, false, stand(thing));
      gl.bindVertexArray(mesh.array);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  }

  private fill(things: Thing[], camera: Camera, look: Look, layer: Layer, pass: Pass, share: number) {
    const gl = this.gl;
    const { program, at } = this.solid;
    const [w, h] = [this.canvas.width, this.canvas.height];
    gl.viewport(0, 0, w, h);
    gl.useProgram(program);
    const lens = project(camera, w / h);
    gl.uniform3fv(at.lamp, pass.lamp);
    gl.uniform4fv(at.reach, [...look.centre, look.radius]);
    gl.uniformMatrix4fv(at.camera, false, lens);
    gl.uniform3fv(at.eye, camera.eye);
    gl.uniform4fv(at.pass, [...pass.color, share]);
    gl.uniform1i(at.sunny, pass.sunny ? 1 : 0);
    gl.uniform2f(at.nudge, (pass.nudge[0] * 2) / w, (pass.nudge[1] * 2) / h);
    gl.uniform2f(at.self, 0, 1);
    this.darken(this.solid);
    if (layer === "back") {
      for (const [id, kind, corners] of ROOM) {
        const mesh = (this.meshes.get(id) ?? this.keep(id, plane(corners))) as Loaded;
        gl.uniform1i(at.kind, kind);
        gl.uniformMatrix4fv(at.model, false, stand({ at: [0, 0, 0] }));
        gl.bindVertexArray(mesh.array);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
      }
      return;
    }
    gl.uniform1i(at.kind, 0);
    for (const thing of things) {
      const mesh = this.load(thing.id, thing.parts) as Loaded;
      const model = stand(thing);
      if (hidden(mesh, model, lens)) continue;
      gl.uniformMatrix4fv(at.model, false, model);
      gl.uniform2f(at.self, thing.seed ?? 0, mesh.max[1] - mesh.min[1]);
      gl.bindVertexArray(mesh.array);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  }
}

const ROOM: [string, number, Vec[]][] = [
  ["plane wall", 1, [[-900, 0, 0], [1100, 0, 0], [-900, 700, 0], [1100, 700, 0]]],
  ["plane floor", 2, [[-900, 0, 700], [1100, 0, 700], [-900, 0, 0], [1100, 0, 0]]],
];

function plane([a, b, c, d]: Vec[]): Mesh {
  const n = unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
  const data = new ArrayBuffer(6 * STRIDE);
  const view = new DataView(data);
  [a, b, c, c, b, d].forEach((p, i) => {
    p.forEach((v, k) => view.setFloat32(i * STRIDE + k * 4, v, true));
    n.forEach((v, k) => view.setInt8(i * STRIDE + 12 + k, Math.round(v * 127)));
  });
  return { data, count: 6, min: a, max: d };
}

const extent = (mesh: Mesh) => Math.hypot(...mesh.max.map((v, i) => Math.max(Math.abs(v), Math.abs(mesh.min[i]))));

export function stand({ at, yaw = 0, scale = 1 }: Pick<Thing, "at" | "yaw" | "scale">): Matrix {
  const [s, c] = [Math.sin(yaw) * scale, Math.cos(yaw) * scale];
  return new Float32Array([c, 0, -s, 0, 0, scale, 0, 0, s, 0, c, 0, ...at, 1]);
}

function project({ eye, look, fov, shift }: Camera, aspect: number): Matrix {
  const back = unit([eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]]);
  const side = unit(cross([0, 1, 0], back));
  const up = cross(back, side);
  const f = 1 / Math.tan(fov / 2);
  const [near, far] = [2, 2600];
  const [p, q] = [(far + near) / (near - far), (2 * far * near) / (near - far)];
  const m = new Float32Array(16);
  const rows = [side, up, back];
  const moved = rows.map((row) => -(row[0] * eye[0] + row[1] * eye[1] + row[2] * eye[2]));
  for (let i = 0; i < 4; i++) {
    const [x, y, z] = rows.map((row, k) => (i < 3 ? row[i] : moved[k]));
    m[i * 4] = (f / aspect) * x - shift[0] * z;
    m[i * 4 + 1] = f * y - shift[1] * z;
    m[i * 4 + 2] = p * z + (i === 3 ? q : 0);
    m[i * 4 + 3] = -z;
  }
  return m;
}

const times = (m: Matrix, [x, y, z]: number[]) => [0, 1, 2, 3].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i]);
const corners = ({ min, max }: Mesh) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => min.map((v, axis) => ((i >> axis) & 1 ? max[axis] : v)));

function hidden(mesh: Mesh, model: Matrix, lens: Matrix) {
  const seen = corners(mesh).map((p) => times(lens, times(model, p)));
  return [0, 1].some((axis) => seen.every((p) => p[axis] > p[3]) || seen.every((p) => p[axis] < -p[3]));
}

export function outline(points: number[][], camera: Camera, aspect: number) {
  const lens = project(camera, aspect);
  const at = points.map((p) => times(lens, p)).map(([x, y, , w]) => [(x / w + 1) / 2, (1 - y / w) / 2]);
  const [xs, ys] = [at.map((p) => p[0]), at.map((p) => p[1])];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}
export function covers({ data, count }: Mesh, thing: Pick<Thing, "at" | "yaw" | "scale">, camera: Camera, aspect: number) {
  const [lens, model, view] = [project(camera, aspect), stand(thing), new DataView(data)];
  const flat = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const [x, y, , w] = times(lens, times(model, [0, 4, 8].map((byte) => view.getFloat32(i * STRIDE + byte, true))));
    flat.set([(x / w + 1) / 2, (1 - y / w) / 2], i * 2);
  }
  return (x: number, y: number) => {
    for (let i = 0; i < flat.length; i += 6) {
      const turn = (a: number, b: number) => (flat[i + b] - flat[i + a]) * (y - flat[i + a + 1]) - (flat[i + b + 1] - flat[i + a + 1]) * (x - flat[i + a]);
      const [a, b, c] = [turn(0, 2), turn(2, 4), turn(4, 0)];
      if ((a > 0 && b > 0 && c > 0) || (a < 0 && b < 0 && c < 0)) return true;
    }
    return false;
  };
}
export const bounds = (mesh: Mesh, thing: Pick<Thing, "at" | "yaw" | "scale">) => corners(mesh).map((p) => times(stand(thing), p).slice(0, 3));

export function framed(points: number[][], box: { left: number; top: number; right: number; bottom: number }, aspect: number, { yaw, pitch, fov }: { yaw: number; pitch: number; fov: number }): Camera {
  const axis = (i: number) => points.map((p) => p[i]);
  const look = [0, 1, 2].map((i) => (Math.min(...axis(i)) + Math.max(...axis(i))) / 2) as Vec;
  const from = (far: number): Camera => ({
    eye: [look[0] + Math.sin(yaw) * Math.cos(pitch) * far, look[1] + Math.sin(pitch) * far, look[2] + Math.cos(yaw) * Math.cos(pitch) * far],
    look,
    fov,
    shift: [0, 0],
  });
  let [low, high] = [60, 2000];
  for (let i = 0; i < 24; i++) {
    const far = (low + high) / 2;
    const size = outline(points, from(far), aspect);
    const fits = size.right - size.left < box.right - box.left && size.bottom - size.top < box.bottom - box.top;
    [low, high] = fits ? [low, far] : [far, high];
  }
  const camera = from(high);
  const size = outline(points, camera, aspect);
  camera.shift = [box.left + box.right - size.left - size.right, size.top + size.bottom - box.top - box.bottom];
  return camera;
}

export function pick(things: { thing: Thing; parts: Part[] }[], { eye, look, fov, shift }: Camera, aspect: number, x: number, y: number) {
  const back = unit([eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]]);
  const side = unit(cross([0, 1, 0], back));
  const up = cross(back, side);
  const t = Math.tan(fov / 2);
  const [u, v] = [(x * 2 - 1 - shift[0]) * t * aspect, (1 - y * 2 - shift[1]) * t];
  const ray = [0, 1, 2].map((i) => side[i] * u + up[i] * v - back[i]);
  let best = Infinity;
  let found: string | null = null;
  for (const { thing, parts } of things) {
    const { at, yaw = 0, scale = 1 } = thing;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const into = ([a, b, d]: number[]) => [(c * a - s * d) / scale, b / scale, (s * a + c * d) / scale];
    const start = into(eye.map((value, i) => value - at[i]));
    const way = into(ray);
    for (const part of parts) {
      const turn = spin(part.rot);
      const inverse = (p: number[]) => [0, 1, 2].map((i) => turn[0][i] * p[0] + turn[1][i] * p[1] + turn[2][i] * p[2]);
      const [o, d] = [inverse(start.map((value, i) => value - part.at[i])), inverse(way)];
      let [enter, leave] = [0, Infinity];
      for (let i = 0; i < 3; i++) {
        const [a, b] = [(-part.size[i] / 2 - o[i]) / d[i], (part.size[i] / 2 - o[i]) / d[i]];
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
      }
      if (enter < leave && enter < best) [best, found] = [enter, thing.id];
    }
  }
  return found;
}

function spin([rx, ry, rz]: number[] = [0, 0, 0]) {
  const [a, b, c] = [rx, ry, rz].map((v) => (v * Math.PI) / 180);
  const [sx, cx, sy, cy, sz, cz] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  return [
    [cz * cy, cz * sy * sx - sz * cx, cz * sy * cx + sz * sx],
    [sz * cy, sz * sy * sx + cz * cx, sz * sy * cx - cz * sx],
    [-sy, cy * sx, cy * cx],
  ];
}

function unit(v: number[]): Vec {
  const length = Math.hypot(...v);
  return v.map((x) => x / length) as Vec;
}
function cross([a, b, c]: number[], [x, y, z]: number[]): Vec {
  return [b * z - c * y, c * x - a * z, a * y - b * x];
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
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
