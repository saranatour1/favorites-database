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
out vec4 pixel;
const vec3 KEY = normalize(vec3(-.55, .75, .6));
const vec3 RIM = normalize(vec3(.8, .35, -.25));
void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 base = pow(vColor.rgb, vec3(2.2));
  float key = max((dot(n, KEY) + .25) / 1.25, 0.);
  float rim = max(dot(n, RIM), 0.);
  vec3 sky = mix(vec3(.30, .22, .20), vec3(.50, .52, .58), n.y * .5 + .5);
  vec3 light = sky + vec3(1.02, .93, .80) * key + vec3(.16, .20, .26) * rim;
  // Darker where it meets whatever it stands on.
  light *= mix(.72, 1., smoothstep(0., 2.5, vPlace.y));
  vec3 shade = base * light;
  vec3 toEye = vec3(0., 0., 1.);
  float shine = max(dot(n, normalize(KEY + toEye)), 0.);
  float edge = pow(1. - max(dot(n, toEye), 0.), 3.);
  if (vColor.a > .9) {
    shade = base * 1.5 + .03 + pow(shine, 60.) * .2;
  } else if (vColor.a > .5) {
    vec3 mirror = reflect(-toEye, n);
    float band = smoothstep(-.25, .35, mirror.y) * .75 + smoothstep(.55, .9, mirror.y) * .6;
    shade = base * (light * .55 + band * .8) + pow(shine, 48.) * .45 + edge * .12;
  } else if (vColor.a > .2) {
    shade += pow(shine, 32.) * .22 + edge * .08;
  } else {
    shade += base * edge * .25;
  }
  shade = shade / (1. + max(max(shade.r, shade.g), shade.b) * .18) * 1.06;
  pixel = vec4(pow(clamp(shade, 0., 1.), vec3(1. / 2.2)), 1.);
}`;

const QUAD_VERTEX = `#version 300 es
uniform mat4 view;
uniform vec4 lens;
uniform vec3 corners[4];
out vec2 uv;
void main() {
  uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec3 p = (view * vec4(corners[gl_VertexID], 1.)).xyz;
  float w = 1. - p.z * lens.z;
  gl_Position = vec4(p.xy * lens.xy, -p.z / lens.w * w, w);
}`;

const QUAD_FRAGMENT = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D image;
uniform bool isShadow;
out vec4 pixel;
void main() {
  if (isShadow) {
    float d = length(uv - .5) * 2.;
    pixel = vec4(0., 0., 0., 1.) * pow(max(1. - d, 0.), 1.6) * .5;
  } else {
    pixel = texture(image, vec2(uv.x, 1. - uv.y));
  }
}`;

export type Pose = { yaw: number; pitch: number; zoom: number };
export type Tag = { element: HTMLElement; width: number; height: number };

