// The corrections review keeps sending back (CLAUDE.md, "What review sends
// back") that live in a component's <template>, which oxlint does not read.
// `npm run lint` runs it over every .vue file under src/.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "vue/compiler-sfc";

const ELEMENT = 1;
const TEXT = 2;
const INTERPOLATION = 5;
const ATTRIBUTE = 6;
const DIRECTIVE = 7;

const NATIVE_CONTROLS = new Set(["button", "a", "input", "select", "textarea", "label", "summary"]);

// `w-[18px]`, `active:scale-[0.98]`, `ring-white/[0.12]` and `[appearance:textfield]`.
const ARBITRARY_CLASS = /(?<![\w\])$.?])(?:[\w:!/-]+[-/]\[[^\]\s]+\]|\[[a-z-]+:[^\]\s]+\])/g;

const EXPRESSION_CHECKS = [
  [
    /[!=]==?\s*(undefined|null)\b|\b(undefined|null)\s*[!=]==?/,
    "use isDefined() from lib/checks/checks.ts",
  ],
  [/[!=]==?\s*(''|"")/, "use hasValue() from lib/checks/checks.ts"],
  [
    /[!=]==?\s*(ClubType|WorkType)\.|(\?\?|\|\|)\s*(ClubType|WorkType)\./,
    "read a club-type registry entry instead of branching on the type",
  ],
  [/\bas\s+(?!const\b)[A-Z{]\w*/, "narrow instead of casting"],
];

const SYMBOL_ICONS = /[▶◀▲▼◂▸×✕✖✗✓✔★☆⋮]/u;

function visit(node, check) {
  check(node);
  for (const child of node.children ?? []) visit(child, check);
}

function hasProp(element, name) {
  return element.props.some(
    (prop) =>
      (prop.type === ATTRIBUTE && prop.name === name) ||
      (prop.type === DIRECTIVE && prop.name === "bind" && prop.arg?.content === name),
  );
}

// A listener with no handler only stops propagation; it isn't an action. An
// aria-hidden element (a backdrop) duplicates one a real control offers.
function actsOnClick(element) {
  return (
    !element.props.some(
      (prop) =>
        prop.type === ATTRIBUTE && prop.name === "aria-hidden" && prop.value?.content === "true",
    ) &&
    element.props.some(
      (prop) =>
        prop.type === DIRECTIVE &&
        prop.name === "on" &&
        prop.arg?.content === "click" &&
        prop.exp !== undefined &&
        prop.exp.loc.source.trim().length > 0,
    )
  );
}

// An icon renders no text, so a control holding nothing else has no name.
function isIconOnly(element) {
  const content = element.children.filter(
    (child) => child.type === ELEMENT || child.type === INTERPOLATION || child.type === TEXT,
  );
  return (
    content.length > 0 &&
    content.every(
      (child) =>
        (child.type === ELEMENT && child.tag === "mdicon") ||
        (child.type === TEXT && child.content.trim().length === 0),
    )
  );
}

/** What is wrong with one component, as `{ line, message }` in reading order. */
export function checkComponent(source, filename = "component.vue") {
  const { descriptor } = parse(source, { filename });
  const problems = [];
  const report = (line, message) => problems.push({ line, message });
  const { template, script, scriptSetup } = descriptor;
  if (!template) return problems;

  const firstScript = [script, scriptSetup]
    .filter(Boolean)
    .toSorted((a, b) => a.loc.start.offset - b.loc.start.offset)[0];
  if (firstScript && firstScript.loc.start.offset < template.loc.start.offset) {
    report(firstScript.loc.start.line, "put <template> above <script>");
  }

  const checkClasses = (text, line) => {
    for (const [name] of text.matchAll(ARBITRARY_CLASS)) {
      report(line, `use a Tailwind utility or a theme token instead of \`${name}\``);
    }
  };
  // Class names also live in a script's string literals.
  for (const block of [script, scriptSetup].filter(Boolean)) {
    for (const [index, line] of block.content.split("\n").entries()) {
      for (const [literal] of line.matchAll(/"[^"]*"|'[^']*'|`[^`]*`/g)) {
        checkClasses(literal, block.loc.start.line + index);
      }
    }
  }

  const checkExpression = (text, line) => {
    for (const [pattern, message] of EXPRESSION_CHECKS) {
      if (pattern.test(text)) report(line, message);
    }
  };

  visit(template.ast, (node) => {
    const { line } = node.loc.start;
    if (node.type === TEXT && SYMBOL_ICONS.test(node.content)) {
      report(line, "use <mdicon> instead of a character drawn as an icon");
    }
    if (node.type === INTERPOLATION) checkExpression(node.content.loc.source, line);
    if (node.type !== ELEMENT) return;

    for (const prop of node.props) {
      const propLine = prop.loc.start.line;
      if (prop.type === ATTRIBUTE) {
        if (prop.name === "style") {
          report(propLine, "use Tailwind utilities instead of a fixed inline style");
        }
        if (/class$/i.test(prop.name)) checkClasses(prop.value?.content ?? "", propLine);
      }
      if (prop.type === DIRECTIVE && prop.exp) {
        checkExpression(prop.exp.loc.source, propLine);
        if (/class$/i.test(prop.arg?.content ?? "")) checkClasses(prop.exp.loc.source, propLine);
      }
    }

    const isNative = /^[a-z][a-z0-9]*$/.test(node.tag);
    if (isNative && !NATIVE_CONTROLS.has(node.tag) && actsOnClick(node) && !hasProp(node, "role")) {
      report(line, `use a <button> instead of a click handler on <${node.tag}>`);
    }
    if (
      (node.tag === "button" || node.tag === "v-btn") &&
      isIconOnly(node) &&
      !hasProp(node, "aria-label") &&
      !hasProp(node, "aria-labelledby")
    ) {
      report(line, "give an icon-only control an aria-label");
    }
  });
  return problems.toSorted((a, b) => a.line - b.line);
}

function main() {
  const root = "src";
  const files = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith(".vue"))
    .map((file) => join(root, file))
    .toSorted();
  let count = 0;
  for (const file of files) {
    for (const { line, message } of checkComponent(readFileSync(file, "utf8"), file)) {
      console.error(`${file}:${line}: ${message}`);
      count += 1;
    }
  }
  if (count > 0) {
    console.error(
      `\n${count} problem(s) in templates. See .claude/rules/frontend-architecture.md.`,
    );
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
