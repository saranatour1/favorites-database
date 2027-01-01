<script lang="ts">
  import { tick, untrack } from "svelte";
  import { fade, scale } from "svelte/transition";
  import type { Item } from "./lib/layout";
  import { clamp, mix } from "./lib/motion";
  import { canDrawHtml, framed, Scene, type DrawableCanvas, type Look, type Thing } from "./lib/scene";

  let { items, start, onmove, onclose, ondone }: { items: Item[]; start: string; onmove: (id: string) => void; onclose: () => void; ondone: () => void } = $props();

  const LOOPS = 40;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const list = untrack(() => items);
  const count = list.length;
  const at = (index: number) => list[index % count];
  const first = (count > 1 ? Math.floor(LOOPS / 2) * count : 0) + Math.max(list.findIndex(({ _id }) => _id === untrack(() => start)), 0);
  const screens = count > 1 ? LOOPS * count : 1;

  let current = $state(first);
  const near = $derived([current - 1, current, current + 1].filter((index) => index >= 0 && index < screens));
  let scroller: HTMLElement;
  let side = $state(0);

  type Card = { canvas: HTMLCanvasElement; still: HTMLCanvasElement; yaw: number };
  const cards = new Map<number, Card>();
  let scene: Scene | null = null;
  let frame = 0;
  let fresh = true;
  let spin = 0;
  let last = 0;

  function set(item: Item, yaw: number) {
    const { min, max } = scene!.load(item._id, () => item.parts);
    const [wide, tall, deep] = max.map((v, i) => v - min[i]);
    const round = Math.hypot(wide, deep) / 2;
    const middle = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2];
    const thing: Thing = {
      id: item._id,
      parts: () => item.parts,
      yaw,
      seed: item.name.length,
      at: [-middle[0] * Math.cos(yaw) - middle[1] * Math.sin(yaw), -min[1], middle[0] * Math.sin(yaw) - middle[1] * Math.cos(yaw)],
    };
    const ring = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [0, tall].map((y) => [Math.cos(i * 0.785) * round * 0.92, y, Math.sin(i * 0.785) * round * 0.92]));
    const pitch = mix(0.72, 0.2, clamp(tall / Math.max(wide, deep) / 0.6, 0, 1));
    const look: Look = { studio: true, centre: [0, tall / 2, 0], radius: Math.hypot(round, tall / 2) * 1.05 };
    return { thing, look, camera: framed(ring, { left: 0.13, right: 0.87, top: 0.1, bottom: 0.75 }, 1, { yaw: 0, pitch, fov: 0.36 }) };
  }

  function keep({ canvas, still }: Card) {
    const flat = still.getContext("2d")!;
    flat.clearRect(0, 0, still.width, still.height);
    flat.drawImage(scene!.canvas, 0, 0);
    (canDrawHtml ? () => (canvas as DrawableCanvas).requestPaint() : () => compose(canvas, still))();
  }

  function compose(canvas: HTMLCanvasElement, still: HTMLCanvasElement) {
    const flat = canvas.getContext("2d")!;
    flat.fillStyle = "#0b0806";
    flat.fillRect(0, 0, canvas.width, canvas.height);
    flat.drawImage(still, 0, 0);
    const caption = canvas.firstElementChild as HTMLElement | null;
    if (!canDrawHtml || !caption) return;
    const ratio = canvas.width / canvas.clientWidth;
    try {
      (flat as unknown as { drawElementImage(element: Element, ...box: number[]): void }).drawElementImage(
        caption,
        0,
        canvas.height - caption.offsetHeight * ratio,
        caption.offsetWidth * ratio,
        caption.offsetHeight * ratio,
      );
    } catch {
      (canvas as DrawableCanvas).requestPaint();
    }
  }

  function quick(index: number) {
    const card = cards.get(index);
    if (!scene || !card) return;
    const { thing, look, camera } = set(at(index), card.yaw);
    scene.resize(card.canvas.width, card.canvas.height);
    scene.clear();
    scene.draw([thing], camera, look, "both");
    keep(card);
  }

  const wake = () => (frame ||= requestAnimationFrame(paint));
  function paint(now: number) {
    frame = 0;
    const card = cards.get(current);
    if (!scene || !card) return;
    const seconds = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (Math.abs(spin) > 0.02) {
      card.yaw += spin * seconds;
      spin *= Math.exp(-2.6 * seconds);
      fresh = true;
      quick(current);
      return void wake();
    }
    if (!scene.canRefine || grip?.held) return;
    if (fresh) scene.restart();
    fresh = false;
    const { thing, look, camera } = set(at(current), card.yaw);
    scene.resize(card.canvas.width, card.canvas.height);
    const done = scene.refine([thing], camera, look, ["both"], 4);
    if (done < 1) return void wake();
    scene.clear();
    scene.show("both");
    keep(card);
  }

  const place = (index: number) => (canvas: HTMLCanvasElement) => {
    const card: Card = { canvas, still: document.createElement("canvas"), yaw: 0.42 };
    const size = Math.round(side * Math.min(devicePixelRatio, 2));
    for (const one of [canvas, card.still]) one.width = one.height = size;
    cards.set(index, card);
    const painted = () => compose(canvas, card.still);
    if (canDrawHtml) canvas.addEventListener("paint", painted);
    quick(index);
    fresh = true;
    wake();
    return () => void cards.delete(index);
  };

  function show(dialog: HTMLDialogElement) {
    scroller = dialog.querySelector<HTMLElement>(".scroller")!;
    dialog.showModal();
    try {
      scene = new Scene(document.createElement("canvas"), true);
    } catch {
      scene = null;
    }
    const fit = () => {
      side = Math.round(Math.min(innerWidth * 0.88, innerHeight - 176, 680));
      tick().then(() => (scroller.scrollTop = current * scroller.clientHeight));
    };
    fit();
    scroller.focus({ preventScroll: true });
    addEventListener("resize", fit);
    return () => {
      removeEventListener("resize", fit);
      cancelAnimationFrame(frame);
      scene?.dispose();
      scene = null;
    };
  }

  function scrolled() {
    const index = clamp(Math.round(scroller.scrollTop / scroller.clientHeight), 0, screens - 1);
    if (index === current) return;
    current = index;
    spin = 0;
    fresh = true;
    onmove(at(index)._id);
    wake();
  }

  const go = (step: number) =>
    scroller.scrollTo({ top: clamp(current + step, 0, screens - 1) * scroller.clientHeight, behavior: calm ? "instant" : "smooth" });

  function turn(by: number) {
    const card = cards.get(current);
    if (!card) return;
    card.yaw += by;
    fresh = true;
    quick(current);
  }

  function key(event: KeyboardEvent) {
    const step = { ArrowDown: 1, j: 1, PageDown: 1, ArrowUp: -1, k: -1, PageUp: -1 }[event.key];
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.metaKey || event.ctrlKey || event.altKey || !(step || way)) return;
    event.preventDefault();
    if (step) return go(step);
    turn(way! * 0.25);
    wake();
  }

  let grip: { id: number; x: number; time: number; held: boolean } | null = null;
  function down(event: PointerEvent) {
    if (!event.isPrimary || (event.target as Element).closest("a, button")) return;
    grip = { id: event.pointerId, x: event.clientX, time: event.timeStamp, held: false };
    spin = 0;
  }
  function move(event: PointerEvent) {
    if (grip?.id !== event.pointerId) return;
    const dx = event.clientX - grip.x;
    if (!grip.held && Math.abs(dx) < 5) return;
    if (!grip.held) (event.currentTarget as Element).setPointerCapture(event.pointerId);
    const seconds = Math.max((event.timeStamp - grip.time) / 1000, 0.004);
    grip = { ...grip, x: event.clientX, time: event.timeStamp, held: true };
    spin = calm ? 0 : clamp((dx * 0.01) / seconds, -8, 8);
    turn(dx * 0.01);
  }
  function up(event: PointerEvent) {
    if (grip && event.timeStamp - grip.time > 60) spin = 0;
    grip = null;
    wake();
  }

  const sizeOf = (item: Item) => {
    const mesh = scene?.load(item._id, () => item.parts);
    if (!mesh) return "";
    const [long, wide] = mesh.max.map((v, i) => Math.max(Math.round(v - mesh.min[i]), 1)).sort((a, b) => b - a);
    return `${long} x ${wide} cm`;
  };
  const MAKERS: Record<string, string> = { asus: "ASUS", ikea: "IKEA", boox: "BOOX", gsmarena: "GSMArena", hydroflask: "Hydro Flask", gloriousgaming: "Glorious" };
  const maker = (link: string) => {
    const name = new URL(link).hostname.split(".").at(-2)!;
    return MAKERS[name] ?? name[0].toUpperCase() + name.slice(1);
  };
