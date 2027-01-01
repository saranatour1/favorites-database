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
    <div class="floor"></div>
  </div></div>

  <div class="shade"></div>

  <!-- The type sits on the wall, so the furniture passes in front of it. -->
  {@render children()}

  <div class="layer"><div class="world">
    <div class="desk" style="--fw:{DESK.width};--fh:{DESK.height + 90}">
      <!-- It runs on past both sides of the screen. -->
      <div class="top-board"></div>
    </div>
  </div></div>
  <div class="layer"><div class="world">
    <div class="desk" style="--fw:{DESK.width};--fh:{DESK.height + 90}">
      <div class="front-board"></div>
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
    background: radial-gradient(ellipse 75% 85% at 62% 50%, transparent 40%, rgb(20 4 0 / 0.55));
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
    --in: 330;
    --tip: -12deg;
    --turn: 4deg;
    --cx: -108;
    --cy: 106;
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
      --in: 285;
      --turn: 2deg;
      --cx: -82;
      --cy: 156;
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
      linear-gradient(to top, #5a2012 0 calc(9 * var(--u)), #3d140a calc(9 * var(--u)) calc(9.8 * var(--u)), transparent calc(9.8 * var(--u))),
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
    left: calc(-900 * var(--u));
    top: 0;
    width: calc(1800 * var(--u));
    height: calc(560 * var(--u));
    transform-origin: top;
    transform: rotateX(90deg);
    background:
      radial-gradient(ellipse calc(360 * var(--u)) calc(260 * var(--u)) at 48% 24%, rgb(255 170 90 / 0.22), transparent),
      repeating-linear-gradient(90deg, rgb(40 15 8 / 0.5) 0 calc(0.5 * var(--u)), transparent calc(0.5 * var(--u)) calc(17 * var(--u))),
      repeating-linear-gradient(90deg, #4f2413 0 calc(17 * var(--u)), #582917 calc(17 * var(--u)) calc(34 * var(--u)), #481f0f calc(34 * var(--u)) calc(51 * var(--u)));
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
  .top {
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
  .walnut,
  .top-board,
  .front-board {
    --grain: url(./textures/wood.svg) 0 0 / calc(190 * var(--u)) calc(68 * var(--u));
    --face: var(--grain), #6b351b;
    --lid: var(--grain), #8a4d2a;
    --side: #4a2310;
  }
  .top-board,
  .front-board {
    position: absolute;
    left: calc(-130 * var(--u));
    width: calc(330 * var(--u));
  }
  .top-board {
    bottom: calc(8 * var(--u));
    height: calc(66 * var(--u));
    transform-origin: top;
    transform: rotateX(90deg);
    /* The window's light falls across it, and fades towards the ends. */
    background:
      radial-gradient(ellipse 30% 95% at 62% 40%, rgb(255 178 104 / 0.5), transparent),
      linear-gradient(90deg, rgb(22 5 0 / 0.72) 24%, transparent 52% 74%, rgb(22 5 0 / 0.6)),
      var(--grain), #a05c35;
  }
  .front-board {
    bottom: 0;
    height: calc(74 * var(--u));
    transform: translateZ(calc(66 * var(--u)));
    background:
      linear-gradient(rgb(255 200 140 / 0.55), transparent calc(0.5 * var(--u))),
      linear-gradient(transparent calc(4.6 * var(--u)), #120502 calc(5 * var(--u)), #1e0a04),
      linear-gradient(90deg, rgb(22 5 0 / 0.7) 24%, transparent 55% 72%, rgb(22 5 0 / 0.6)),
      var(--grain), #7a4022;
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
