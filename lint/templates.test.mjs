import { checkComponent } from "./templates.mjs";

const messagesFor = (template, script = "") =>
  checkComponent(`<template>${template}</template>\n${script}`).map(({ message }) => message);

describe("template checks", () => {
  it.each([
    '<div class="w-4.5 bg-(--accent) after:absolute" />',
    '<div :style="{ width: `${percent}%` }" />',
    "<div @click.stop />",
    '<div aria-hidden="true" @click="close" />',
    '<button aria-label="Close" @click="close"><mdicon name="close" /></button>',
    '<button @click="save"><mdicon name="check" /> Save</button>',
    '<p v-if="isDefined(score)">{{ score }}</p>',
    '<li v-for="item in items" :key="items[0].id">{{ item }}</li>',
  ])("accepts %s", (template) => {
    expect(messagesFor(template)).toStrictEqual([]);
  });

  it.each([
    ['<div class="w-[18px]" />', "Tailwind"],
    ['<div class="ring-white/[0.12]" />', "Tailwind"],
    ['<div class="[appearance:textfield]" />', "Tailwind"],
    ["<div :class=\"{ 'active:scale-[0.98]': pressed }\" />", "Tailwind"],
    ['<div style="height: min-content" />', "inline style"],
    ['<div @click="open" />', "<button>"],
    ['<button @click="close"><mdicon name="close" /></button>', "aria-label"],
    ['<p v-if="score !== undefined" />', "isDefined"],
    ["<p v-if=\"title.trim() === ''\" />", "hasValue"],
    ['<list :type="club?.type ?? ClubType.MOVIE" />', "registry"],
    ['<input @input="(e) => set((e.target as HTMLInputElement).value)" />', "casting"],
    ["<span>×</span>", "<mdicon>"],
  ])("rejects %s", (template, expected) => {
    const messages = messagesFor(template);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain(expected);
  });

  it("rejects an arbitrary class kept in the script", () => {
    expect(messagesFor("<div />", '<script setup>const size = "h-[50px]";</script>')).toStrictEqual(
      ["use a Tailwind utility or a theme token instead of `h-[50px]`"],
    );
  });

  it("rejects a script above its template", () => {
    const problems = checkComponent(
      "<script setup>const a = 1;</script>\n<template><div /></template>",
    );

    expect(problems.map(({ message }) => message)).toStrictEqual(["put <template> above <script>"]);
  });
});
