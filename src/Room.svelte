<script lang="ts">
  import type { Snippet } from "svelte";
  import ItemButton from "./ItemButton.svelte";
  import { CLOSET, CUBBIES, DESK, type ClosetPage, type Spot } from "./lib/layout";

  export type View = "desk" | "closet";
  let {
    desk,
    rack,
    view,
    lifted,
    onpick,
    children,
  }: {
    desk: Spot[];
    rack: ClosetPage;
    view: View;
    lifted: string | null;
    onpick: (id: string) => void;
    children: Snippet;
  } = $props();

  /** The desk from above, in centimetres: a corner desk, deeper on the right. */
  const DESKTOP =
    "M4 0H156Q160 0 160 4V104Q160 110 154 110H128C104 110 106 81 74 80H4Q0 80 0 76V4Q0 0 4 0Z";

  const open = $derived(view === "closet");

  // One centimetre, in pixels. Everything in the room is sized from it.
  let [width, height] = $state([innerWidth, innerHeight]);
  const unit = $derived(Math.min(width / (width > height ? 330 : 312), height / 262));
  // Pictures are as sharp as the closest the camera gets to them in the room.
  const sharp = $derived(Math.ceil(unit * 2.5 * Math.min(devicePixelRatio, 2)));
</script>

<!-- Pure CSS 3D. The browser composites it, so nothing here runs per frame. -->
{#snippet block(name: string, x: number, y: number, z: number, w: number, h: number, d: number)}
  <div class="block {name}" style="--x:{x};--y:{y};--z:{z};--w:{w};--h:{h};--d:{d}">
    <i class="front"></i><i class="top"></i><i class="left"></i><i class="right"></i>
  </div>
{/snippet}

<div class="stage" data-view={view} style:--px="{unit}px" bind:clientWidth={width} bind:clientHeight={height}>
  <!-- Separate layers with one shared camera, so the browser sorts each
       piece of furniture by itself instead of slicing it along the others. -->
  <div class="layer"><div class="world">
    <div class="wall"></div>
    <div class="sun"></div>
  </div></div>
  <div class="layer"><div class="world"><div class="floor"></div></div></div>

  <div class="shade"></div>

  <!-- The type sits on the wall, so the furniture passes in front of it. -->
  {@render children()}

  <div class="layer near"><div class="world">
    <div class="desk" style="--fw:{DESK.width};--fh:{DESK.height + 90}">
      <div class="under"></div>
      {@render block("steel foot", 12, 0, 6, 8, 3, 68)}
      {@render block("steel foot", 140, 0, 6, 8, 3, 98)}
      {@render block("steel bar", 16, 66, 34, 128, 5, 4)}
      {@render block("steel leg", 12, 3, 36, 8, 69, 8)}
      {@render block("steel leg", 140, 3, 48, 8, 69, 8)}
    </div>
  </div></div>
  <div class="layer near"><div class="world">
    <div class="desk" style="--fw:{DESK.width};--fh:{DESK.height + 90}">
      <!-- The curved edge is the same outline, stacked up to its thickness. -->
      {#each [1.8, 1.35, 0.9, 0.45, 0] as down (down)}
        <svg class={["top", { edge: down }]} viewBox="0 0 160 110" style="--down:{down}" aria-hidden="true">
          <path d={DESKTOP} />
          {#if !down}
            <radialGradient id="light" cx="0.62" cy="0.3" r="0.75">
              <stop offset="0" stop-color="#fffdf6" />
              <stop offset="0.45" stop-color="#eeeae4" />
              <stop offset="1" stop-color="#c9bcb4" />
            </radialGradient>
            <path d={DESKTOP} class="lit" />
          {/if}
        </svg>
      {/each}
      <div class="mat"></div>
      {#if desk.some((spot) => spot.y > 0)}
        {@render block("walnut", 0, DESK.shelfY - 3, 0, DESK.shelfWidth, 3, DESK.shelfDepth)}
      {/if}
    </div>
  </div></div>

  <!-- On a layer of their own, so their shadows lie on the desk, not in it. -->
  <div class="layer near"><div class="world">
    <section class="desk" aria-label="On the desk" style="--fw:{DESK.width};--fh:{DESK.height + 90}">
      <div class="things" inert={view !== "desk"} style="bottom:calc({DESK.height} * var(--u));height:calc(90 * var(--u))">
        {#each desk as spot (spot.item._id)}
          <ItemButton {spot} {sharp} {onpick} lifted={lifted === spot.item._id} />
        {/each}
      </div>
    </section>
  </div></div>

  <div class="layer near"><div class="world">
    <section class={["closet", { open }]} aria-label="Closet" style="--fw:{CLOSET.width};--fh:{CLOSET.height}">
      <div class="floor-shade"></div>
      <div class="inside back"></div>
      <div class="inside side-left"></div>
      <div class="inside side-right"></div>
      {@render block("teal", 0, 0, 0, 3, CLOSET.height, CLOSET.depth)}
      {@render block("teal", CLOSET.width - 3, 0, 0, 3, CLOSET.height, CLOSET.depth)}
      {@render block("teal", 0, CLOSET.height - 4, 0, CLOSET.width, 4, CLOSET.depth)}
      {@render block("teal", 0, 0, 0, CLOSET.width, CLOSET.floorY, CLOSET.depth)}
      {@render block("deep", 3, CLOSET.topY - 2.5, 2, CLOSET.width - 6, 2.5, CLOSET.depth - 6)}
      {@render block("deep", CLOSET.railWidth, CLOSET.floorY, 2, 2.5, CLOSET.topY - CLOSET.floorY - 2.5, CLOSET.depth - 6)}
      {#each CUBBIES as y (y)}
        {@render block("deep", CLOSET.railWidth, y - 2.5, 2, CLOSET.width - CLOSET.railWidth - 3, 2.5, CLOSET.depth - 7)}
      {/each}
      <div class="rail"></div>
      <div class="things" inert={!open}>
        {#each rack as spot (spot.item._id)}
          <ItemButton {spot} {sharp} {onpick} lifted={lifted === spot.item._id} />
        {/each}
      </div>
      <div class="door door-left"><i></i><b></b><u></u></div>
      <div class="door door-right"><i></i><b></b><u></u></div>
    </section>
  </div></div>
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    overflow: hidden;
    transform-origin: 0 0;
    background: #3a170d;
  }
  /* The corners fall into shade, as in a photograph. The type stays clear of it. */
  .shade {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(ellipse 75% 85% at 62% 50%, transparent 40%, rgb(20 4 0 / 0.5));
  }
  .layer {
    position: absolute;
    inset: 0;
    /* The browser draws a layer before it is magnified, so what the camera comes
       close to is laid out --k times larger, and stands as much further away. */
    --k: 1;
    --u: calc(var(--px) * var(--k));
    perspective: calc(620 * var(--px));
    perspective-origin: 50% 42%;
    pointer-events: none;
  }
  .near {
    --k: 2.5;
  }
  .layer :global(button) {
    pointer-events: auto;
  }
  .world,
  .desk,
  .closet,
  .things,
  .block {
    position: absolute;
    transform-style: preserve-3d;
  }
  .world {
    left: 50%;
    top: calc(42% + 8% * var(--k));
    transform: translateZ(calc((var(--in) - 620 + 620 / var(--k)) * var(--u))) rotateX(var(--tip)) rotateY(var(--turn))
      translate3d(calc(var(--cx) * -1 * var(--u)), calc(var(--cy) * var(--u)), calc(-30 * var(--u)));
    transition: transform 1.2s cubic-bezier(0.5, 0, 0.1, 1);
  }
  [data-view="desk"] .world {
    --in: 262;
    --tip: -12deg;
    --turn: 4deg;
    --cx: -99;
    --cy: 97;
  }
  [data-view="closet"] .world {
    --in: 60;
    --tip: -4deg;
    --turn: 5deg;
    --cx: 222;
    --cy: 105;
  }
  @media (max-aspect-ratio: 1/1) {
    [data-view="desk"] .world {
      --in: 240;
      --turn: 2deg;
      --cx: -74;
      --cy: 150;
    }
    [data-view="closet"] .world {
      --in: 285;
      --turn: 3deg;
      --cx: 266;
      --cy: 150;
    }
  }

  .wall {
    position: absolute;
    left: calc(-900 * var(--u));
    bottom: 0;
    width: calc(1800 * var(--u));
    height: calc(700 * var(--u));
    background:
      linear-gradient(to top, #8c3b22 0 calc(9 * var(--u)), #3d140a calc(9 * var(--u)) calc(9.8 * var(--u)), transparent calc(9.8 * var(--u))),
      url(./textures/plaster.svg) 0 0 / calc(260 * var(--u)),
      radial-gradient(ellipse calc(150 * var(--u)) calc(120 * var(--u)) at calc(850 * var(--u)) 82%, #b9552f, transparent),
      radial-gradient(ellipse calc(230 * var(--u)) calc(230 * var(--u)) at calc(1180 * var(--u)) 80%, #a84b2b, transparent),
      #6d2a1b;
  }
  /* Late light through a window, out of sight to the left. */
  .sun {
    position: absolute;
    left: calc(-112 * var(--u));
    bottom: calc(78 * var(--u));
    width: calc(104 * var(--u));
    height: calc(96 * var(--u));
    transform: translateZ(calc(0.5 * var(--u))) skew(-16deg, 9deg);
    filter: blur(calc(2.4 * var(--u)));
    opacity: 0.34;
    background: repeating-linear-gradient(90deg, #ffb066 0 calc(31 * var(--u)), transparent calc(31 * var(--u)) calc(36.5 * var(--u)));
    mask: repeating-linear-gradient(#000 0 calc(45 * var(--u)), transparent calc(45 * var(--u)) calc(51 * var(--u)));
  }
  .floor {
    position: absolute;
    left: calc(-500 * var(--u));
    top: 0;
    width: calc(1100 * var(--u));
    height: calc(230 * var(--u));
    transform-origin: top;
    transform: rotateX(90deg);
    background:
      repeating-linear-gradient(90deg, rgb(40 15 8 / 0.5) 0 calc(0.5 * var(--u)), transparent calc(0.5 * var(--u)) calc(17 * var(--u))),
      repeating-linear-gradient(90deg, #7a4023 0 calc(17 * var(--u)), #86492a calc(17 * var(--u)) calc(34 * var(--u)), #713a1f calc(34 * var(--u)) calc(51 * var(--u)));
  }

  .desk,
  .closet {
    bottom: 0;
    width: calc(var(--fw) * var(--u));
    height: calc(var(--fh) * var(--u));
  }
  .desk {
    left: calc(-157 * var(--u));
    transform: translateZ(calc(2 * var(--u)));
  }
  .closet {
    left: calc(200 * var(--u));
    transform: translateZ(calc(2 * var(--u)));
  }

  .block {
    left: calc(var(--x) * var(--u));
    bottom: calc(var(--y) * var(--u));
    width: calc(var(--w) * var(--u));
    height: calc(var(--h) * var(--u));
    transform: translateZ(calc(var(--z) * var(--u)));
  }
  .block i {
    position: absolute;
    left: 0;
    top: 0;
  }
  .front {
    width: 100%;
    height: 100%;
    transform: translateZ(calc(var(--d) * var(--u)));
    background: var(--face);
  }
  .block .top {
    width: 100%;
    height: calc(var(--d) * var(--u));
    transform-origin: top;
    transform: rotateX(90deg);
    background: var(--lid);
  }
  .left,
  .right {
    width: calc(var(--d) * var(--u));
    height: 100%;
    transform-origin: left;
    transform: rotateY(-90deg);
    background: var(--side);
  }
  .right {
    transform: translateX(calc(var(--w) * var(--u))) rotateY(-90deg);
  }
  .walnut {
    --grain: url(./textures/wood.svg) 0 0 / calc(190 * var(--u)) calc(68 * var(--u));
    --face: var(--grain), #6b4a24;
    --lid: var(--grain), #8a6334;
    --side: #4a3216;
  }
  .steel {
    --face: linear-gradient(90deg, #8f989f, #eceeee 38%, #d5d8d9 60%, #79828a);
    --lid: linear-gradient(90deg, #aeb6bb, #e6e8e8);
    --side: linear-gradient(90deg, #6f7a84, #a9b1b7);
  }
  .foot :global(i) {
    border-radius: calc(0.9 * var(--u));
  }
  .bar {
    --face: linear-gradient(#5d6872, #98a2a9);
  }
  /* The desk's own shadow on the floor. */
  .under {
    position: absolute;
    left: calc(-40 * var(--u));
    bottom: calc(-150 * var(--u));
    width: calc(250 * var(--u));
    height: calc(150 * var(--u));
    transform-origin: top;
    transform: rotateX(90deg);
    background: radial-gradient(ellipse 50% 50%, rgb(24 6 2 / 0.72) 35%, transparent);
  }
  .top {
    position: absolute;
    left: 0;
    bottom: calc(-36 * var(--u));
    width: calc(160 * var(--u));
    height: calc(110 * var(--u));
    transform-origin: top;
    transform: translateY(calc(var(--down) * var(--u))) rotateX(90deg);
    fill: #e9e9e6;
  }
  .edge {
    fill: #b9b0aa;
  }
  .lit {
    fill: url(#light);
    stroke: #fff;
    stroke-width: 0.35;
  }
  /* The black leather mat under the keyboard. */
  .mat {
    position: absolute;
    left: calc(12 * var(--u));
    bottom: calc(-6 * var(--u));
    width: calc(102 * var(--u));
    height: calc(80 * var(--u));
    transform-origin: top;
    transform: translateY(calc(-0.3 * var(--u))) rotateX(90deg);
  }
  .mat::before {
    content: "";
    position: absolute;
    inset: calc(34 * var(--u)) 0 calc(4 * var(--u));
    border-radius: calc(1.6 * var(--u));
    box-shadow: 0 calc(0.4 * var(--u)) calc(0.8 * var(--u)) rgb(10 16 26 / 0.55), inset 0 0 0 calc(0.18 * var(--u)) rgb(255 255 255 / 0.09);
    background:
      radial-gradient(ellipse 60% 90% at 55% 30%, rgb(255 240 220 / 0.17), transparent),
      url(./textures/leather.svg) 0 0 / calc(22 * var(--u)),
      #1b1b1e;
  }
  .teal {
    --face: linear-gradient(100deg, #22606f, #123a46);
    --lid: linear-gradient(#123843, #2a6b7c);
    --side: linear-gradient(90deg, #0b2730, #143f4b);
  }
  .deep {
    --face: linear-gradient(90deg, #2d6f80, #174854);
    --lid: linear-gradient(#081c22, #1b4c59);
    --side: linear-gradient(90deg, #081d23, #143b46);
  }

  .inside {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 100%;
    background: linear-gradient(#071a20, #0e2f38 30%, #0b272f);
  }
  .back {
    transform: translateZ(calc(1 * var(--u)));
    background:
      radial-gradient(ellipse at 40% 35%, rgb(255 180 110 / 0.3), transparent 65%),
      linear-gradient(#09222a, #10363f 40%, #0a2730);
  }
  .side-left,
  .side-right {
    width: calc(58 * var(--u));
    transform-origin: left;
    transform: translateX(calc(3 * var(--u))) rotateY(-90deg);
  }
  .side-right {
    transform: translateX(calc((var(--fw) - 3) * var(--u))) rotateY(-90deg);
  }
  .rail {
    position: absolute;
    left: calc(3 * var(--u));
    top: calc((206 - 168) * var(--u));
    width: calc(77 * var(--u));
    height: calc(2 * var(--u));
    border-radius: 99px;
    transform: translateZ(calc(29 * var(--u)));
    background: linear-gradient(#fbe3a1, #c98f2c 60%, #8a5d16);
  }

  .things {
    left: 0;
    bottom: 0;
    width: 100%;
    height: 100%;
  }

  /* Nothing behind shut doors needs drawing. */
  .closet .inside,
  .closet .things,
  .closet .rail,
  .closet :global(.deep) {
    visibility: hidden;
    transition: visibility 0s 1.1s;
  }
  .closet.open .inside,
  .closet.open .things,
  .closet.open .rail,
  .closet.open :global(.deep) {
    visibility: visible;
    transition-delay: 0s;
  }

  .door {
    position: absolute;
    bottom: calc(1 * var(--u));
    width: 50%;
    height: calc(100% - 2 * var(--u));
    transform-style: preserve-3d;
    transition: transform 1.1s cubic-bezier(0.5, 0.05, 0.2, 1);
    transform: translateZ(calc(58.5 * var(--u))) rotateY(0deg);
  }
  .door-left {
    left: 0;
    transform-origin: left;
  }
  .door-right {
    right: 0;
    transform-origin: right;
  }
  .open .door-left {
    transform: translateZ(calc(58.5 * var(--u))) rotateY(-108deg);
  }
  .open .door-right {
    transform: translateZ(calc(58.5 * var(--u))) rotateY(108deg);
  }
  .door i,
  .door b {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
  }
  /* Outside, with two raised panels. */
  .door i {
    --bead: inset 0 0 0 calc(0.7 * var(--u)) #143d49, inset calc(1.3 * var(--u)) calc(1.3 * var(--u)) 0 #3a8297;
    transform: translateZ(calc(2 * var(--u)));
    background: linear-gradient(105deg, #2b6e81, #215a6b);
    box-shadow: inset 0 0 0 calc(0.35 * var(--u)) #123741;
  }
  .door i::before,
  .door i::after {
    content: "";
    position: absolute;
    left: 13%;
    right: 13%;
    top: 5%;
    height: 55%;
    background: linear-gradient(105deg, #2f7488, #235f70);
    box-shadow: var(--bead);
  }
  .door i::after {
    top: 65%;
    height: 30%;
  }
  .door b {
    transform: rotateY(180deg);
    background: linear-gradient(90deg, rgb(4 16 20 / 0.75), transparent 75%), linear-gradient(#236272, #113a46);
    box-shadow: inset 0 0 0 calc(5 * var(--u)) rgb(30 90 106 / 0.55);
  }
  .door u {
    position: absolute;
    top: 50%;
    width: calc(3.4 * var(--u));
    height: calc(3.4 * var(--u));
    border-radius: 50%;
    transform: translateZ(calc(4.4 * var(--u)));
    background: radial-gradient(circle at 35% 30%, #fff0bd, #e9b44c 45%, #93651a);
    box-shadow: calc(0.6 * var(--u)) calc(1.4 * var(--u)) calc(1.6 * var(--u)) rgb(5 25 30 / 0.6);
  }
  .door-left u {
    right: 4%;
  }
  .door-right u {
    left: 4%;
  }

  .open .door u {
    visibility: hidden;
  }

  @media (prefers-reduced-motion: reduce) {
    .world,
    .door {
      transition: none;
    }
  }
</style>
