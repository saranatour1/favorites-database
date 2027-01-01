<script lang="ts">
  import { setupConvex, useQuery } from "convex-svelte";
  import { api } from "../convex/_generated/api";
  import CloseUp from "./CloseUp.svelte";
  import { arrange, type Item } from "./lib/layout";
  import Room, { type View } from "./Room.svelte";

  setupConvex(import.meta.env.VITE_CONVEX_URL);
  const query = useQuery(api.items.listPublic, {});
  const items = $derived<Item[]>(query.data ?? []);

  let view = $state<View>("room");
  let page = $state(0);
  let held = $state<Item | null>(null);
  let cameFrom: HTMLElement | null = null;
  const pages = $derived(arrange(items).closet.length);

  function pick(item: Item, from: HTMLElement) {
    cameFrom = from;
    held = item;
  }
  function putBack() {
    held = null;
    cameFrom?.focus();
  }
  function key(event: KeyboardEvent) {
    if (event.key === "Escape" && !held) view = "room";
  }

  const button = "min-h-12 rounded-md px-5 font-semibold";
</script>

<svelte:window onkeydown={key} />

<main class="relative h-full">
  <h1 class="sr-only">My favorites</h1>
  <Room {items} {view} {page} go={(next) => (view = next)} onpick={pick} />

  <nav
    aria-label="Room"
    class="absolute inset-x-0 bottom-0 flex flex-wrap justify-center gap-2 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
  >
    {#if view === "room"}
      <button class="{button} bg-teal text-paper" onclick={() => (view = "closet")}>Open the closet</button>
      <button class="{button} bg-paper text-ink" onclick={() => (view = "desk")}>Look at the desk</button>
    {:else}
      <button class="{button} bg-teal text-paper" onclick={() => (view = "room")}>
        {view === "closet" ? "Close the closet" : "Step back"}
      </button>
      {#if view === "closet" && pages > 1}
        <button class="{button} bg-paper text-ink" onclick={() => (page = (page + 1) % pages)}>
          Next rack, {(page % pages) + 1} of {pages}
        </button>
      {/if}
    {/if}
  </nav>

  {#if query.error}
    <p role="alert" class="absolute inset-x-4 top-4 mx-auto max-w-sm rounded-md bg-paper p-4 text-center">
      The items couldn't load. Reload the page to try again.
    </p>
  {:else if query.data?.length === 0}
    <p class="absolute inset-x-4 top-4 mx-auto max-w-sm rounded-md bg-paper p-4 text-center">
      Nothing here yet. Things will show up as soon as they're published.
    </p>
  {/if}
</main>

{#if held}
  <CloseUp item={held} onclose={putBack} />
{/if}