</script>

{#snippet caption(item: Item)}
  <div class="caption" {...canDrawHtml ? { drawable: "" } : {}}>
    <p>{item.summary}</p>
    <span>{sizeOf(item)}</span>
  </div>
{/snippet}

<dialog
  {@attach show}
  aria-label="My things, one at a time"
  style="--side:{side}px"
  transition:fade={{ duration: calm ? 0 : 420, delay: 0 }}
  onoutroend={ondone}
  oncancel={(event) => {
    event.preventDefault();
    onclose();
  }}
>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="scroller"
    role="region"
    aria-label="Up and down go to the next thing. Left and right turn it."
    tabindex="0"
    onscroll={scrolled}
    onkeydown={key}
  >
    <div class="track" style="height:{screens * 100}%">
      {#each near as index (index)}
        {const item = $derived(at(index))}
        <article style="top:{(index * 100) / screens}%;height:{100 / screens}%" inert={index !== current} aria-hidden={index !== current}>
          {#if side}
            <div class="stack" in:scale|global={{ duration: calm || index !== first ? 0 : 620, start: 0.9 }}>
              <h2>{item.name}</h2>
              <div class="card" role="presentation" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
                {#if canDrawHtml}
                  <canvas {@attach place(index)} {...{ content: "drawable" }}>{@render caption(item)}</canvas>
                {:else}
                  <canvas {@attach place(index)} aria-hidden="true"></canvas>
                  {@render caption(item)}
                {/if}
              </div>
              <div class="foot">
                <span>{item.category}</span>
                {#if item.link}
                  <a href={item.link} target="_blank" rel="noopener noreferrer" aria-label="{item.name} at {maker(item.link)}, opens in a new tab">
                    {maker(item.link)} <span aria-hidden="true">↗</span>
                  </a>
                {/if}
              </div>
            </div>
          {/if}
        </article>
      {/each}
    </div>
  </div>

  <button class="corner back" onclick={onclose}>back to the room</button>
  <span class="corner place">{(current % count) + 1} / {count}</span>
  <span class="corner hint" aria-hidden="true">scroll · press j / k</span>
  <div class="ticks" aria-hidden="true">
    {#each list as item, i (item._id)}<i class={{ now: i === current % count }}></i>{/each}
  </div>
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
    color: #8f857b;
    background: #050403;
    font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    letter-spacing: 0.04em;
  }
  dialog::backdrop {
    background: none;
  }
  .scroller {
    position: absolute;
    inset: 0;
    overflow-y: auto;
    scroll-snap-type: y mandatory;
    scrollbar-width: none;
    overscroll-behavior: contain;
    outline: none;
  }
  .scroller:focus-visible :global(article:not([inert]) .card) {
    outline: 1px solid rgb(255 255 255 / 0.28);
    outline-offset: 5px;
  }
  .track {
    position: relative;
  }
  article {
    position: absolute;
    left: 0;
    width: 100%;
    display: grid;
    place-items: center;
    scroll-snap-align: start;
    scroll-snap-stop: always;
  }
  .stack {
    width: var(--side);
  }
  h2,
  .foot {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    margin: 0;
    padding: 0 2px;
    font-size: 12px;
    font-weight: 400;
  }
  h2 {
    padding-bottom: 12px;
  }
  .foot {
    align-items: center;
    min-height: 56px;
    padding-top: 12px;
  }
  .foot a {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 0 18px;
    border: 1px solid rgb(239 230 218 / 0.4);
    border-radius: 22px;
    color: #efe6da;
    font-size: 14px;
    transition:
      color 160ms linear,
      background 160ms linear;
  }
  .foot a:focus-visible {
    outline: 2px solid #ffb53d;
    outline-offset: 3px;
  }
  @media (hover: hover) {
    .foot a:hover {
      color: #050403;
      background: #efe6da;
    }
  }
  .card {
    position: relative;
    width: var(--side);
    height: var(--side);
    overflow: hidden;
    border-radius: 26px;
    background: #0b0806;
    box-shadow: 0 0 0 1px rgb(255 240 220 / 0.09);
    cursor: grab;
    touch-action: pan-y;
    user-select: none;
  }
  .card:active {
    cursor: grabbing;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  .caption {
    position: absolute;
    left: 0;
    bottom: 0;
    width: var(--side);
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 24px;
    padding: 0 7.5% 7%;
    color: #efe6da;
  }
  canvas .caption {
    position: static;
  }
  .caption::before {
    content: "";
    position: absolute;
    left: 7.5%;
    right: 7.5%;
    top: 0;
    height: 1px;
    background: rgb(255 240 220 / 0.2);
  }
  canvas .caption {
    position: relative;
  }
  .caption p {
    margin: 0;
    padding-top: 18px;
    font-family: var(--font-display);
    font-size: clamp(17px, calc(var(--side) * 0.034), 23px);
    line-height: 1.25;
    letter-spacing: 0;
    text-wrap: balance;
  }
  .caption span {
    flex: none;
    font-size: 13px;
  }
  .corner {
    position: absolute;
    color: inherit;
  }
  .back,
  .place {
    top: max(18px, env(safe-area-inset-top));
  }
  .back {
    left: max(20px, env(safe-area-inset-left));
    margin: -14px;
    padding: 14px;
    font: inherit;
    letter-spacing: inherit;
    color: #efe6da;
  }
  .place {
    right: max(20px, env(safe-area-inset-right));
  }
  .hint {
    left: 0;
    right: 0;
    bottom: max(14px, env(safe-area-inset-bottom));
    text-align: center;
    opacity: 0.7;
    pointer-events: none;
  }
  .ticks {
    position: absolute;
    right: max(20px, env(safe-area-inset-right));
    top: 50%;
    display: grid;
    justify-items: end;
    gap: 9px;
    translate: 0 -50%;
    pointer-events: none;
  }
  .ticks i {
    width: 8px;
    height: 1px;
    background: #6b625a;
    transition: width 200ms var(--ease);
  }
  .ticks .now {
    width: 22px;
    height: 2px;
    background: #fff;
  }
  @media (max-aspect-ratio: 1/1) {
    .ticks {
      right: 5px;
      gap: 7px;
    }
    .ticks i {
      width: 4px;
    }
    .ticks .now {
      width: 9px;
    }
  }
  @media (hover: none) {
    .hint {
      display: none;
    }
  }
</style>
