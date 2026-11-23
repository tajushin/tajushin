<script lang="ts">
  import { useTajushin, type SvelteBlockProps } from "tajushin/svelte";
  import { initialOf, isLongQuote, stars } from "../../lp/cards";
  import type { testimonialCard } from "../../lp/definitions";

  // お客様の声のカード。公開ページでは、長い声を 4 行で切り、「続きを読む」で開く（部品が持つ状態。描き直しても保つ）。
  // 編集中は切らずに全部を出す（その場で編集できるように）
  let { quote, name, role, photo, rating }: SvelteBlockProps<typeof testimonialCard> = $props();
  const tj = useTajushin();
  let expanded = $state(false);
  const long = $derived(isLongQuote(quote));
  const clamped = $derived(tj.mode === "publish" && long && !expanded);
</script>

<figure class={["lp-voice", tj.block.class]} style={tj.block.style}>
  <p class="lp-voice__stars" aria-label={`5 段階中 ${rating}`}>{stars(rating)}</p>
  <blockquote class={["lp-voice__quote", clamped && "lp-voice__quote--clamped"]} {...tj.editable("quote", "声")}>{@html quote}</blockquote>
  {#if tj.mode === "publish" && long}
    <button type="button" class="lp-voice__more" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      {expanded ? "閉じる" : "続きを読む"}
    </button>
  {/if}
  <figcaption class="lp-voice__person">
    {#if photo}
      <img class="lp-voice__photo" src={photo} alt="" />
    {:else}
      <span class="lp-voice__avatar" aria-hidden="true">{initialOf(name)}</span>
    {/if}
    <span class="lp-voice__who">
      <span class="lp-voice__name" {...tj.editable("name", "名前")}>{name}</span>
      {#if tj.mode === "edit" || role}
        <span class="lp-voice__role" {...tj.editable("role", "肩書き")}>{role}</span>
      {/if}
    </span>
  </figcaption>
</figure>
