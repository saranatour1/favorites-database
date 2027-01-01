<script lang="ts" generics="T extends { value: string; label: string }">
  import type { Snippet } from "svelte";

  let {
    rows,
    open,
    ontoggle,
    panel,
  }: { rows: T[]; open: string | null; ontoggle: (value: string) => void; panel: Snippet<[T]> } = $props();

  const id = $props.id();
</script>

<!-- Put class="line" on what should slide in one after another, with --i. -->
<div class="accordion">
  {#each rows as row (row.value)}
    <div class={["row", { open: open === row.value }]}>
      <h3>
        <button
          id="{id}-{row.value}"
          aria-expanded={open === row.value}
          aria-controls="{id}-{row.value}-panel"
          onclick={() => ontoggle(row.value)}
        >
          <span class="name">{row.label}</span>
          <span class="mark" aria-hidden="true"></span>
        </button>
      </h3>
      <div class="panel" id="{id}-{row.value}-panel" role="region" aria-labelledby="{id}-{row.value}">
        <div class="clip">{@render panel(row)}</div>
      </div>
    </div>
  {/each}
</div>

<style>
  /* --size is the type size. Every other measure follows from it. */
  .accordion {
    border-bottom: 1px solid var(--color-paper);
  }
  .row {
    border-top: 1px solid var(--color-paper);
  }
  button {
    position: relative;
    display: block;
    width: calc(var(--gutter) + var(--size) * 2.85 + 38px);
    max-width: 100%;
    height: calc(var(--size) * 1.146);
    padding-left: var(--gutter);
    text-align: left;
    user-select: none;
    pointer-events: auto;
  }
  button:focus-visible {
    outline-offset: -6px;
  }
  .name {
    display: block;
    position: relative;
    top: -0.085em;
    font-size: var(--size);
    font-weight: 500;
    line-height: 1.146;
    letter-spacing: -0.025em;
    white-space: nowrap;
    transition: translate 200ms var(--ease);
  }
  .mark {
    position: absolute;
    left: calc(var(--gutter) + var(--size) * 2.85);
    top: 50%;
    width: 24px;
    height: 24px;
    margin-top: -12px;
    transition: rotate var(--open) var(--ease);
  }
  .mark::before,
  .mark::after {
    content: "";
    position: absolute;
    left: 0;
    top: 11px;
    width: 24px;
    height: 2px;
    background: currentColor;
  }
  .mark::after {
    rotate: 90deg;
    transition: scale var(--open) var(--ease);
  }
  .open .mark {
    rotate: 180deg;
  }
  .open .mark::after {
    scale: 0 1;
  }
  @media (hover: hover) {
    .row:not(.open) button:hover .name {
      translate: 8px 0;
    }
    .row:not(.open) button:hover .mark {
      rotate: 90deg;
    }
  }

  .panel {
    display: grid;
    grid-template-rows: 0fr;
    visibility: hidden;
    transition:
      grid-template-rows var(--open) var(--ease) 33ms,
      visibility 0s calc(var(--open) + 33ms);
  }
  .open .panel {
    grid-template-rows: 1fr;
    visibility: visible;
    transition:
      grid-template-rows var(--open) var(--ease),
      visibility 0s;
  }
  .clip {
    min-height: 0;
    overflow: hidden;
  }
  .panel :global(.line) {
    translate: 0 -14px;
    opacity: 0;
    transition:
      translate 220ms var(--ease),
      opacity 160ms linear;
  }
  .open .panel :global(.line) {
    translate: 0 0;
    opacity: 1;
    transition:
      translate 320ms cubic-bezier(0.2, 0.7, 0.2, 1),
      opacity 200ms linear;
    transition-delay: calc(150ms + var(--i, 0) * 100ms);
  }
  @starting-style {
    .open .panel :global(.line) {
      translate: 0 16px;
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .panel,
    .panel :global(.line),
    .open .panel,
    .open .panel :global(.line),
    .name,
    .mark,
    .mark::after {
      transition: none;
    }
  }
</style>
