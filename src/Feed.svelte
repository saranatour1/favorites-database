<script lang="ts">
  import Accordion from "./Accordion.svelte";
  import { pickFields } from "./lib/fields";
  import { drawn, hangs, type Item } from "./lib/layout";
  import { clamp, ease, mix } from "./lib/motion";
  import { rest } from "./lib/pictures";
  import { canDrawHtml, Renderer, type Placement } from "./lib/render";

  let {
    items,
    start,
    place,
    locate,
    follow,
    onclose,
    ondone,
  }: {
    items: Item[];
    start: number;
    place: "desk" | "closet";
    locate: (id: string) => Promise<Placement | null>;
    follow: (from: Placement, now: Placement) => void;
    onclose: () => void;
    ondone: () => void;
  } = $props();

  // A feed shows one list for its whole life, so its first values are the ones to keep.
  // svelte-ignore state_referenced_locally
  const [list, begun] = [items, start];
  // The list repeats, and opens in the middle, so it goes on both ways.
  const count = list.length > 1 ? list.length * Math.ceil(600 / list.length) : 1;
  const first = list.length > 1 ? Math.floor(count / list.length / 2) * list.length + begun : 0;
  const itemAt = (index: number) => list[index % list.length];
  const fields = pickFields(list);
  const fieldAt = (index: number) => fields[clamp(index, 0, count - 1) % list.length];

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ZOOM_MS = calm ? 1 : 900;
  const KINDS: Record<Item["category"], string> = {
    tech: "Technology",
    clothes: "Clothes",
    shoes: "Shoes",
    bag: "Bag",
    book: "Book",
    home: "For the home",
    other: "Something else",
  };
  const ROWS = [
    { value: "notes", label: "Notes" },
    { value: "kind", label: "Kind" },
    { value: "place", label: "Place" },
  ];

  let current = $state(first);
  const near = $derived([current - 1, current, current + 1].filter((i) => i >= 0 && i < count));
  let opened = $state<string | null>("notes");
  let arrived = $state(false);
  let failed = $state(false);

  let scroller: HTMLElement;
  let field: HTMLElement;
  let canvas: HTMLCanvasElement;
  const panels = new Map<number, HTMLElement>();
  let renderer: Renderer | null = null;

  let from: Placement | null = null;
  let travel = 0; // 0 in the room, 1 close up
  let heading = 1;
  const turn = { yaw: 0, pitch: 0 };
  const spin = { yaw: 0, pitch: 0 };
  let held = false;
  let frame = 0;
  let last = 0;
  // Once nothing moves, the item's real light is worked out and faded in.
  let still = "";
  let glow = 0;

  const notes = (item: Item) => item.summary.split(/(?<=[.!?])\s+/).filter(Boolean);

  function wake() {
    frame ||= requestAnimationFrame(draw);
  }

  /** Where an item rests, `off` screens away from the middle of the scroll. */
  function restAt(item: Item, off: number, w: number, h: number): Placement {
    const mesh = renderer!.load(item._id, () => drawn(item));
    const [wide, tall, deep] = mesh.max.map((v, i) => v - mesh.min[i]);
    const phone = w < h * 1.05;
    const box = phone ? { x: 0.53, y: 0.73, w: 0.84, h: 0.46 } : { x: 0.665, y: 0.53, w: 0.56, h: 0.86 };
    // Low things are seen from higher up, so there's more of them to see.
    const lie = mix(0.62, 0.2, clamp(tall / Math.max(wide, deep) / 0.6, 0, 1));
    const across = Math.hypot(wide, deep) * 0.94;
    const perCm = Math.min((box.w * w) / across, (box.h * h) / (tall + across * 0.24));
    return {
      x: box.x * w,
      y: (box.y + off * 1.12) * h,
      perCm: perCm * (1 - Math.min(Math.abs(off), 1) * 0.18),
      yaw: 0.45 + turn.yaw + (calm ? 0 : off * 1.5),
      pitch: clamp(lie + turn.pitch, -0.6, 1.3),
      depth: 1,
    };
  }

  /** A panel's place on screen. It leans away as it scrolls off. */
  function lean(off: number, w: number, h: number) {
    const matrix = new DOMMatrix();
    const angle = calm ? 0 : clamp(off, -1, 1) * 26;
    if (Math.abs(off) < 0.0005) return matrix;
    matrix.translateSelf(w / 2, h / 2 + off * h);
    const view = new DOMMatrix();
    view.m34 = -1 / (h * 1.6);
    return matrix.multiplySelf(view).rotateAxisAngleSelf(1, 0, 0, -angle).translateSelf(-w / 2, -h / 2);
  }

  /** The one loop behind the zoom, the scroll and the turning. It stops when they do. */
  function draw(now: number) {
    frame = 0;
    if (!renderer) return;
    const seconds = Math.min((now - last) / 1000, 0.05);
    last = now;
    travel = clamp(travel + (heading * seconds * 1000) / ZOOM_MS, 0, 1);
    if (!held) {
      turn.yaw += spin.yaw * seconds;
      turn.pitch += spin.pitch * seconds;
      spin.yaw *= Math.exp(-2.4 * seconds);
      spin.pitch *= Math.exp(-5 * seconds);
    }

    const [w, h] = [scroller.clientWidth, scroller.clientHeight];
    const at = scroller.scrollTop / h;
    const middle = clamp(Math.round(at), 0, count - 1);
    if (middle !== current) {
      current = middle;
      turn.yaw = turn.pitch = spin.yaw = spin.pitch = 0;
    }
    const e = ease(travel);
    const shown = clamp((e - 0.35) / 0.55, 0, 1);
    field.style.opacity = String(shown);
    const low = Math.floor(at);
    field.style.backgroundColor = `color-mix(in oklab, ${fieldAt(low)}, ${fieldAt(low + 1)} ${((at - low) * 100).toFixed(1)}%)`;

    renderer.begin(w, h, density(w));
    const typed = clamp((e - 0.62) / 0.36, 0, 1);
    for (const [index, panel] of panels) {
      const off = index - at;
      const matrix = lean(off, w, h);
      const alpha = Math.abs(off) >= 1 ? 0 : typed * (1 - Math.abs(off) * 0.7);
      if (canDrawHtml) {
        if (alpha > 0) renderer.panel(index, panel, matrix, alpha);
        place3d(panel, matrix, density(w));
      } else {
        panel.style.transform = matrix.toString();
        panel.style.opacity = String(alpha);
      }
    }
    let settled: [string, Placement, number] | null = null;
    for (const index of near) {
      const off = index - at;
      if (Math.abs(off) >= 1) continue;
      const item = itemAt(index);
      let spot = restAt(item, off, w, h);
      if (from && e < 1) {
        if (index !== current) continue;
        const a = from;
        const keys = Object.keys(spot) as (keyof Placement)[];
        spot = Object.fromEntries(keys.map((key) => [key, mix(a[key], spot[key], e)])) as Placement;
        follow(a, spot);
      }
      const shadow = hangs(item) ? 0 : 0.8;
      renderer.thing(item._id, spot, shadow);
      if (off === 0) settled = [item._id, spot, shadow];
    }

    if (travel === 1 && !arrived) arrived = true;
    if (travel === 0 && heading < 0) return ondone();
    const moving = Math.abs(spin.yaw) + Math.abs(spin.pitch) > 0.02;
    if (travel !== (heading > 0 ? 1 : 0) || (moving && !held)) {
      still = "";
      return wake();
    }
    if (!settled || held) return void (still = "");
    const pose = JSON.stringify([settled, w, h]);
    const again = pose !== still;
    still = pose;
    if (again) glow = 0;
    const ready = glow > 0 || renderer.refine(...settled, again);
    if (ready) renderer.show((glow = Math.min(glow + seconds / 0.35, 1)));
    if (glow < 1 && renderer.canRefine) wake();
  }

  const density = (w: number) => Math.min(devicePixelRatio, 2, 2800 / w);

  type HtmlCanvas = {
    requestPaint(): void;
    updateElementGeometry?(element: Element, options: { canvasTransform: DOMMatrix }): void;
  };
  /** Tells the browser where a drawn panel is, so clicks and readers find it. */
  function place3d(panel: HTMLElement, matrix: DOMMatrix, scale: number) {
    (canvas as unknown as HtmlCanvas).updateElementGeometry?.(panel, {
      canvasTransform: new DOMMatrix().scaleSelf(scale, scale).multiplySelf(matrix),
    });
  }

  function paint(event: Event) {
    const changed = (event as Event & { changedElements?: Element[] }).changedElements ?? [];
    const all = changed.length === 0;
    for (const [index, panel] of panels) {
      if (!all && !changed.includes(panel)) continue;
      try {
        renderer?.copyPanel(index, panel, density(scroller.clientWidth));
      } catch {
        (canvas as unknown as HtmlCanvas).requestPaint(); // Not laid out yet.
      }
    }
    wake();
  }

  const panelAt = (index: number) => (element: HTMLElement) => {
    panels.set(index, element);
    wake();
    return () => {
      panels.delete(index);
      renderer?.forgetPanel(index);
    };
  };

  function begin(element: HTMLCanvasElement) {
    // This runs before the elements around the canvas are bound.
    canvas = element;
    scroller = element.closest<HTMLElement>(".scroller")!;
    field = scroller.previousElementSibling as HTMLElement;
    show(element.closest("dialog")!); // Nothing has a size, or can scroll, until it's open.
    try {
      renderer = new Renderer(element);
    } catch {
      failed = true;
      travel = 1;
      field.style.opacity = "1";
      field.style.backgroundColor = fieldAt(first);
      return;
    }
    rest(true);
    if (canDrawHtml) element.addEventListener("paint", paint);
    let height = scroller.clientHeight;
    scroller.scrollTop = first * height;
    const watch = new ResizeObserver(() => {
      if (scroller.clientHeight !== height) {
        height = scroller.clientHeight;
        scroller.scrollTop = current * height;
      }
      if (canDrawHtml) (element as unknown as HtmlCanvas).requestPaint();
      wake();
    });
    watch.observe(element);
    locate(itemAt(first)._id).then((spot) => {
      from = spot;
      last = performance.now();
      wake();
    });
    return () => {
      rest(false);
      watch.disconnect();
      cancelAnimationFrame(frame);
      renderer?.dispose();
      renderer = null;
    };
  }

  // Neighbours are ready before they scroll into view.
  $effect(() => {
    if (arrived) for (const index of near) renderer?.load(itemAt(index)._id, () => drawn(itemAt(index)));
  });

  /** Flies the item that's on screen back to its place. */
  export async function leave() {
    if (heading < 0) return;
    if (failed) return ondone();
    from = (await locate(itemAt(current)._id)) ?? from;
    heading = -1;
    last = performance.now();
    wake();
  }

  // Sideways turns the item. Up and down stays with the browser's own scrolling.
  let grip: { id: number; x: number; y: number; time: number } | null = null;
  let flick = { yaw: 0, pitch: 0 };
  function down(event: PointerEvent) {
    if (!event.isPrimary || (event.target as Element).closest("button")) return;
    grip = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
    flick = { yaw: 0, pitch: 0 };
  }
  function move(event: PointerEvent) {
    if (grip?.id !== event.pointerId) return;
    const [dx, dy] = [event.clientX - grip.x, event.clientY - grip.y];
    if (!held) {
      if (Math.hypot(dx, dy) < 5) return;
      held = true;
      scroller.setPointerCapture(event.pointerId);
    }
    const seconds = Math.max((event.timeStamp - grip.time) / 1000, 0.004);
    const tip = event.pointerType === "mouse" ? dy * 0.008 : 0;
    turn.yaw += dx * 0.01;
    turn.pitch = clamp(turn.pitch + tip, -0.8, 1.1);
    flick = { yaw: (dx * 0.01) / seconds, pitch: tip / seconds };
    grip = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
    wake();
  }
  function up(event: PointerEvent) {
    if (held && grip && !calm && event.timeStamp - grip.time < 60) {
      spin.yaw = clamp(flick.yaw, -9, 9);
      spin.pitch = clamp(flick.pitch, -3, 3);
    }
    grip = null;
    held = false;
    last = performance.now();
    wake();
  }

  function key(event: KeyboardEvent) {
    const side = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const step = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }[event.key];
    if (side) {
      turn.yaw += side * 0.25;
      wake();
    } else if (step) {
      const target = clamp(current + step, 0, count - 1);
      scroller.scrollTo({ top: target * scroller.clientHeight, behavior: calm ? "auto" : "smooth" });
    } else return;
    event.preventDefault();
  }

  function show(dialog: HTMLDialogElement) {
    if (dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>(".scroller")!.focus({ preventScroll: true });
  }
</script>

{#snippet panel(index: number)}
  {const item = $derived(itemAt(index))}
  <article
    {@attach panelAt(index)}
    {...canDrawHtml ? { drawable: "" } : {}}
    class={{ arrived }}
    inert={index !== current}
    aria-hidden={index !== current}
  >
    <h2 class={{ long: item.name.length > 14 }}>{item.name}</h2>
    <Accordion rows={ROWS} open={arrived ? opened : null} ontoggle={(value) => (opened = opened === value ? null : value)}>
      {#snippet panel(row)}
        <ul>
          {#each row.value === "notes" ? notes(item) : [row.value === "kind" ? KINDS[item.category] : place === "desk" ? "On the desk" : "In the closet"] as line, i (i)}
            <li class="line" style:--i={i}>{line}</li>
          {/each}
        </ul>
      {/snippet}
    </Accordion>
  </article>
{/snippet}

<dialog
  {@attach show}
  aria-label="Things {place === 'desk' ? 'on the desk' : 'in the closet'}"
  oncancel={(event) => {
    event.preventDefault();
    onclose();
  }}
>
  <div class="field" bind:this={field}></div>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="scroller"
    bind:this={scroller}
    role="region"
    aria-label="Scroll for the next thing. The left and right arrow keys turn it."
    tabindex="0"
    onscroll={wake}
    onpointerdown={down}
    onpointermove={move}
    onpointerup={up}
    onpointercancel={up}
    onkeydown={key}
  >
    <div class="track" style:height="{count * 100}%">
      <div class="pin" style:height="{100 / count}%">
        {#if failed}
          {@render panel(current)}
        {:else if canDrawHtml}
          <!-- HTML-in-Canvas: the panels are real HTML, drawn behind the 3D item. -->
          <canvas {@attach begin} {...{ content: "drawable" }}>
            {#each near as index (index)}{@render panel(index)}{/each}
          </canvas>
        {:else}
          {#each near as index (index)}{@render panel(index)}{/each}
          <canvas {@attach begin} class="over" aria-hidden="true"></canvas>
        {/if}
      </div>
      {#each [current - 2, ...near, current + 2].filter((i) => i >= 0 && i < count) as index (index)}
        <div class="stop" style:height="{100 / count}%" style:top="{(index * 100) / count}%"></div>
      {/each}
    </div>
  </div>
  <button class="close" onclick={onclose} aria-label="Back to the {place}"><span></span></button>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    border: 0;
    padding: 0;
    overflow: hidden;
    color: var(--color-paper);
    background: none;
    user-select: none;
  }
  dialog::backdrop {
    background: none;
  }
  .field {
    position: absolute;
    inset: 0;
    opacity: 0;
    background: #3a170d;
  }
  /* One lamp, where the item stands. */
  .field::after {
    content: "";
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 46% 62% at 62% 46%, rgb(255 190 120 / 0.34), transparent),
      linear-gradient(transparent 55%, rgb(0 0 0 / 0.35));
  }
  .scroller {
    position: absolute;
    inset: 0;
    overflow: hidden scroll;
    overscroll-behavior: contain;
    scroll-snap-type: y mandatory;
    scrollbar-width: none;
    touch-action: pan-y;
    cursor: grab;
  }
  .scroller:active {
    cursor: grabbing;
  }
  .scroller:focus-visible {
    outline-offset: -6px;
  }
  .track {
    position: relative;
  }
  .pin {
    position: sticky;
    top: 0;
    overflow: hidden;
  }
  .stop {
    position: absolute;
    width: 100%;
    pointer-events: none;
    scroll-snap-align: start;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  .over {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  article {
    --size: clamp(50px, 7.2vw, 82px);
    --gutter: max(28px, env(safe-area-inset-left));
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
    padding-top: max(26px, env(safe-area-inset-top));
    transform-origin: 0 0;
  }
  h2 {
    max-width: 11.5em;
    padding: 0 84px 0.24em var(--gutter);
    font-size: clamp(54px, 8.6vw, 112px);
    font-weight: 500;
    line-height: 0.95;
    letter-spacing: -0.03em;
    text-wrap: balance;
  }
  .long {
    font-size: clamp(46px, 7.4vw, 96px);
  }
  ul {
    max-width: min(46vw, 620px);
    padding: 0 0 18px calc(var(--gutter) + 2px);
    color: var(--color-amber);
    font-style: italic;
    font-size: clamp(25px, 2.9vw, 40px);
    font-weight: 500;
    line-height: 1.1;
    letter-spacing: -0.01em;
  }
  @media (max-aspect-ratio: 105/100) {
    ul {
      max-width: none;
      padding-right: 28px;
    }
    .field::after {
      background:
        radial-gradient(ellipse 80% 40% at 60% 74%, rgb(255 190 120 / 0.34), transparent),
        linear-gradient(transparent 70%, rgb(0 0 0 / 0.3));
    }
  }

  .close {
    position: absolute;
    right: max(20px, env(safe-area-inset-right));
    top: max(26px, env(safe-area-inset-top));
    width: 48px;
    height: 48px;
    transition: rotate var(--open) var(--ease);
  }
  .close span::before,
  .close span::after {
    content: "";
    position: absolute;
    left: 8px;
    top: 23px;
    width: 32px;
    height: 2px;
    background: currentColor;
    rotate: 45deg;
  }
  .close span::after {
    rotate: -45deg;
  }
  @media (hover: hover) {
    .close:hover {
      rotate: 90deg;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .close {
      transition: none;
    }
  }
</style>
