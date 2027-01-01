<script lang="ts">
  import { tick, untrack } from "svelte";
  import { furniture } from "./lib/furniture";
  import { face, label, touches, type Box } from "./lib/label";
  import { CLOSET, DESK, drawn, type Spot } from "./lib/layout";
  import { clamp, mix } from "./lib/motion";
  import { bounds, canDrawHtml, covers, framed, outline, pick, Scene, type Camera, type DrawableCanvas, type Look, type Shade, type Vec } from "./lib/scene";

  let { desk, racks }: { desk: Spot[]; racks: Spot[][] } = $props();

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let near = $state<string | null>(null);
  let page = $state(0);
  const closet = $derived(racks[page % racks.length]);
  const order = $derived([...desk.toSorted((a, b) => a.thing.at[0] - b.thing.at[0]), ...racks.flat()].map(({ item }) => item._id));
  const rackOf = (id: string) => racks.findIndex((rack) => rack.some(({ item }) => item._id === id));
  const spots = $derived([...desk, ...closet]);
  const spot = $derived(spots.find(({ item }) => item._id === near));
  let [width, height] = $state([innerWidth, innerHeight]);
  let scene = $state.raw<Scene>();
  let hovered = $state<string | null>(null);
  let arrived = $state(true);
  let failed = $state(false);
  let back = $state<HTMLCanvasElement>();
  let sheet = $state<HTMLElement>();
  let stage: HTMLElement;

  const corners = (at: Vec, [w, h, d]: number[], low = 0) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [at[0] + (i & 1 ? w : 0), at[1] + (i & 2 ? h : low), at[2] + (i & 4 ? d : 0)]);

  const whole = $derived.by(() => {
    const aspect = width / height;
    const top = [...corners(DESK.at, [DESK.width, DESK.height, DESK.depth], DESK.height - 3), [DESK.at[0] + 130, DESK.height, 110]];
    const all = [...top, ...desk.flatMap(({ thing }) => bounds(scene!.load(thing.id, thing.parts), thing))];
    const box = aspect < 1 ? { left: -0.02, right: 1.02, top: 0.36, bottom: 0.9 } : { left: 0.04, right: 0.96, top: 0.2, bottom: 0.96 };
    return framed(all, box, aspect, { yaw: -0.16, pitch: 0.3, fov: 0.42 });
  });
  const LOOKS: Record<"desk" | "closet" | "both", Look> = {
    desk: { centre: [-77, 84, 44], radius: 118 },
    closet: { centre: [262, 100, 50], radius: 150 },
    both: { centre: [90, 90, 44], radius: 300 },
  };

  function closeUp({ thing }: Spot): Camera {
    const points = bounds(scene!.load(thing.id, thing.parts), thing);
    const axes = [0, 1, 2].map((i) => points.map((p) => p[i]));
    const [wide, tall, deep] = axes.map((axis) => Math.max(...axis) - Math.min(...axis));
    const room = axes.map((axis) => {
      const [low, high] = [Math.min(...axis), Math.max(...axis)];
      const more = Math.max(0, 9 - (high - low)) / 2;
      return [low - more, high + more];
    });
    const pitch = mix(0.68, 0.14, clamp(tall / Math.max(wide, deep) / 0.7, 0, 1));
    const aspect = width / height;
    const box = aspect < 1 ? { left: 0.12, right: 0.88, top: 0.3, bottom: 0.76 } : { left: 0.24, right: 0.76, top: 0.24, bottom: 0.84 };
    const around = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => room.map((ends, axis) => ends[(i >> axis) & 1]));
    return framed(around, box, aspect, { yaw: -0.16, pitch, fov: 0.42 });
  }
  const goal = $derived(scene && desk.length ? (spot ? closeUp(spot) : whole) : null);

  const flat = ({ eye, look, fov, shift }: Camera) => [...eye, ...look, fov, ...shift];
  const aimed = ([ex, ey, ez, lx, ly, lz, fov, sx, sy]: number[]): Camera => ({ eye: [ex, ey, ez], look: [lx, ly, lz], fov, shift: [sx, sy] });

  function along({ from, to, speed, rise, ms }: Trip, t: number) {
    const carry = t - t ** 3 * (6 - t * (8 - t * 3));
    const at = from.map((v, i) => mix(v, to[i], smooth(t)) + speed[i] * ms * carry);
    const up = Math.sin(Math.PI * smooth(t));
    return at.map((v, i) => v + (rise[i] ?? 0) * up);
  }

  function clearance(from: Vec, to: Vec) {
    const solid = [...desk, ...closet].map(({ thing }) => {
      const points = bounds(scene!.load(thing.id, thing.parts), thing);
      return [0, 1, 2].map((i) => [Math.min(...points.map((p) => p[i])) - 7, Math.max(...points.map((p) => p[i])) + 7]);
    });
    const bumps = (up: number) =>
      [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85].filter((s) => {
        const at = from.map((v, i) => mix(v, to[i], s) + [0, 1, 0.3][i] * up * Math.sin(Math.PI * s));
        return solid.some((box) => box.every(([low, high], i) => at[i] > low && at[i] < high));
      }).length;
    const heights = [0, 5, 10, 15, 20, 30, 40, 50];
    return heights.reduce((best, up) => (bumps(up) < bumps(best) ? up : best));
  }
  const shadeFor = (camera: Camera, one: Spot | undefined, dim: number): Shade => {
    if (!one || (near && unsaid(one))) return { spare: [0.5, 0.5, 1, 1], dim: 0, soft: 0.3 };
    const { left, right, top, bottom } = outline(bounds(scene!.load(one.thing.id, one.thing.parts), one.thing), camera, width / height);
    const [wide, tall] = [(right - left) / 2, (bottom - top) / 2];
    return { spare: [(left + right) / 2, (top + bottom) / 2, wide, tall], dim, soft: near ? 0.3 : 0.13 };
  };
  const unsaid = ({ item }: Spot) => item.category === "clothes";
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

  let frame = 0;
  type Trip = { from: number[]; to: number[]; speed: number[]; rise: number[]; look: Look; open: [number, number]; shade: [Shade, Shade]; began: number; ms: number };
  let trip: Trip | null = null;
  let pace = { at: 0, speed: Array<number>(9).fill(0) };
  let beam: { from: number; to: number; began: number } | null = null;
  let glance: { shade: [Shade, Shade]; began: number } | null = null;
  let camera: Camera | null = null;
  let open = 0;
  let shown = false;
  const wake = () => (frame ||= requestAnimationFrame(paint));

  function paint(now: number) {
    frame = 0;
    if (!scene || !camera) return;
    if (trip) {
      const t = Math.min((now - trip.began) / trip.ms, 1);
      const next = along(trip, t);
      const last = flat(camera);
      if (now > pace.at) pace = { at: now, speed: next.map((v, i) => (v - last[i]) / (now - pace.at)) };
      camera = aimed(next);
      open = mix(trip.open[0], trip.open[1], smooth(clamp(trip.open[1] ? t * 1.6 : t * 1.6 - 0.6, 0, 1)));
      scene.shade = blend(trip.shade, smooth(t));
      if (t === 1) arrive();
      scene.restart();
      shown = false;
      compose();
      return void wake();
    }
    if (glance) {
      const t = Math.min((now - glance.began) / 260, 1);
      scene.shade = blend(glance.shade, smooth(t));
      if (t === 1) glance = null;
      compose();
      wake();
    }
    if (beam) {
      const t = Math.min((now - beam.began) / 160, 1);
      scene.lift = mix(beam.from, beam.to, t);
      if (t === 1) beam = null;
      compose();
      wake();
    }
    if (!scene.canRefine) return;
    const done = scene.refine(stuff(), camera, resting(), ["back", "front"], 3);
    if (done === 1 || (done > 0.4 && Math.round(done * 72) % 9 < 3)) {
      shown = true;
      compose();
    }
    if (done < 1) wake();
  }

  const blend = ([from, to]: [Shade, Shade], t: number): Shade => ({ spare: from.spare.map((v, i) => mix(v, to.spare[i], t)), dim: mix(from.dim, to.dim, t), soft: mix(from.soft, to.soft, t) });
  const fading = (to: Shade): [Shade, Shade] => {
    const from = scene!.shade;
    return [from.dim ? from : { ...to, dim: 0 }, to.dim ? to : { ...from, dim: 0 }];
  };

  const resting = () => LOOKS[open ? "closet" : "desk"];

  function arrive() {
    trip = null;
    arrived = true;
    leaving.clear();
    pace.speed.fill(0);
    if (near && follow) tick().then(() => stage.querySelector<HTMLElement>("a.marker")?.focus({ preventScroll: true }));
  }

  function stuff() {
    const room = furniture(open);
    const inside = trip || open > 0 ? closet : [];
    return [...room, ...[...desk, ...inside].map(({ thing }) => thing)];
  }

  function compose() {
    if (!scene || !camera) return;
    const things = stuff();
    const look = trip?.look ?? resting();
    const layer = (name: "back" | "front") => (shown ? scene!.show(name) : scene!.draw(things, camera!, look, name));
    scene.clear();
    layer("back");
    if (canDrawHtml && !(marked && near)) scene.showPage(shown ? "back" : undefined);
    else if (back) {
      back.getContext("2d", { alpha: false })!.drawImage(scene.canvas, 0, 0);
      scene.clear();
    }
    layer("front");
    if (canDrawHtml) for (const tag of [marked?.whole, ...leaving]) if (tag) scene.showPage(undefined, tag, scene.canvas.width / width);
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
        scene!.copyPage(sheet!);
      } catch {
        return (canvas as DrawableCanvas).requestPaint();
      }
      (canvas as DrawableCanvas).updateElementGeometry?.(sheet!, { canvasTransform: new DOMMatrix() });
      compose();
    };
    if (canDrawHtml) canvas.addEventListener("paint", copy);
    return () => {
      cancelAnimationFrame(frame);
      scene?.dispose();
      scene = undefined;
    };
  }

  $effect(() => {
    if (!scene || !spots.length) return;
    const scale = density();
    scene.resize(Math.round(width * scale), Math.round(height * scale));
    if (back) [back.width, back.height] = [scene.canvas.width, scene.canvas.height];
    scene.only(new Set([...spots.map(({ thing }) => thing.id), ...furniture(0).map(({ id }) => id)]));
    const to = goal;
    untrack(() => {
      if (!to) return;
      const doors = near && rackOf(near) >= 0 ? 1 : 0;
      const size = `${width} ${height} ${spots.map(({ thing }) => thing.id)}`;
      const moved = camera && size === latest;
      latest = size;
      hovered = null;
      glance = beam = null;
      scene!.lift = 0;
      shown = false;
      scene!.restart();
      const shade = shadeFor(to, spot, 0.78);
      if (moved && !calm) {
        const far = Math.hypot(...to.look.map((v, i) => v - camera!.look[i]));
        const crossing = doors !== open;
        const began = trip ? pace.at : performance.now();
        const rise = crossing ? [0, 0.45, 0.9].map((v) => v * clamp(far * 0.35, 0, 70)) : [0, 1, 0.3].map((v) => v * (near ? clearance(camera!.eye, to.eye) : 0));
        if (!trip) pace = { at: began, speed: pace.speed.map(() => 0) };
        trip = {
          from: flat(camera!),
          to: flat(to),
          speed: [...pace.speed],
          rise,
          look: crossing ? LOOKS.both : LOOKS[doors ? "closet" : "desk"],
          open: [open, doors],
          shade: fading(shade),
          began,
          ms: crossing ? 1700 : clamp(700 + far * 5, 800, 1200),
        };
        arrived = false;
      } else {
        [camera, open] = [to, doors];
        scene!.shade = shade;
        arrive();
      }
      if (canDrawHtml) (scene!.canvas as DrawableCanvas).requestPaint();
      compose();
      wake();
    });
  });
  $effect(() => {
    const one = spots.find(({ item }) => item._id === hovered);
    untrack(() => {
      if (!scene || !goal || near || trip) return;
      const shade = shadeFor(goal, one, 0.66);
      if (!shade.dim && !scene.shade.dim) return;
      glance = { shade: fading(shade), began: performance.now() - (calm ? 1000 : 0) };
      wake();
    });
  });
  $effect(() => {
    const one = arrived && near && hovered !== near && spots.find(({ item }) => item._id === hovered);
    untrack(() => {
      if (!scene || !camera || trip || (!one && !scene.lift)) return;
      if (one) scene.glow(stuff(), camera, one.thing.id);
      beam = { from: one ? 0 : scene.lift, to: one ? 1 : 0, began: performance.now() - (calm ? 1000 : 0) };
      wake();
    });
  });

  const leaving = new Set<Record<"left" | "top" | "width" | "height", number>>();
  function leave(node: HTMLElement) {
    if (calm) return { duration: 0 };
    const [left, top, width, height] = [node.style.left, node.style.top, node.style.width, node.style.height].map(parseFloat);
    const box = { left, top, width, height };
    leaving.add(box);
    return { duration: 200, css: (t: number) => `opacity:${t}`, tick: (t: number) => void (t === 0 && leaving.delete(box)) };
  }
  let latest = "";
  let follow = false;

  function go(id: string | null, byButton = false) {
    const from = near;
    if (id === near) return;
    if (id && rackOf(id) >= 0) page = rackOf(id);
    near = id;
    follow = byButton;
    if (!id) tick().then(() => stage.querySelector<HTMLElement>(`[data-item="${CSS.escape(from!)}"]:not(.sr-only)`)?.focus({ preventScroll: true }));
  }
  function step(by: number) {
    const stops = [null, ...order];
    go(stops[(stops.indexOf(near) + by + stops.length) % stops.length]);
  }

  function key(event: KeyboardEvent) {
    const by = { ArrowDown: 1, ArrowRight: 1, j: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, k: -1, PageUp: -1 }[event.key];
    if (event.metaKey || event.ctrlKey || event.altKey || (!by && event.key !== "Escape")) return;
    event.preventDefault();
    if (by) step(by);
    else go(null);
  }

  let push = { at: 0, size: 0, next: 0 };
  function wheel(event: WheelEvent) {
    if (event.ctrlKey) return;
    event.preventDefault();
    const [now, size] = [performance.now(), Math.abs(event.deltaY)];
    const fresh = now - push.at > 90 || size > push.size * 1.4 || (size >= 100 && size === push.size);
    const ready = size > 3 && fresh && now > push.next;
    push = { at: now, size, next: ready ? now + 650 : push.next };
    if (ready) step(Math.sign(event.deltaY));
  }

  let touch: { x: number; y: number } | null = null;
  function lift(event: PointerEvent) {
    if (!touch) return;
    const [dx, dy] = [event.clientX - touch.x, event.clientY - touch.y];
    touch = null;
    if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx)) step(-Math.sign(dy));
  }

  const boxes = $derived(
    scene && goal ? desk.map(({ item, thing }) => ({ item, box: outline(bounds(scene!.load(thing.id, thing.parts), thing), whole, width / height) })) : [],
  );
  let lettered = $state(false);
  document.fonts.load(face(30)).finally(() => (lettered = true));
  const seen = ({ thing }: Spot): Box => {
    const { left, right, top, bottom } = outline(bounds(scene!.load(thing.id, thing.parts), thing), goal!, width / height);
    return { left: left * width, right: right * width, top: top * height, bottom: bottom * height };
  };
  const marked = $derived.by(() => {
    if (!scene || !arrived || !goal || !lettered) return;
    const one = spot ?? spots.find(({ item }) => item._id === hovered);
    if (!one || (near && unsaid(one))) return;
    const box = seen(one);
    const others = spots.filter((other) => other !== one).map(seen);
    if (!near) others.push({ left: 0, right: width, top: 0, bottom: height * 0.2 });
    const { item } = one;
    const fixed = solids().slice(spots.length);
    const pale = (x: number, y: number) => pick(fixed, goal, width / height, x / width, y / height) === "furniture desk";
    const { lines, size, side, text, end } = label(item.name, !!near && !!item.link, box, others, width, height, !near, pale);
    const solid = covers(scene.load(one.thing.id, one.thing.parts), one.thing, goal, width / height);
    const dot = touches(end, box, (x, y) => solid(x / width, y / height) && pick(solids(), goal, width / height, x / width, y / height) === one.thing.id);
    const room = Math.ceil(size * 2.8);
    const [left, top] = [Math.min(text.left, dot.x) - room, Math.min(text.top, dot.y) - room];
    return {
      item,
      lines,
      size,
      side,
      whole: { left, top, width: Math.max(text.right, dot.x) + room - left, height: Math.max(text.bottom, dot.y) + room - top },
      text: { left: text.left - left, top: text.top - top, width: text.right - text.left },
      line: { x: dot.x - left, y: dot.y - top, long: Math.hypot(end.x - dot.x, end.y - dot.y), turn: Math.atan2(end.y - dot.y, end.x - dot.x) },
    };
  });
  const px = (box: Record<string, number>) => Object.entries(box).map(([side, size]) => `${side}:${size}px`).join(";");

  const solids = () => [
    ...spots.map(({ thing, item }) => ({ thing, parts: drawn(item) })),
    ...furniture(near && rackOf(near) >= 0 ? 1 : 0).map((thing) => ({ thing, parts: thing.parts() })),
  ];

  function under({ clientX: x, clientY: y, target }: MouseEvent, reach: number) {
    if (!scene || !camera || (target as Element).closest("button, a")) return null;
    const hit = scene.at(stuff(), camera, { x, y, width, height }, reach);
    return spots.find(({ thing }) => thing.id === hit)?.item._id ?? null;
  }
  let looking = 0;
  function look(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    cancelAnimationFrame(looking);
    looking = requestAnimationFrame(() => (hovered = under(event, 8)));
  }
  function choose(event: MouseEvent) {
    if (event.detail > 1 || (event.target as Element).closest("button, a")) return;
    go(under(event, (event as PointerEvent).pointerType === "mouse" ? 10 : 22));
  }