/** Draws one item at a time. Nothing runs between calls to draw. */
export class ItemRenderer {
  private gl: WebGL2RenderingContext;
  private item: WebGLProgram;
  private quad: WebGLProgram;
  private itemArray: WebGLVertexArrayObject;
  private quadArray: WebGLVertexArrayObject;
  private buffer: WebGLBuffer;
  private tagTexture: WebGLTexture;
  private tagSize = "";
  private mesh: Mesh | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
    if (!gl) throw new Error("This browser can't draw 3D.");
    this.gl = gl;
    this.item = link(gl, ITEM_VERTEX, ITEM_FRAGMENT);
    this.quad = link(gl, QUAD_VERTEX, QUAD_FRAGMENT);
    this.itemArray = gl.createVertexArray();
    this.quadArray = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    this.tagTexture = gl.createTexture();
    gl.bindVertexArray(this.itemArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, STRIDE, 0);
    gl.vertexAttribPointer(1, 3, gl.BYTE, true, STRIDE, 12);
    gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, STRIDE, 16);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  load(parts: Part[]) {
    this.mesh = buildMesh(parts);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, this.mesh.data, this.gl.STATIC_DRAW);
  }

  /**
   * A flat picture of an item for its place in the room. Returns its size in
   * centimetres, so the room can show it to scale.
   */
  picture(parts: Part[], pose: Pose, pixelsPerCm: number, target: HTMLCanvasElement) {
    this.load(parts);
    const view = this.view(pose, [0, 0, 0]);
    const box = this.project(view);
    const width = box.right - box.left + 0.6;
    const height = box.top - box.bottom + 0.6;
    const scale = Math.min(pixelsPerCm, 640 / Math.max(width, height));
    this.resize(Math.ceil(width * scale), Math.ceil(height * scale));
    view[12] -= (box.left + box.right) / 2;
    view[13] -= (box.top + box.bottom) / 2;
    this.clear();
    this.drawItem(view, [2 / width, 2 / height, 0, 600]);
    target.width = this.canvas.width;
    target.height = this.canvas.height;
    target.getContext("2d")!.drawImage(this.canvas, 0, 0);
    return { width, height };
  }

  /** The close-up view, with the item in `frame`, in fractions of the canvas. */
  closeUp(pose: Pose, frame: { x: number; y: number; w: number; h: number }, tag: (Tag & { x: number; y: number; w: number; swing: number }) | null) {
    const mesh = this.mesh;
    if (!mesh) return;
    const { width, height } = this.canvas;
    const centre = mesh.min.map((v, i) => (v + mesh.max[i]) / 2) as [number, number, number];
    const radius = Math.hypot(...mesh.max.map((v, i) => v - centre[i]));
    // Flat things leave a sphere mostly empty, so fit what the eye sees.
    const wide = Math.hypot(mesh.max[0] - centre[0], mesh.max[2] - centre[2]);
    const tall = mesh.max[1] - centre[1] + wide * 0.35;
    const perCm = Math.min((frame.w * width) / (2.1 * wide), (frame.h * height) / (2.1 * tall)) * pose.zoom;
    const lens = [(2 * perCm) / width, (2 * perCm) / height, 1 / (radius * 5), radius * 8];
    const view = this.view(pose, centre);
    const shift = (v: Float32Array, x: number, y: number) => {
      v[12] += ((x - 0.5) * width) / perCm;
      v[13] += ((0.5 - y) * height) / perCm;
      return v;
    };
    shift(view, frame.x + frame.w / 2, frame.y + frame.h / 2);
    this.clear();

    const gl = this.gl;
    const r = wide * 1.5;
    const floor = mesh.min[1] - 0.05;
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    this.drawQuad(view, lens, [
      [centre[0] - r, floor, centre[2] + r],
      [centre[0] + r, floor, centre[2] + r],
      [centre[0] - r, floor, centre[2] - r],
      [centre[0] + r, floor, centre[2] - r],
    ], true);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    this.drawItem(view, lens);

    if (tag) {
      const w = (tag.w * width) / perCm;
      const h = (w * tag.height) / tag.width;
      const hang = shift(this.view({ yaw: tag.swing, pitch: 0, zoom: 1 }, [0, 0, 0]), tag.x, tag.y);
      gl.enable(gl.BLEND);
      this.drawQuad(hang, lens, [
        [-w / 2, -h, 0],
        [w / 2, -h, 0],
        [-w / 2, 0, 0],
        [w / 2, 0, 0],
      ], false);
      gl.disable(gl.BLEND);
    }
  }

  /** Copies live HTML into the scene. Call it from the canvas's paint event. */
  copyTag({ element, width, height }: Tag, density: number) {
    const gl = this.gl;
    const [w, h] = [Math.ceil(width * density), Math.ceil(height * density)];
    gl.bindTexture(gl.TEXTURE_2D, this.tagTexture);
    if (this.tagSize !== `${w}x${h}`) {
      this.tagSize = `${w}x${h}`;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    (gl as unknown as HtmlInCanvas).texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element, { width: w, height: h });
  }

  resize(width: number, height: number) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  private clear() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  private drawItem(view: Float32Array, lens: number[]) {
    const gl = this.gl;
    gl.useProgram(this.item);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.item, "view"), false, view);
    gl.uniform4fv(gl.getUniformLocation(this.item, "lens"), lens);
    gl.bindVertexArray(this.itemArray);
    gl.drawArrays(gl.TRIANGLES, 0, this.mesh!.count);
  }

  private drawQuad(view: Float32Array, lens: number[], corners: number[][], isShadow: boolean) {
    const gl = this.gl;
    gl.useProgram(this.quad);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.quad, "view"), false, view);
    gl.uniform4fv(gl.getUniformLocation(this.quad, "lens"), lens);
    gl.uniform3fv(gl.getUniformLocation(this.quad, "corners"), corners.flat());
    gl.uniform1i(gl.getUniformLocation(this.quad, "isShadow"), isShadow ? 1 : 0);
    gl.bindVertexArray(this.quadArray);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Turns by yaw, then tips by pitch, around `centre`. Column-major. */
  private view({ yaw, pitch }: Pose, [x, y, z]: number[]) {
    const [s, c, t, k] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
    const m = new Float32Array([c, t * s, -k * s, 0, 0, k, t, 0, s, -t * c, k * c, 0, 0, 0, 0, 1]);
    for (let i = 0; i < 3; i++) m[12 + i] = -(m[i] * x + m[4 + i] * y + m[8 + i] * z);
    return m;
  }

  private project(m: Float32Array) {
    const { data, count } = this.mesh!;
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
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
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
  return program;
}
