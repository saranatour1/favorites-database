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
const vec3 KEY = vec3(${KEY.join()});
const vec3 ACROSS = normalize(cross(vec3(0., 1., 0.), KEY));
const vec3 ALONG = cross(KEY, ACROSS);
uniform vec4 reach; // middle of the item, and the radius the light covers
vec3 toLight(vec3 p) {
  p = (p - reach.xyz) / reach.w;
  return vec3(dot(p, ACROSS), dot(p, ALONG), -dot(p, KEY)) * .5 + .5;
}`;

/** Soft shadows: sharp where things touch, wider further away. */
const SHADOW = `
uniform sampler2D depths;
uniform mediump sampler2DShadow blocked;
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
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 color;
uniform mat4 view;
uniform vec4 lens; // x scale, y scale, 1 / camera distance, depth range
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
  gl_Position = vec4(p.xy * lens.xy, -p.z / lens.w * w, w);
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
const vec3 RIM = normalize(vec3(.85, .3, -.42));
/** What a shiny thing sees: a warm dark room, a tall window, a strip of lamp light. */
vec3 room(vec3 r, float blur) {
  vec3 c = mix(vec3(.13, .055, .035), vec3(.26, .17, .14), r.y * .5 + .5);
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
  float facing = dot(n, KEY);
  float open = facing > -.1 ? lit(toLight(vEye + n * reach.w * .012), noise(gl_FragCoord.xy) * 6.28) : 1.;
  float key = smoothstep(-.12, 1., facing) * open;
  float rim = pow(max(dot(n, RIM), 0.), 1.5);
  vec3 sky = mix(vec3(.24, .115, .075), vec3(.30, .29, .32), n.y * .5 + .5);
  sky *= mix(.5, 1., smoothstep(0., reach.w * .22, vPlace.y)); // Less reaches the foot of it.
  vec3 light = sky + vec3(1.95, 1.72, 1.42) * key + vec3(.62, .34, .2) * rim * rimLight * .5;

  vec3 eye = normalize(vec3(0., 0., reach.w * 5.) - vEye + reach.xyz * vec3(1., 1., 0.));
  vec3 r = reflect(-eye, n);
  float glance = pow(1. - max(dot(n, eye), 0.), 5.);
  float seen = mix(.35, 1., open);
  vec3 shade;
  if (finish > .9) {
    shade = base * 1.15 + room(r, .03) * (.02 + glance * .4);
  } else if (finish > .5) {
    shade = base * (light * .4 + room(r, .22) * .95 * seen) + room(r, .08) * (.06 + glance * .5) * seen;
  } else if (finish > .2) {
    shade = base * light + room(r, .05) * (.05 + glance * .55) * seen;
  } else {
    float grain = noise(vPlace.xy * 61. + vPlace.z * 37.) - .5;
    shade = base * light * (1. + grain * .07);
    shade += base * pow(1. - max(dot(n, eye), 0.), 2.5) * .3 * light; // Cloth catches light at its edge.
    shade += room(r, .5) * .012;
  }
  shade *= .8;
  shade = shade * (2.51 * shade + .03) / (shade * (2.43 * shade + .59) + .14);
  pixel = vec4(pow(clamp(shade, 0., 1.), vec3(1. / 2.2)), 1.);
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
  float dark = 1. - lit(toLight(vAt), noise(gl_FragCoord.xy) * 6.28);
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

export type Pose = { yaw: number; pitch: number };
/** Where an item is on screen: its middle, in CSS pixels, and its scale. */
export type Placement = Pose & { x: number; y: number; perCm: number; depth: number };

type Loaded = Mesh & { array: WebGLVertexArrayObject; buffer: WebGLBuffer };
const NAMES = ["view", "lens", "rimLight", "corners", "spots", "alpha", "reach", "depths", "blocked"] as const;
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
  picture(parts: Part[], pose: Pose, pixelsPerCm: number, target: HTMLCanvasElement, stands = true) {
    const mesh = this.load("picture", () => parts) as Loaded;
    const view = turned(pose, [0, 0, 0]);
    const box = project(mesh, view);
    const size = { width: box.right - box.left, height: box.top - box.bottom };
    const fall = stands ? size.height : 0;
    const margin = { left: 0.5 + fall * 0.12, right: 0.5 + fall * 0.8, top: 0.5, bottom: 0.5 + fall * 0.16 };
    const width = size.width + margin.left + margin.right;
    const height = size.height + margin.top + margin.bottom;
    // Drawn at twice the size and scaled down, for clean edges.
    const scale = Math.min(pixelsPerCm, 1600 / Math.max(width, height));
    this.begin(Math.ceil(width * scale) * 2, Math.ceil(height * scale) * 2, 1);
    view[12] -= (box.left - margin.left + box.right + margin.right) / 2;
    view[13] -= (box.top + margin.top + box.bottom - margin.bottom) / 2;
    this.drawItem(mesh, view, [2 / width, 2 / height, 0, 600], 1, stands ? 0.8 : 0);
    target.width = this.canvas.width / 2;
    target.height = this.canvas.height / 2;
    const flat = target.getContext("2d")!;
    flat.imageSmoothingQuality = "high";
    flat.drawImage(this.canvas, 0, 0, target.width, target.height);
    this.forget("picture");
    return { ...size, margin };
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
  thing(id: string, { x, y, perCm, yaw, pitch, depth }: Placement, shadow: number) {
    const mesh = this.meshes.get(id);
    if (!mesh) return;
    const gl = this.gl;
    const [w, h] = [this.canvas.width / this.density, this.canvas.height / this.density];
    const centre = mesh.min.map((v, i) => (v + mesh.max[i]) / 2);
    const radius = Math.hypot(...mesh.max.map((v, i) => v - centre[i]));
    const view = turned({ yaw, pitch }, centre);
    view[12] += (x - w / 2) / perCm;
    view[13] += (h / 2 - y) / perCm;
    // depth 0 is flat, like the pictures in the room. depth 1 is close up.
    const lens = [(2 * perCm) / w, (2 * perCm) / h, depth / (radius * 5), radius * 8];
    this.drawItem(mesh, view, lens, 2.2, shadow);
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

  private drawItem(mesh: Loaded, view: Float32Array, lens: number[], rim: number, shadow: number) {
    const gl = this.gl;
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
    gl.bindVertexArray(mesh.array);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    if (shadow > 0) {
      const r = radius * 2.6;
      const spots = [[-r, r], [r, r], [-r, -r], [r, -r]].map(([x, z]) => place(view, [centre[0] + x, mesh.min[1], centre[2] + z]));
      gl.useProgram(this.ground.program);
      gl.uniform4fv(this.ground.at.corners, spots.flatMap(([x, y, z]) => [x * lens[0], y * lens[1], 0, 1 - z * lens[2]]));
      gl.uniform3fv(this.ground.at.spots, spots.flat());
      gl.uniform4fv(this.ground.at.reach, reach);
      gl.uniform1f(this.ground.at.alpha, shadow);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.bindVertexArray(this.noArray);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    gl.useProgram(this.item.program);
    gl.uniformMatrix4fv(this.item.at.view, false, view);
    gl.uniform4fv(this.item.at.lens, lens);
    gl.uniform4fv(this.item.at.reach, reach);
    gl.uniform1f(this.item.at.rimLight, rim);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindVertexArray(mesh.array);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  private drawQuad(corners: number[], alpha: number, texture: WebGLTexture) {
    const gl = this.gl;
    gl.useProgram(this.quad.program);
    gl.uniform4fv(this.quad.at.corners, corners);
    gl.uniform1f(this.quad.at.alpha, alpha);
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