</script>

{#snippet marker()}
  {#if marked}
    {#key `${marked.item._id} ${!!near}`}
      <div class={["label", marked.side, { glance: !near }]} style={px(marked.whole)} out:leave>
        <i class="line" style="left:{marked.line.x}px;top:{marked.line.y}px;width:{marked.line.long}px;rotate:{marked.line.turn}rad"></i>
        <i class="dot" style="left:{marked.line.x}px;top:{marked.line.y}px"></i>
        <svelte:element
          this={near && marked.item.link ? "a" : "span"}
          class="marker"
          style="{px(marked.text)};font-size:{marked.size}px"
          {...near && marked.item.link ? { href: marked.item.link, target: "_blank", rel: "noopener noreferrer" } : {}}
          >{marked.lines.join("\n")}{#if near && marked.item.link}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 10 10 2M3.5 2H10v6.5" /></svg>{/if}</svelte:element
        >
      </div>
    {/key}
  {/if}
{/snippet}

{#snippet words()}
  <h1 class={{ away: near }}>This is how I work</h1>
  <div class="places" inert={!!near}>
    {#each boxes as { item, box } (item._id)}
      <button
        aria-label={item.name}
        data-item={item._id}
        style="left:{box.left * 100}%;top:{box.top * 100}%;width:{(box.right - box.left) * 100}%;height:{(box.bottom - box.top) * 100}%"
        onclick={() => go(item._id, true)}
        onfocus={(event) => event.currentTarget.matches(":focus-visible") && (hovered = item._id)}
        onblur={() => (hovered = null)}
      ></button>
    {/each}
    {#each racks.flat() as { item } (item._id)}
      <button
        class="sr-only"
        data-item={item._id}
        onclick={() => go(item._id, true)}
        onfocus={(event) => event.currentTarget.matches(":focus-visible") && (hovered = item._id)}
        onblur={() => (hovered = null)}>{item.name}</button
      >
    {/each}
  </div>
{/snippet}

<svelte:window onkeydown={key} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div
  bind:this={stage}
  class={["stage", { over: hovered && hovered !== near }]}
  bind:clientWidth={width}
  bind:clientHeight={height}
  onclick={choose}
  onwheel={wheel}
  onpointerdown={(event) => (touch = event.pointerType === "mouse" || !event.isPrimary ? null : { x: event.clientX, y: event.clientY })}
  onpointerup={lift}
  onpointercancel={() => (touch = null)}
  onpointermove={look}
  onpointerleave={() => {
    cancelAnimationFrame(looking);
    hovered = null;
  }}
>
  {#if failed}
    <div class="page">{@render words()}</div>
  {:else if canDrawHtml}
    <canvas {@attach start} {...{ content: "drawable" }}>
      <div class="page" bind:this={sheet} {...{ drawable: "" }}>{@render words()}{@render marker()}</div>
    </canvas>
  {:else}
    <canvas bind:this={back}></canvas>
    <div class="page">{@render words()}</div>
    <canvas {@attach start} class="front"></canvas>
    {@render marker()}
  {/if}
  <p class="sr-only" aria-live="polite">{arrived ? spot?.item.name : ""}</p>
  {#if near}<button class="sr-only" onclick={() => go(null)}>Back to the desk</button>{/if}
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: #2a0f08;
    touch-action: none;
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
  h1 {
    position: absolute;
    left: 0;
    right: 0;
    top: 2.4vh;
    font-size: min(8.4vw, 17vh);
    font-weight: 500;
    line-height: 1;
    letter-spacing: -0.02em;
    text-align: center;
    text-transform: uppercase;
    white-space: nowrap;
    transition: opacity 400ms linear 500ms;
  }
  @media (max-aspect-ratio: 1/1) {
    h1 {
      top: 9vh;
      font-size: 17vw;
      line-height: 0.98;
      white-space: normal;
    }
  }
  h1.away {
    opacity: 0;
    transition: opacity 200ms linear;
  }
  .label {
    position: absolute;
    pointer-events: none;
    --wait: 320ms;
    --draw: 560ms;
  }
  .glance {
    --wait: 90ms;
    --draw: 220ms;
  }
  .line,
  .dot,
  .marker {
    position: absolute;
  }
  .line {
    height: 1px;
    background: var(--color-paper);
    transform-origin: 0 50%;
    animation: reach var(--draw) var(--ease) backwards;
  }
  .dot {
    width: 7px;
    height: 7px;
    margin: -3px;
    border-radius: 50%;
    background: var(--color-paper);
    animation: rise 160ms linear backwards;
  }
  .marker {
    color: var(--color-amber);
    font-style: italic;
    font-weight: 500;
    line-height: 1.12;
    white-space: pre;
    text-shadow: 0 0 4px rgb(24 8 4 / 0.6);
    isolation: isolate;
    animation: rise var(--draw) var(--ease) var(--wait) backwards;
  }
  .marker::after {
    content: "";
    position: absolute;
    inset: -1.7em -2.7em;
    z-index: -1;
    background: radial-gradient(closest-side, rgb(24 8 4 / 0.74), rgb(24 8 4 / 0.62) 35%, rgb(24 8 4 / 0.3) 65%, rgb(24 8 4 / 0.08) 86%, transparent);
  }
  .glance .marker::after {
    opacity: 0.6;
  }
  .left .marker {
    text-align: right;
  }
  .above .marker,
  .below .marker {
    text-align: center;
  }
  a.marker {
    pointer-events: auto;
    text-decoration: underline 1px transparent;
    text-underline-offset: 0.18em;
  }
  a.marker::before {
    content: "";
    position: absolute;
    inset: -10px -14px;
  }
  a.marker:hover,
  a.marker:focus-visible {
    text-decoration-color: currentColor;
  }
  a.marker:focus-visible {
    outline-offset: 10px;
    border-radius: 2px;
  }
  svg {
    display: inline-block;
    width: 0.44em;
    height: 0.44em;
    margin-left: 0.32em;
    vertical-align: 0.06em;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
  }
  @keyframes reach {
    from {
      scale: 0 1;
    }
  }
  @keyframes rise {
    from {
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .line,
    .dot,
    .marker {
      animation: none;
    }
  }
</style>
