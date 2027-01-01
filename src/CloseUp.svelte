<script lang="ts">
  import { canDrawHtml, ItemRenderer, type Pose } from "./lib/render";
  import type { Item } from "./lib/layout";

  let { item, onclose }: { item: Item; onclose: () => void } = $props();

  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pose: Pose = { yaw: calm ? 0.5 : -0.25, pitch: 0.22, zoom: 1 };
  const spin = { yaw: calm ? 0 : 1.6, pitch: 0 };
  let swing = -0.16;

  let canvas: HTMLCanvasElement;
  let tag = $state<HTMLElement>();
  let renderer: ItemRenderer | null = null;
  let frame = 0;
  let last = 0;
  let failed = $state(false);

  // The tag hangs beside the item, or under it on a tall screen.
  const layout = () => {
    const tall = canvas.clientWidth < canvas.clientHeight * 1.05;
    return tall
      ? { item: { x: 0.06, y: 0.1, w: 0.88, h: 0.5 }, tag: { x: 0.5, y: 0.68 } }
      : { item: { x: 0.05, y: 0.1, w: 0.56, h: 0.8 }, tag: { x: 0.79, y: 0.26 } };
  };

  function wake() {
    frame ||= requestAnimationFrame(draw);
  }

  /** Runs only while something moves, then stops. */
  function draw(now: number) {
    frame = 0;
    if (!renderer) return;
    const step = Math.min((now - last) / 1000, 0.05);
    last = now;
    pose.yaw += spin.yaw * step;
    pose.pitch = Math.min(1.3, Math.max(-0.5, pose.pitch + spin.pitch * step));
    if (!held) {
      spin.yaw *= Math.exp(-2.2 * step);
      spin.pitch *= Math.exp(-5 * step);
    }
    const rest = -0.16 + Math.max(-0.5, Math.min(0.5, spin.yaw * 0.16));
    swing += (rest - swing) * Math.min(1, step * 7);

    const density = canvas.width / canvas.clientWidth;
    const place = layout();
    const box = tag && { element: tag, width: tag.offsetWidth, height: tag.offsetHeight };
    const shown = canDrawHtml && box && tagReady ? { ...box, ...place.tag, w: box.width / canvas.clientWidth, swing } : null;
    renderer.closeUp(pose, place.item, shown);
    if (shown) {
      // Tells the browser where the tag is, for screen readers and selection.
      const at = new DOMMatrix([density, 0, 0, density, place.tag.x * canvas.width - (shown.width * density) / 2, place.tag.y * canvas.height]);
      (canvas as unknown as { updateElementGeometry?: (e: Element, o: object) => void }).updateElementGeometry?.(tag!, { canvasTransform: at });
    }
    const moving = Math.abs(spin.yaw) + Math.abs(spin.pitch) > 0.01 || Math.abs(rest - swing) > 0.002;
    if (moving && !(held && still)) wake();
  }

  let tagReady = false;
  let held = false;
  let still = false;
  const touches = new Map<number, { x: number; y: number }>();
  let pinch = 0;

  const apart = () => {
    const [a, b] = [...touches.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  function zoom(by: number) {
    pose.zoom = Math.min(3, Math.max(0.6, pose.zoom * by));
    wake();
  }
  function down(event: PointerEvent) {
    canvas.setPointerCapture(event.pointerId);
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size === 2) pinch = apart();
    held = true;
    spin.yaw = spin.pitch = 0;
  }
  function move(event: PointerEvent) {
    const from = touches.get(event.pointerId);
    if (!from) return;
    const [dx, dy] = [event.clientX - from.x, event.clientY - from.y];
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size === 2) {
      const now = apart();
      zoom(now / pinch);
      pinch = now;
      return;
    }
    pose.yaw += dx * 0.01;
    pose.pitch = Math.min(1.3, Math.max(-0.5, pose.pitch + dy * 0.01));
    const seconds = Math.max((event.timeStamp - moved) / 1000, 0.004);
    moved = event.timeStamp;
    flick = { yaw: (dx * 0.01) / seconds, pitch: (dy * 0.01) / seconds };
    still = true;
    wake();
  }
  let moved = 0;
  let flick = { yaw: 0, pitch: 0 };
  function up(event: PointerEvent) {
    touches.delete(event.pointerId);
    if (touches.size) return;
    held = still = false;
    if (!calm && event.timeStamp - moved < 60) {
      spin.yaw = Math.max(-9, Math.min(9, flick.yaw));
      spin.pitch = Math.max(-4, Math.min(4, flick.pitch));
    }
    wake();
  }
  function key(event: KeyboardEvent) {
    const turn: Record<string, [number, number]> = {
      ArrowLeft: [-0.25, 0],
      ArrowRight: [0.25, 0],
      ArrowUp: [0, -0.15],
      ArrowDown: [0, 0.15],
    };
    if (event.key in turn) {
      pose.yaw += turn[event.key][0];
      pose.pitch = Math.min(1.3, Math.max(-0.5, pose.pitch + turn[event.key][1]));
      wake();
    } else if (event.key === "+" || event.key === "=") zoom(1.15);
    else if (event.key === "-") zoom(1 / 1.15);
    else return;
    event.preventDefault();
  }

  function start(element: HTMLCanvasElement) {
    canvas = element;
    try {
      renderer = new ItemRenderer(element);
    } catch {
      failed = true;
      return;
    }
    renderer.load(item.parts);
    const density = () => Math.min(devicePixelRatio, 2);
    const copy = () => {
      if (!renderer || !tag) return;
      try {
        renderer.copyTag({ element: tag, width: tag.offsetWidth, height: tag.offsetHeight }, density() * 1.5);
        tagReady = true;
      } catch {
        // The first paint can come before the browser has a picture of the tag.
        (element as unknown as { requestPaint(): void }).requestPaint();
      }
      wake();
    };
    if (canDrawHtml) element.addEventListener("paint", copy);
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * 0.0015));
    };
    element.addEventListener("wheel", wheel, { passive: false });
    const watch = new ResizeObserver(() => {
      renderer?.resize(Math.round(element.clientWidth * density()), Math.round(element.clientHeight * density()));
      if (canDrawHtml) (element as unknown as { requestPaint(): void }).requestPaint();
      wake();
    });
    watch.observe(element);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      renderer?.dispose();
      renderer = null;
    };
  }

  function show(dialog: HTMLDialogElement) {
    dialog.showModal();
  }
