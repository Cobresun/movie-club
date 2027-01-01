<template>
  <ul
    class="flex flex-wrap items-center justify-center gap-5 py-4"
    aria-label="Sample Wrapped cards"
  >
    <li
      class="scene-house scene-lights bg-scene text-scene-ink flex h-80 w-48 -rotate-3 flex-col justify-between rounded-3xl p-5 text-left shadow-2xl shadow-black/60"
    >
      <WrappedProgress :seen="1" />
      <div>
        <p class="text-sm">In 2026 your club watched</p>
        <p class="font-display text-scene-accent text-7xl leading-none font-extrabold">48</p>
        <p class="text-lg font-semibold">movies</p>
      </div>
      <p class="text-xs">That’s 91 hours together.</p>
    </li>
    <li
      class="scene-rose scene-lights bg-scene text-scene-ink flex h-80 w-48 flex-col justify-between rounded-3xl p-5 text-left shadow-2xl shadow-black/60"
    >
      <WrappedProgress :seen="2" />
      <div class="flex flex-col gap-2">
        <p class="text-sm">Hot takes</p>
        <div class="rounded-lg bg-black/25 p-2">
          <p class="text-xs"><span class="font-semibold">Sam</span> loved</p>
          <p class="text-sm font-bold">The Holdovers</p>
          <p class="text-xs">Gave it 9 · others 7.5</p>
        </div>
        <div class="rounded-lg bg-black/25 p-2">
          <p class="text-xs"><span class="font-semibold">Priya</span> panned</p>
          <p class="text-sm font-bold">Dune: Part Two</p>
          <p class="text-xs">Gave it 5.5 · others 7.3</p>
        </div>
      </div>
      <p class="text-xs">Up next: who agreed</p>
    </li>
    <li
      class="scene-amber scene-lights bg-scene text-scene-ink flex h-80 w-48 rotate-3 flex-col justify-between rounded-3xl p-5 text-left shadow-2xl shadow-black/60"
    >
      <WrappedProgress :seen="3" />
      <div>
        <p class="text-sm">Most divisive</p>
        <p class="text-xl leading-tight font-bold">Dune: Part Two</p>
        <p class="mt-2 text-sm">Scores ranged from</p>
        <p class="font-display text-scene-accent text-5xl font-extrabold">5.5–8</p>
      </div>
      <p class="text-xs">Up next: top picks</p>
    </li>
  </ul>
</template>

<script setup lang="ts">
import WrappedProgress from "./LandingWrappedProgress.vue";
</script>
