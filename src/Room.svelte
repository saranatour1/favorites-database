<script lang="ts">
  import ItemButton from "./ItemButton.svelte";
  import { arrange, CLOSET, CUBBIES, DESK, type Item } from "./lib/layout";

  export type View = "room" | "desk" | "closet";
  let {
    items,
    view,
    page,
    go,
    onpick,
  }: {
    items: Item[];
    view: View;
    page: number;
    go: (view: View) => void;
    onpick: (item: Item, from: HTMLElement) => void;
  } = $props();

  const places = $derived(arrange(items));
  const rack = $derived(places.closet[page % places.closet.length]);
  const open = $derived(view === "closet");
</script>

<!-- Pure CSS 3D. The browser composites it, so nothing here runs per frame. -->
{#snippet block(name: string, x: number, y: number, z: number, w: number, h: number, d: number)}
  <div class="block {name}" style="--x:{x};--y:{y};--z:{z};--w:{w};--h:{h};--d:{d}">
    <i class="front"></i><i class="top"></i><i class="left"></i><i class="right"></i>
  </div>
{/snippet}

<div class="stage" data-view={view}>
  <!-- Separate layers with one shared camera, so the browser sorts each
       piece of furniture by itself instead of slicing it along the others. -->
  <div class="layer"><div class="world">
    <div class="wall"></div>
    <div class="floor"></div>
  </div></div>

  <div class="layer"><div class="world">
    <section class="desk" aria-label="Desk" style="--fw:{DESK.width};--fh:{DESK.height + 90}">
      <div class="floor-shade"></div>
      {@render block("birch leg", 4, 0, 4, 5, DESK.height - 4, 5)}
      {@render block("birch leg", DESK.width - 9, 0, 4, 5, DESK.height - 4, 5)}
      {@render block("birch leg", 4, 0, DESK.depth - 9, 5, DESK.height - 4, 5)}
      {@render block("birch leg", DESK.width - 9, 0, DESK.depth - 9, 5, DESK.height - 4, 5)}
      {@render block("birch drawer", 46, DESK.height - 15, 6, 58, 12, DESK.depth - 10)}
      {@render block("birch", 0, DESK.height - 4, 0, DESK.width, 4, DESK.depth)}
      {@render block("birch shelf", 0, DESK.shelfY - 3, 0, DESK.shelfWidth, 3, DESK.shelfDepth)}
      {#if view !== "desk"}
        <button class="hit" aria-label="Look at the desk" onclick={() => go("desk")}></button>
      {/if}
      <div class="things" inert={view !== "desk"} style="bottom:calc({DESK.height} * var(--u));height:calc(90 * var(--u))">
        {#each places.desk as spot (spot.item._id)}
          <ItemButton {spot} {onpick} />
        {/each}
      </div>
    </section>
  </div></div>

  <div class="layer"><div class="world">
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
        {#key page}
          {#each rack as spot (spot.item._id)}
            <ItemButton {spot} {onpick} />
          {/each}
        {/key}
      </div>
      <div class="door door-left"><i></i><b></b><u></u></div>
      <div class="door door-right"><i></i><b></b><u></u></div>
      {#if !open}
        <button class="hit" aria-label="Open the closet" onclick={() => go("closet")}></button>
      {/if}
    </section>
  </div></div>
</div>

<style>
  .stage {
    /* One centimetre. Everything in the room is sized from it. */
    --u: min(calc(100vw / 330), calc(100dvh / 262));
    --lens: calc(620 * var(--u));
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: #8c5a48;
  }
  .layer {
    position: absolute;
    inset: 0;
    perspective: var(--lens);
    perspective-origin: 50% 42%;
    pointer-events: none;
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
    top: 50%;
    transform: translateZ(calc(var(--in) * var(--u))) rotateX(var(--tip)) rotateY(var(--turn))
      translate3d(calc(var(--cx) * -1 * var(--u)), calc(var(--cy) * var(--u)), calc(var(--cz) * -1 * var(--u)));
    transition: transform 1s cubic-bezier(0.6, 0.02, 0.2, 1);
    --in: 0;
    --tip: -7deg;
    --turn: -6deg;
    --cx: 0;
    --cy: 104;
    --cz: 30;
  }
  [data-view="desk"] .world {
    --in: 235;
    --tip: -12deg;
    --turn: 3deg;
    --cx: -82;
    --cy: 106;
    --cz: 30;
  }
  [data-view="closet"] .world {
    --in: 45;
    --tip: -4deg;
    --turn: -3deg;
    --cx: 86;
    --cy: 97;
    --cz: 30;
  }
  @media (max-aspect-ratio: 1/1) {
    .stage {
      --u: min(calc(100vw / 312), calc(100dvh / 262));
    }
    .world {
      --turn: -4deg;
      --cz: 50;
    }
    [data-view="desk"] .world {
      --in: 265;
      --cy: 100;
    }
    [data-view="closet"] .world {
      --in: 300;
    }
  }

  .wall {
    position: absolute;
    left: calc(-900 * var(--u));
    bottom: 0;
    width: calc(1800 * var(--u));
    height: calc(700 * var(--u));
    background:
      linear-gradient(to top, #c98d76 0 calc(9 * var(--u)), #a86d58 calc(9 * var(--u)) calc(9.8 * var(--u)), transparent calc(9.8 * var(--u))),
      radial-gradient(ellipse calc(330 * var(--u)) calc(260 * var(--u)) at 46% 78%, #f3c3a9, transparent),
      linear-gradient(#cf937c, #e0a68d 70%, #d59a83);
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
      radial-gradient(ellipse calc(360 * var(--u)) calc(260 * var(--u)) at 48% 24%, rgb(255 205 160 / 0.35), transparent),
      repeating-linear-gradient(90deg, rgb(40 15 8 / 0.5) 0 calc(0.5 * var(--u)), transparent calc(0.5 * var(--u)) calc(17 * var(--u))),
      repeating-linear-gradient(90deg, #8f5638 0 calc(17 * var(--u)), #9a6040 calc(17 * var(--u)) calc(34 * var(--u)), #86502f calc(34 * var(--u)) calc(51 * var(--u)));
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
    left: calc(20 * var(--u));
    transform: translateZ(calc(2 * var(--u)));
  }
  .floor-shade {
    position: absolute;
    left: -8%;
    bottom: 0;
    width: 116%;
    height: calc(96 * var(--u));
    transform-origin: bottom;
    transform: rotateX(-90deg) translateZ(calc(-0.4 * var(--u)));
    background: radial-gradient(closest-side, rgb(30 8 4 / 0.62) 40%, transparent);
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
  .birch {
    --face: linear-gradient(#dcb07c, #c99a65);
    --lid: linear-gradient(#c39565, #efc896 55%, #f4d3a5);
    --side: linear-gradient(#b98655, #a5744a);
  }
  .drawer {
    --face: radial-gradient(circle calc(1.5 * var(--u)) at 50% 45%, #f2c965 70%, #a8761f 74%, transparent 78%), linear-gradient(#c79763, #b98756);
  }
  .shelf {
    --lid: linear-gradient(#b98a5c, #ecc490);
  }
  .teal {
    --face: linear-gradient(100deg, #28697b, #1d4f5e);
    --lid: linear-gradient(#1c4d5c, #2f7488);
    --side: linear-gradient(90deg, #143b47, #1d5261);
  }
  .deep {
    --face: #2b6b7c;
    --lid: linear-gradient(#0f3038, #1f5260);
    --side: linear-gradient(90deg, #0e2c34, #1b4a57);
  }

  .inside {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 100%;
    height: 100%;
    background: linear-gradient(#0d2b33, #15404c 30%, #133a45);
  }
  .back {
    transform: translateZ(calc(1 * var(--u)));
    background:
      radial-gradient(ellipse at 40% 35%, rgb(255 214 160 / 0.26), transparent 65%),
      linear-gradient(#0f323b, #174652 40%, #123a45);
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
    background: linear-gradient(90deg, #1a4a57, #235c6c);
    box-shadow: inset 0 0 0 calc(5 * var(--u)) #1f5665;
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

  .hit {
    position: absolute;
    inset: 0;
    transform: translateZ(calc(64 * var(--u)));
    border-radius: 4px;
  }
  @media (prefers-reduced-motion: reduce) {
    .world,
    .door {
      transition: none;
    }
  }
</style>
