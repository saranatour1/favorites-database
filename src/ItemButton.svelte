<script lang="ts">
  import { onHanger } from "./lib/hanger";
  import type { Item, Spot } from "./lib/layout";
  import { picture } from "./lib/pictures";

  let { spot, onpick }: { spot: Spot; onpick: (item: Item, from: HTMLElement) => void } = $props();

  const hangs = $derived(spot.item.category === "clothes" && spot.item.spot === "closet");
  let size = $state({ width: 1, height: 1 });
  const width = $derived(size.width * spot.scale);
  const height = $derived(size.height * spot.scale);

  function paint(canvas: HTMLCanvasElement) {
    $effect(() => {
      size = picture(hangs ? onHanger(spot.item.parts) : spot.item.parts, spot.pose, canvas);
    });
  }
</script>

<button
  class={["item", { hangs }]}
  aria-label={spot.item.name}
  title={spot.item.name}
  style:--x={spot.x}
  style:--y={spot.y}
  style:--z={spot.z}
  style:--w={width}
  style:--h={height}
  onclick={(event) => onpick(spot.item, event.currentTarget)}
>
  <canvas {@attach paint} aria-hidden="true"></canvas>
</button>

<style>
  .item {
    position: absolute;
    left: calc(var(--x) * var(--u));
    bottom: calc(var(--y) * var(--u));
    width: calc(var(--w) * var(--u));
    height: calc(var(--h) * var(--u));
    transform: translateX(-50%) translateZ(calc(var(--z) * var(--u)));
  }
  .item.hangs {
    bottom: auto;
    top: calc(100% - var(--y) * var(--u));
    margin-top: calc(-9 * var(--u));
    transform-origin: top;
  }
  canvas {
    width: 100%;
    height: 100%;
    transition: transform 0.25s ease-out;
  }
  /* A soft shadow on whatever it stands on. */
  .item:not(.hangs)::before {
    content: "";
    position: absolute;
    inset: auto -6% -4% -6%;
    height: max(22%, calc(3 * var(--u)));
    max-height: calc(9 * var(--u));
    background: radial-gradient(closest-side, rgb(20 10 10 / 0.5), transparent);
  }
  .item:hover canvas,
  .item:focus-visible canvas {
    transform: translateY(-5%);
  }
  .item.hangs:hover canvas,
  .item.hangs:focus-visible canvas {
    transform: translateY(2%) scale(1.03);
  }
  @media (prefers-reduced-motion: reduce) {
    canvas {
      transition: none;
    }
  }
</style>
