<script lang="ts">
  // 特長カードのアイコン（線で描く。色は currentColor）
  let { name, class: className }: { name: string; class?: string } = $props();
</script>

<svg
  class={className}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.8"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === "bolt"}
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  {:else if name === "shield"}
    <path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6zM9 12l2 2 4-4" />
  {:else if name === "users"}
    <g>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 5.5a3 3 0 0 1 0 5.6M18 14.5c1.8.8 3 2.9 3 5.5" />
    </g>
  {:else}
    <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
  {/if}
</svg>
