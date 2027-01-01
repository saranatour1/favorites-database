<script lang="ts">
  import { untrack, type Snippet } from "svelte";
  import { furniture } from "./lib/furniture";
  import { CLOSET, DESK, drawn, type Spot } from "./lib/layout";
  import { mix } from "./lib/motion";
  import { bounds, canDrawHtml, framed, outline, pick, Scene, type Camera, type DrawableCanvas, type Look, type Vec } from "./lib/scene";

  export type View = "desk" | "closet";
  export type Box = { left: number; top: number; right: number; bottom: number };
  let {
    desk,
    closet,
    view,
    near,
    onpick,
    children,
  }: {
    desk: Spot[];
    closet: Spot[];
    view: View;
    /** The item the camera has gone to, while its card is open. */
    near: string | null;
    onpick: (id: string) => void;
    children: Snippet;
  } = $props();

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const spots = $derived([...desk, ...closet]);
  let [width, height] = $state([innerWidth, innerHeight]);
  let scene = $state.raw<Scene>();
  let hovered = $state<string | null>(null);
  let failed = $state(false);
  let back = $state<HTMLCanvasElement>();
  let page = $state<HTMLElement>();

  const corners = (at: Vec, [w, h, d]: number[], low = 0) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [at[0] + (i & 1 ? w : 0), at[1] + (i & 2 ? h : low), at[2] + (i & 4 ? d : 0)]);

  /** Where the camera stands for each view. The type keeps the top left to itself. */
  const views = $derived.by((): Record<View, Camera> => {
    const aspect = width / height;
    const tall = aspect < 1;
    const top = [...corners(DESK.at, [DESK.width, DESK.height, DESK.depth], DESK.height - 3), [DESK.at[0] + 130, DESK.height, 110]];
    const all = [...top, ...desk.flatMap(({ thing }) => bounds(scene!.load(thing.id, thing.parts), thing))];
    return {
      desk: framed(
        all,
        tall ? { left: 0.03, right: 1.04, top: 0.44, bottom: 0.97 } : { left: Math.min(0.29, 400 / width), right: 1.01, top: 0.1, bottom: 0.965 },
        aspect,
        { yaw: -0.16, pitch: 0.3, fov: 0.42 },
      ),
      closet: framed(
        corners(CLOSET.at, [CLOSET.width, CLOSET.height, CLOSET.depth]),
        tall ? { left: 0.06, right: 0.94, top: 0.42, bottom: 0.97 } : { left: 0.44, right: 0.9, top: 0.05, bottom: 0.96 },
        aspect,
        { yaw: -0.2, pitch: 0.06, fov: 0.42 },
      ),
    };
  });
  const LOOKS: Record<View, Look> = {
    desk: { studio: false, centre: [-77, 84, 44], radius: 118 },
    closet: { studio: false, centre: [262, 100, 50], radius: 150 },
  };
  const BOTH: Look = { studio: false, centre: [90, 90, 44], radius: 300 };

  /** The camera right up to an item, for when its card opens. */
  function upTo(id: string, from: Camera): Camera {
    const spot = spots.find(({ item }) => item._id === id);
    if (!spot) return from;
    const points = bounds(scene!.load(spot.thing.id, spot.thing.parts), spot.thing);
    const look = [0, 1, 2].map((i) => (Math.min(...points.map((p) => p[i])) + Math.max(...points.map((p) => p[i]))) / 2) as Vec;
    const size = Math.max(14, ...points.map((p) => Math.hypot(...p.map((v, i) => v - look[i]))));
    const way = from.eye.map((v, i) => v - from.look[i]);
    const far = Math.hypot(...way);
    return { look, eye: look.map((v, i) => v + (way[i] / far) * size * 7) as Vec, fov: from.fov, shift: [0, 0] };
  }

  const between = (a: Camera, b: Camera, t: number): Camera => ({
    eye: a.eye.map((v, i) => mix(v, b.eye[i], t)) as Vec,
    look: a.look.map((v, i) => mix(v, b.look[i], t)) as Vec,
    fov: mix(a.fov, b.fov, t),
    shift: [mix(a.shift[0], b.shift[0], t), mix(a.shift[1], b.shift[1], t)],
  });
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

  // The one loop behind it all. It stops as soon as the picture is done.
  let frame = 0;
  let trip: { from: Camera; to: Camera; open: [number, number]; began: number; ms: number } | null = null;
  let camera: Camera | null = null;
  let open = 0;
  let shown = false; // whether the worked-out light is on screen
  const wake = () => (frame ||= requestAnimationFrame(paint));

  function paint(now: number) {
    frame = 0;
    if (!scene || !camera) return;
    if (trip) {
      const t = Math.min((now - trip.began) / trip.ms, 1);
      camera = between(trip.from, trip.to, smooth(t));
      open = mix(trip.open[0], trip.open[1], smooth(Math.min(Math.max(t * 1.5 - 0.5, 0), 1)));
      if (t === 1) trip = null;
      scene.restart();
      shown = false;
      compose();
      return void wake();
    }
    if (near || !scene.canRefine) return; // The card has the graphics card to itself.
    const done = scene.refine(stuff(), camera, LOOKS[view], ["back", "front"], 3);
    // Sooner than that, the first few directions of light would show.
    if (done === 1 || (done > 0.4 && Math.round(done * 72) % 9 < 3)) {
      shown = true;
      compose();
    }
    if (done < 1) wake();
  }

  /** What there is to draw. Nothing behind shut doors. */
  function stuff() {
    const room = furniture(open);
    const inside = trip || open > 0 ? closet : [];
    return [...room, ...[...desk, ...inside].map(({ thing }) => thing)];
  }

  /** The wall, then the page's type, then the furniture in front of it. */
  function compose() {
    if (!scene || !camera) return;
    const things = stuff();
    const look = trip ? BOTH : LOOKS[view];
    const layer = (name: "back" | "front") => (shown ? scene!.show(name) : scene!.draw(things, camera!, look, name));
    scene.clear();
    layer("back");
    if (canDrawHtml) scene.showPage(shown ? "back" : undefined);
    else if (back) {
      back.getContext("2d", { alpha: false })!.drawImage(scene.canvas, 0, 0);
      scene.clear();
    }
    layer("front");
  }

  const density = () => Math.min(devicePixelRatio, 2, 2600 / width);

  function start(canvas: HTMLCanvasElement) {
    try {
      scene = new Scene(canvas);
    } catch {
      failed = true;
      return;
    }
    const copy = () => {
      try {
        scene!.copyPage(page!);
      } catch {
        return (canvas as DrawableCanvas).requestPaint(); // Not laid out yet.
      }
      const scale = density();
      (canvas as DrawableCanvas).updateElementGeometry?.(page!, { canvasTransform: new DOMMatrix([scale, 0, 0, scale, 0, 0]) });
      compose();
    };
    if (canDrawHtml) canvas.addEventListener("paint", copy);
    return () => {
      cancelAnimationFrame(frame);
      scene?.dispose();
      scene = undefined;
    };
  }

  // A new size, or new things.
  $effect(() => {
    if (!scene || !spots.length) return;
    const scale = density();
    scene.resize(Math.round(width * scale), Math.round(height * scale));
    if (back) [back.width, back.height] = [scene.canvas.width, scene.canvas.height];
    scene.only(new Set([...spots.map(({ thing }) => thing.id), ...furniture(0).map(({ id }) => id)]));
    const at = views;
    untrack(() => {
      trip = null;
      camera = near ? upTo(near, at[view]) : at[view];
      open = view === "closet" ? 1 : 0;
      shown = false;
      scene!.restart();
      if (canDrawHtml) (scene!.canvas as DrawableCanvas).requestPaint();
      compose();
      wake();
    });
  });

  // One move of the camera, to the other side of the room or up to an item and back.
  $effect(() => {
    const [side, id] = [view, near];
    untrack(() => {
      if (!scene || !camera) return;
      const to = id ? upTo(id, views[side]) : views[side];
      if (JSON.stringify(to) === JSON.stringify(camera)) return;
      hovered = null;
      const doors = side === "closet" ? 1 : 0;
      trip = { from: camera, to, open: [open, doors], began: performance.now(), ms: calm ? 1 : doors === open ? 850 : 1700 };
      wake();
    });
  });

  const here = $derived(view === "desk" ? desk : closet);
  /** Where each thing is on screen, in parts of the whole. */
  const boxes = $derived(
    scene ? here.map(({ item, thing }) => ({ item, box: outline(bounds(scene!.load(thing.id, thing.parts), thing), views[view], width / height) })) : [],
  );
  const label = $derived(boxes.find(({ item }) => item._id === hovered));

  /** The thing under the pointer, or a small one right beside it. */
  function under(event: PointerEvent | MouseEvent) {
    if (trip || near || (event.target as Element).closest("button, a")) return null;
    const [x, y] = [event.clientX / width, event.clientY / height];
    const solid = [
      ...here.map(({ thing, item }) => ({ thing, parts: drawn(item) })),
      ...furniture(open).map((thing) => ({ thing, parts: thing.parts() })),
    ];
    for (const [dx, dy] of [[0, 0], [12, 0], [-12, 0], [0, 12], [0, -12], [9, 9], [-9, 9], [9, -9], [-9, -9]]) {
      const hit = pick(solid, views[view], width / height, x + dx / width, y + dy / height);
      const found = here.find(({ thing }) => thing.id === hit);
      if (found) return found.item._id;
    }
    return null;
  }
  function choose(event: MouseEvent) {
    const id = under(event);
    if (id) onpick(id);
  }
