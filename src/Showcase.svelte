<script lang="ts">
  import { setupConvex, useQuery } from "convex-svelte";
  import { api } from "../convex/_generated/api";
  import { arrange, type Item } from "./lib/layout";
  import Room from "./Room.svelte";

  setupConvex(import.meta.env.VITE_CONVEX_URL);
  const query = useQuery(api.items.listPublic, {});
  const places = $derived(arrange((query.data ?? []) as Item[]));
</script>

<main class="relative h-full overflow-hidden">
  <Room desk={places.desk} racks={places.closet} />
  {#if query.error}
    <p role="alert">The items couldn't load. Reload the page to try again.</p>
  {/if}
</main>

<style>
  p {
    position: absolute;
    right: 28px;
    bottom: 20px;
    font-size: 22px;
  }
</style>
