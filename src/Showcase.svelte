<script lang="ts">
  import { setupConvex, useQuery } from "convex-svelte";
  import { tick } from "svelte";
  import { api } from "../convex/_generated/api";
  import Accordion from "./Accordion.svelte";
  import Feed from "./Feed.svelte";
  import { arrange, type Item } from "./lib/layout";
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
  let picked = $state<string | null>(null);
  let latest = "";
  let room: HTMLElement;

  const ROWS = [
    { value: "desk", label: "Desk" },
    { value: "closet", label: "Closet" },
  ] as const;
  const MOST = 5;
  let all = $state(false);

  function open(id: string) {
    if (picked) return;
    picked = latest = id;
    show(id);
    history.pushState({ feed: true }, "");
  }

  /** Turns to the side of the room, and the rack, that an item is on. */
  function show(id: string) {
    const at = places.closet.findIndex((spots) => spots.some((spot) => spot.item._id === id));
    view = at < 0 ? "desk" : "closet";
    if (at >= 0) page = at;
  }

  function leave() {
    if (!picked) return;
    picked = null;
    show(latest);
  }
  function settle() {
    tick().then(() => room.querySelector<HTMLElement>(`[data-item="${CSS.escape(latest)}"]`)?.focus());
  }
</script>

<svelte:window onpopstate={leave} />

<main class="relative h-full overflow-hidden">
  <h1 class="sr-only">My favorites</h1>
  <div bind:this={room} class="room">
    <Room desk={places.desk} closet={rack} {view} near={picked} onpick={open}>
      <div class={["index", { away: picked }]} inert={!!picked}>
        <Accordion rows={[...ROWS]} open={view} ontoggle={(value) => ((view = value as View), (all = false))}>
          {#snippet panel(row)}
            {const items = $derived(things[row.value])}
            <ul class={{ every: all && items.length > MOST }}>
              {#each items.slice(0, all ? undefined : MOST) as item, i (item._id)}
                <li class="line" style:--i={i}>
                  <button onclick={() => open(item._id)}>{item.name}</button>
                </li>
              {/each}
              {#if items.length > MOST}
                <li class="line all" style:--i={all ? items.length : MOST}>
                  <button onclick={() => (all = !all)}>{all ? "Show fewer" : `All ${items.length} things`}</button>
                </li>
              {:else if query.data && !items.length}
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
  <Feed items={[...things.desk, ...things.closet]} start={picked} onmove={(id) => (latest = id)} onclose={() => history.back()} ondone={settle} />
{/if}

<style>
  .room {
    position: absolute;
    inset: 0;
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
  .index.away {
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
  .every {
    font-size: clamp(18px, 1.55vw, 22px);
    line-height: 1.3;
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
    .every {
      font-size: 20px;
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