</script>

{#snippet label()}
  <div bind:this={tag} {...canDrawHtml ? { drawable: "" } : {}} class={["tag", { floating: !canDrawHtml }]}>
    <span class="hole"></span>
    <h2>{item.name}</h2>
    <p>{item.summary}</p>
  </div>
{/snippet}

<dialog {@attach show} {onclose} aria-label={item.name}>
  {#if failed}
    {@render label()}
  {:else if canDrawHtml}
    <!-- HTML-in-Canvas: the tag is real HTML, drawn into the 3D scene. -->
    <canvas
      {@attach start}
      {...{ content: "drawable" }}
      tabindex="0"
      aria-label="{item.name} in 3D. Drag or use the arrow keys to turn it."
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      onkeydown={key}>{@render label()}</canvas
    >
  {:else}
    <canvas
      {@attach start}
      tabindex="0"
      aria-label="{item.name} in 3D. Drag or use the arrow keys to turn it."
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      onkeydown={key}
    ></canvas>
    {@render label()}
  {/if}
  <form method="dialog">
    <button class="back">Put it back</button>
  </form>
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
    color: var(--color-ink);
    background: radial-gradient(ellipse at 36% 40%, #f6ceb6, #e3ab93 60%, #c98b74);
    animation: appear 0.3s ease-out;
  }
  @keyframes appear {
    from {
      opacity: 0;
      transform: scale(0.97);
    }
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: grab;
  }
  canvas:active {
    cursor: grabbing;
  }
  canvas:focus-visible {
    outline-offset: -6px;
  }
  .tag {
    position: relative;
    box-sizing: border-box;
    width: min(290px, 74vw);
    padding: 46px 22px 24px;
    background: var(--color-paper);
    clip-path: polygon(14% 0, 86% 0, 100% 34px, 100% 100%, 0 100%, 0 34px);
  }
  .tag.floating {
    position: absolute;
    left: 79%;
    top: 26%;
    transform: translateX(-50%) perspective(900px) rotateY(-9deg);
    pointer-events: none;
  }
  .hole {
    position: absolute;
    left: 50%;
    top: 14px;
    width: 16px;
    height: 16px;
    margin-left: -8px;
    border-radius: 50%;
    background: #c98b74;
    box-shadow: 0 0 0 3px var(--color-brass);
  }
  h2 {
    font-size: 26px;
    line-height: 1.1;
    font-weight: 700;
    letter-spacing: -0.015em;
    text-wrap: balance;
  }
  p {
    margin-top: 10px;
    font-size: 16px;
    line-height: 1.45;
    color: var(--color-ink-soft);
  }
  .back {
    position: absolute;
    right: max(16px, env(safe-area-inset-right));
    bottom: max(16px, env(safe-area-inset-bottom));
    min-height: 48px;
    padding: 0 20px;
    border-radius: 6px;
    font-weight: 600;
    color: var(--color-paper);
    background: var(--color-teal);
  }
  @media (max-aspect-ratio: 105/100) {
    .tag.floating {
      left: 50%;
      top: 68%;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    dialog {
      animation: none;
    }
  }
</style>
