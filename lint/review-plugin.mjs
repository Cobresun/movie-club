// Rules for the corrections review keeps sending back (CLAUDE.md, "What review
// sends back"). Each message says what to write instead, because the main
// reader is an agent fixing its own diff. A rule lands here only together with
// the fixes that leave the codebase free of its violations.

import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const JOIN_METHODS = new Set([
  "innerJoin",
  "leftJoin",
  "rightJoin",
  "fullJoin",
  "crossJoin",
  "innerJoinLateral",
  "leftJoinLateral",
  "crossJoinLateral",
]);

function unwrap(node) {
  let current = node;
  while (
    current.type === "ChainExpression" ||
    current.type === "TSNonNullExpression" ||
    current.type === "ParenthesizedExpression"
  ) {
    current = current.expression;
  }
  return current;
}

function propertyName(member) {
  if (member.type !== "MemberExpression") return undefined;
  if (!member.computed && member.property.type === "Identifier") return member.property.name;
  if (member.property.type === "Literal" && typeof member.property.value === "string") {
    return member.property.value;
  }
  return undefined;
}

function calleeName(call) {
  const callee = unwrap(call.callee);
  if (callee.type === "Identifier") return callee.name;
  return propertyName(callee);
}

function isIdentifier(node, name) {
  const inner = unwrap(node);
  return inner.type === "Identifier" && inner.name === name;
}

function isStringLiteral(node) {
  return node.type === "Literal" && typeof node.value === "string";
}

const rules = {
  "test-env-stubs": {
    description: "vi.unstubAllEnvs() used to fake a missing secret",
    create(_context, report) {
      const inCleanupHook = (node) => {
        for (let parent = node.parent; parent; parent = parent.parent) {
          if (parent.type === "CallExpression" && calleeName(parent) === "afterEach") return true;
        }
        return false;
      };
      return {
        CallExpression(node) {
          const callee = unwrap(node.callee);
          if (
            callee.type === "MemberExpression" &&
            isIdentifier(callee.object, "vi") &&
            propertyName(callee) === "unstubAllEnvs" &&
            !inCleanupHook(node)
          ) {
            report(
              node,
              'Fake a missing secret with vi.stubEnv(KEY, ""): vi.unstubAllEnvs() restores the real environment, which Netlify populates. Keep unstubAllEnvs in afterEach.',
            );
          }
        },
      };
    },
  },

  "test-no-clipboard-spy": {
    description: "Spying on or replacing navigator.clipboard in a test",
    create(context, report) {
      const message =
        "Read the clipboard instead of spying on it: `await navigator.clipboard.readText()` (render() installs a working clipboard).";
      const mentionsClipboard = (node) => /\bclipboard\b/.test(context.sourceCode.getText(node));
      return {
        CallExpression(node) {
          const callee = unwrap(node.callee);
          const name = calleeName(node);
          const [first, second] = node.arguments;
          if (
            name === "spyOn" &&
            callee.type === "MemberExpression" &&
            first !== undefined &&
            mentionsClipboard(first)
          ) {
            report(node, message);
          } else if (
            name === "defineProperty" &&
            first !== undefined &&
            isIdentifier(first, "navigator") &&
            second !== undefined &&
            isStringLiteral(second) &&
            second.value === "clipboard"
          ) {
            report(node, message);
          }
        },
        AssignmentExpression(node) {
          if (/^navigator\.clipboard\b/.test(context.sourceCode.getText(node.left))) {
            report(node, message);
          }
        },
      };
    },
  },

  "select-all-after-join": {
    description: "Bare selectAll() in a Kysely chain that joins",
    create(_context, report) {
      // Method names along a fluent chain, both below and above `node`.
      const chainMethods = (call) => {
        const names = [];
        let below = unwrap(call.callee);
        while (below.type === "MemberExpression") {
          const object = unwrap(below.object);
          if (object.type !== "CallExpression") break;
          const name = calleeName(object);
          if (name !== undefined) names.push(name);
          below = unwrap(object.callee);
        }
        let above = call;
        while (
          above.parent?.type === "MemberExpression" &&
          above.parent.object === above &&
          above.parent.parent?.type === "CallExpression" &&
          above.parent.parent.callee === above.parent
        ) {
          above = above.parent.parent;
          const name = calleeName(above);
          if (name !== undefined) names.push(name);
        }
        return names;
      };
      return {
        CallExpression(node) {
          if (calleeName(node) !== "selectAll" || node.arguments.length > 0) return;
          if (unwrap(node.callee).type !== "MemberExpression") return;
          if (chainMethods(node).some((name) => JOIN_METHODS.has(name))) {
            report(
              unwrap(node.callee).property,
              'Name the table: selectAll("<table>") after a join, or joined columns silently shadow base-table columns of the same name.',
            );
          }
        },
      };
    },
  },
};

// Each rule reports through `context.report`; `report(node, message)` keeps the
// rule bodies short.
function rule(description, create) {
  return {
    meta: { type: "problem", docs: { description }, schema: [] },
    create(context) {
      return create(context, (node, message) => {
        context.report({ node, message });
      });
    },
  };
}

export default {
  meta: { name: "review" },
  rules: Object.fromEntries(
    Object.entries(rules).map(([name, { description, create }]) => [
      name,
      rule(description, create),
    ]),
  ),
};
