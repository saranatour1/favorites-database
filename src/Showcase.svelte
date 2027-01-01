<script lang="ts">
  import { setupConvex, useQuery } from "convex-svelte";
  import { tick } from "svelte";
  import { api } from "../convex/_generated/api";
  import Accordion from "./Accordion.svelte";
  import Feed from "./Feed.svelte";
  import { arrange, type Item } from "./lib/layout";
  import type { Placement } from "./lib/render";
  import Room, { type View } from "./Room.svelte";

  setupConvex(import.meta.env.VITE_CONVEX_URL);
  const query = useQuery(api.items.listPublic, {});
  const places = $derived(arrange((query.data ?? []) as Item[]));
  const things = $derived({
    desk: places.desk.map((spot) => spot.item),
    closet: places.closet.flat().map((spot) => spot.item),
  });

  let view = $state<View>("desk");
  let page = $state(0);
  const rack = $derived(places.closet[page % places.closet.length]);

  let picked = $state<{ items: Item[]; start: number } | null>(null);
  let lifted = $state<string | null>(null);
  let feed = $state<Feed>();
  let stage: HTMLElement;

  const ROWS = [
    { value: "desk", label: "Desk" },
    { value: "closet", label: "Closet" },
  ] as const;
  const MOST = 5;

  async function open(id: string) {
    if (picked) return;
    const items = things[view];
    await show(id);
    picked = { items, start: items.findIndex((item) => item._id === id) };
    lifted = id;
    history.pushState({ feed: true }, "");
  }

  /** Turns to the rack an item hangs on, so it can be found in the room. */
  async function show(id: string) {
    const at = places.closet.findIndex((spots) => spots.some((spot) => spot.item._id === id));
    if (view === "closet" && at >= 0) page = at;
    await tick();
  }

  /** Where an item is on screen in the room, with the room itself at rest. */
  async function locate(id: string): Promise<Placement | null> {
    await show(id);
    lifted = id;
    const button = stage.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`);
    const spot = [...places.desk, ...rack].find((place) => place.item._id === id);
    if (!button || !spot) return null;
    const moved = stage.style.transform;
    stage.style.transform = "";
    const box = button.getBoundingClientRect();
    stage.style.transform = moved;
    return {
      ...spot.pose,
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      perCm: box.width / Number(button.dataset.cm),
      depth: 0,
    };
  }

  /** Moves the room with the item, so both feel like one camera. */
  function follow(from: Placement, now: Placement) {
    const scale = now.perCm / from.perCm;
    stage.style.transform = `translate(${now.x - from.x * scale}px, ${now.y - from.y * scale}px) scale(${scale})`;
  }

  function done() {
    const id = lifted;
    picked = lifted = null;
    stage.style.transform = "";
    tick().then(() => stage.querySelector<HTMLElement>(`[data-item="${CSS.escape(id ?? "")}"]`)?.focus());
  }
</script>

<svelte:window onpopstate={() => feed?.leave()} />

<main class="relative h-full overflow-hidden">
  <h1 class="sr-only">My favorites</h1>
  <div bind:this={stage} class={["stage", { moving: picked }]}>
    <Room desk={places.desk} {rack} {view} {lifted} onpick={open}>
      <div class="index">
        <Accordion rows={[...ROWS]} open={view} ontoggle={(value) => (view = value as View)}>
          {#snippet panel(row)}
            {const items = $derived(things[row.value])}
            <ul>
              {#each items.slice(0, MOST) as item, i (item._id)}
                <li class="line" style:--i={i}>
                  <button onclick={() => open(item._id)}>{item.name}</button>
                </li>
              {/each}
              {#if items.length > 0}
                <li class="line all" style:--i={Math.min(items.length, MOST)}>
                  <button onclick={() => open(items[0]._id)}>Scroll through all {items.length}</button>
                </li>
              {:else if query.data}
                <li class="line">Nothing here yet</li>
              {/if}
            </ul>
          {/snippet}
        </Accordion>
      </div>
    </Room>
  </div>

  {#if view === "closet" && places.closet.length > 1}
    <button class="next" onclick={() => (page = (page + 1) % places.closet.length)}>
      Next rack, {(page % places.closet.length) + 1} of {places.closet.length}
    </button>
  {/if}
  {#if query.error}
    <p role="alert" class="next">The items couldn't load. Reload the page to try again.</p>
  {/if}
</main>

{#if picked}
  <Feed
    bind:this={feed}
    items={picked.items}
    start={picked.start}
    place={view}
    {locate}
    {follow}
    onclose={() => history.back()}
    ondone={done}
  />
{/if}

<style>
  .stage {
    position: absolute;
    inset: 0;
    transform-origin: 0 0;
  }
  .moving {
    will-change: transform;
  }
  .index {
    --size: clamp(54px, 7.2vw, 82px);
    --gutter: max(28px, env(safe-area-inset-left));
    position: absolute;
    inset: max(26px, env(safe-area-inset-top)) 0 auto 0;
    pointer-events: none;
  }
  /* The room's type makes way for the item's own. */
  .index {
    transition: opacity 260ms linear 240ms;
  }
  .moving .index {
    opacity: 0;
    transition: opacity 200ms linear;
  }
  ul {
    padding: 0 20px 16px calc(var(--gutter) + 2px);
    color: var(--color-amber);
    font-style: italic;
    font-size: clamp(24px, 2.9vw, 36px);
    font-weight: 500;
    line-height: 1.16;
    letter-spacing: -0.01em;
  }
  li button {
    pointer-events: auto;
    text-align: left;
    transition: translate 200ms var(--ease);
  }
  .all {
    margin-top: 8px;
    font-style: normal;
    font-size: clamp(19px, 1.9vw, 24px);
    color: var(--color-paper);
  }
  .all button {
    min-height: 44px;
    text-decoration: underline;
    text-decoration-thickness: 1px;
    text-underline-offset: 5px;
  }
  @media (hover: hover) {
    li button:hover {
      translate: 8px 0;
    }
  }
  /* On a phone the names run on, and leave the room for the room. */
  @media (max-aspect-ratio: 1/1) {
    ul {
      display: flex;
      flex-wrap: wrap;
      column-gap: 18px;
    }
    li button {
      min-height: 36px;
    }
    .all {
      margin-top: 0;
      width: 100%;
    }
  }
  .next {
    position: absolute;
    right: max(28px, env(safe-area-inset-right));
    bottom: max(20px, env(safe-area-inset-bottom));
    min-height: 44px;
    font-size: 22px;
    font-weight: 500;
  }
  @media (prefers-reduced-motion: reduce) {
    li button {
      transition: none;
    }
  }
</style>
