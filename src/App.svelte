<script lang="ts">
  import AddPhoto from "./AddPhoto.svelte";
  import Showcase from "./Showcase.svelte";

  const siteUrl = import.meta.env.PROD ? location.origin : import.meta.env.VITE_CONVEX_SITE_URL;
  const readToken = () => /^#add=([0-9a-f]{64})$/.exec(location.hash)?.[1];
  let token = $state(readToken());
</script>

<svelte:window onhashchange={() => (token = readToken() ?? token)} />

{#if token}
  <AddPhoto {token} {siteUrl} />
{:else}
  <Showcase />
{/if}