</script>

{#snippet overlay()}
  {@render children()}
  <div class="places" inert={!!near}>
    {#each boxes as { item, box } (item._id)}
      <button
        aria-label={item.name}
        data-item={item._id}
        style="left:{box.left * 100}%;top:{box.top * 100}%;width:{(box.right - box.left) * 100}%;height:{(box.bottom - box.top) * 100}%"
        onclick={() => onpick(item._id)}
        onfocus={(event) => event.currentTarget.matches(":focus-visible") && (hovered = item._id)}
        onblur={() => (hovered = null)}
      ></button>
    {/each}
    {#if label && !near}
      <span class="label" style="left:{((label.box.left + label.box.right) / 2) * 100}%;top:{label.box.top * 100}%" aria-hidden="true">{label.item.name}</span>
    {/if}
  </div>
{/snippet}

<!-- The pointer finds the things themselves. The keyboard and screen readers have a button for each. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  class={["stage", { over: hovered }]}
  bind:clientWidth={width}
  bind:clientHeight={height}
  onclick={choose}
  onpointermove={(event) => event.pointerType === "mouse" && (hovered = under(event))}
  onpointerleave={() => (hovered = null)}
>
  {#if failed}
    <div class="page">{@render overlay()}</div>
  {:else if canDrawHtml}
    <!-- HTML-in-Canvas: the type is real HTML, printed on the wall behind the furniture. -->
    <canvas {@attach start} {...{ content: "drawable" }}>
      <div class="page" bind:this={page} {...{ drawable: "" }}>{@render overlay()}</div>
    </canvas>
  {:else}
    <canvas bind:this={back}></canvas>
    <div class="page">{@render overlay()}</div>
    <canvas {@attach start} class="front"></canvas>
  {/if}
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: #2a0f08;
    touch-action: manipulation;
  }
  .over {
    cursor: pointer;
  }
  canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
  }
  .front {
    pointer-events: none;
  }
  .page {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
  }
  .places,
  .places button {
    position: absolute;
    pointer-events: none;
  }
  .places {
    inset: 0;
  }
  .places button:focus-visible {
    border-radius: 6px;
  }
  .label {
    position: absolute;
    translate: -50% calc(-100% - 8px);
    color: var(--color-amber);
    font-size: 19px;
    font-style: italic;
    font-weight: 500;
    white-space: nowrap;
  }
</style>
