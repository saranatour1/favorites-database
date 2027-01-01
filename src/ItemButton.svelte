<script lang="ts">
  import { hangs, type Spot } from "./lib/layout";
  import { picture } from "./lib/pictures";

  let { spot, sharp, lifted, onpick }: { spot: Spot; sharp: number; lifted: boolean; onpick: (id: string) => void } =
    $props();

  const hanging = $derived(hangs(spot.item));
  let size = $state({ width: 1, height: 1, margin: { left: 0, right: 0, top: 0, bottom: 0 } });
  const inset = $derived((side: keyof typeof size.margin) => `calc(${-size.margin[side] * spot.scale} * var(--u))`);
  const width = $derived(size.width * spot.scale);
  const height = $derived(size.height * spot.scale);

  function paint(canvas: HTMLCanvasElement) {
    $effect(() => {
      const drawing = picture(spot, sharp, canvas);
      size = drawing.size;
      return drawing.stop;
    });
  }
</script>

<button
  class={["item", { hanging, lifted }]}
  aria-label={spot.item.name}
  data-item={spot.item._id}
  data-cm={size.width}
  style:--x={spot.x}
  style:--y={spot.y}
  style:--z={spot.z}
  style:--w={width}
  style:--h={height}
  onclick={() => onpick(spot.item._id)}
>
  <span style:left={inset("left")} style:right={inset("right")} style:top={inset("top")} style:bottom={inset("bottom")}>
    <canvas {@attach paint} aria-hidden="true"></canvas>
  </span>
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
  .hanging {
    bottom: auto;
    top: calc(100% - var(--y) * var(--u));
    margin-top: calc(-9 * var(--u));
  }
  /* Small things stay easy to tap. */
  .item::after {
    content: "";
    position: absolute;
    inset: min(0px, (var(--h) * var(--u) - 72px) / 2) min(0px, (var(--w) * var(--u) - 72px) / 2);
  }
  /* Room around the item for its shadow. */
  span {
    position: absolute;
    pointer-events: none;
  }
  canvas {
    display: block;
    width: 100%;
    height: 100%;
    transition: translate 200ms var(--ease);
  }
  /* The close-up is drawing it, so its place is empty. */
  .lifted {
    visibility: hidden;
  }
  @media (hover: hover) {
    .item:hover canvas {
      translate: 0 calc(-2 * var(--u));
    }
  }
  @media (prefers-reduced-motion: reduce) {
    canvas {
      transition: none;
    }
  }
</style>
