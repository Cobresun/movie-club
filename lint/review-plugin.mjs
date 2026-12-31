// Rules for the corrections review keeps sending back (CLAUDE.md, "What review
// sends back"). Each message says what to write instead, because the main
// reader is an agent fixing its own diff. A rule lands here only together with
// the fixes that leave the codebase free of its violations.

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

const EQUALITY_OPERATORS = new Set(["===", "!==", "==", "!="]);

const RAW_STATEMENT = /^\s*(SELECT|INSERT|UPSERT|UPDATE|DELETE|WITH|CREATE|ALTER|DROP)\b/i;

const BUILDERLESS_STATEMENT =
  /^\s*((CREATE|DROP)\s+DATABASE\b|CREATE\s+(UNIQUE\s+)?INDEX\b.*\bSTORING\s*\()/is;

const SELECTOR_METHODS = new Set([
  "querySelector",
  "querySelectorAll",
  "getElementsByClassName",
  "getElementsByTagName",
  "getElementById",
  "closest",
]);

const MOCK_METHODS = new Set(["mock", "doMock"]);

// Libraries jsdom can't run, each with a shared stand-in in src/mocks/.
const MOCKABLE_MODULES = new Set(["ag-charts-vue3", "modern-screenshot"]);

const BODY_READERS = new Set(["json", "text", "formData"]);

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

  "presence-check": {
    description: "Hand-written presence or type check where lib/checks has a helper",
    create(_context, report) {
      const isUndefined = (node) => isIdentifier(node, "undefined");
      const isNull = (node) => node.type === "Literal" && node.raw === "null";
      const isTypeof = (node) => node.type === "UnaryExpression" && node.operator === "typeof";
      const TYPEOF_HELPERS = { string: "isString", object: "isRecord" };
      return {
        BinaryExpression(node) {
          if (!EQUALITY_OPERATORS.has(node.operator)) return;
          const sides = [unwrap(node.left), unwrap(node.right)];
          if (sides.some((side) => isUndefined(side) || isNull(side))) {
            report(node, "Use isDefined() from lib/checks/checks.ts.");
          } else if (sides.some((side) => isStringLiteral(side) && side.value === "")) {
            report(node, "Use hasValue() from lib/checks/checks.ts.");
          } else if (sides.some(isTypeof)) {
            // `typeof window === "undefined"` asks whether a global exists, which no helper can.
            const literal = sides.find(isStringLiteral);
            const helper = literal && TYPEOF_HELPERS[literal.value];
            if (helper) report(node, `Use ${helper}() from lib/checks/checks.ts.`);
          }
        },
      };
    },
  },

  "no-type-branch": {
    description: "Branching on a club or work type outside its registry",
    create(_context, report) {
      const isTypeMember = (node) => {
        const member = unwrap(node);
        return (
          member.type === "MemberExpression" &&
          (isIdentifier(member.object, "ClubType") || isIdentifier(member.object, "WorkType"))
        );
      };
      const message =
        "Don't branch on a club or work type. Read a registry entry: CLUB_TYPE_CONFIG or a feature's Record<ClubType, …> in src/, the MediaProvider in netlify/ (code-quality.md).";
      return {
        BinaryExpression(node) {
          if (!EQUALITY_OPERATORS.has(node.operator)) return;
          if (isTypeMember(node.left) || isTypeMember(node.right)) report(node, message);
        },
        SwitchCase(node) {
          if (node.test && isTypeMember(node.test)) report(node, message);
        },
        LogicalExpression(node) {
          if (node.operator !== "&&" && isTypeMember(node.right)) {
            report(
              node,
              "Don't default to a club type. Wait for the club to load, then look its type up (code-quality.md).",
            );
          }
        },
      };
    },
  },

  "no-raw-sql": {
    description: "Raw SQL statement the Kysely builder can express",
    create(_context, report) {
      return {
        TaggedTemplateExpression(node) {
          if (!isIdentifier(node.tag, "sql")) return;
          const text = node.quasi.quasis.map((quasi) => quasi.value.raw).join("?");
          if (RAW_STATEMENT.test(text) && !BUILDERLESS_STATEMENT.test(text)) {
            report(
              node,
              "Write this with the Kysely builder. Raw sql is for DDL the builder can't express and typed scalar fragments (database.md).",
            );
          }
        },
      };
    },
  },

  "test-user-queries": {
    description: "Finding or asserting on an element by something a user can't perceive",
    create(_context, report) {
      const message =
        "Query and assert the way a user perceives the page: getByRole, getByLabelText, getByText. If that can't find it, give the component a role or an accessible name (testing.md).";
      return {
        CallExpression(node) {
          const name = calleeName(node);
          if (name === undefined) return;
          const [first] = node.arguments;
          if (
            SELECTOR_METHODS.has(name) ||
            /By(Title|TestId)$/.test(name) ||
            name === "toHaveClass" ||
            name === "toHaveStyle" ||
            (name === "toHaveAttribute" &&
              first !== undefined &&
              isStringLiteral(first) &&
              (first.value === "class" || first.value === "style"))
          ) {
            report(node, message);
          }
        },
        MemberExpression(node) {
          const name = propertyName(node);
          if (name === "className" || name === "classList") report(node, message);
        },
      };
    },
  },

  "test-no-module-mock": {
    description: "vi.mock() of a module the test should exercise or answer over the network",
    create(_context, report) {
      return {
        CallExpression(node) {
          const callee = unwrap(node.callee);
          if (callee.type !== "MemberExpression" || !isIdentifier(callee.object, "vi")) return;
          if (!MOCK_METHODS.has(propertyName(callee))) return;
          const [first] = node.arguments;
          if (first === undefined) return;
          const specifier = first.type === "ImportExpression" ? first.source : first;
          if (isStringLiteral(specifier) && MOCKABLE_MODULES.has(specifier.value)) return;
          report(
            node,
            "Mock at the network with MSW, not between modules. A missing browser API or global belongs in src/tests/ (testing.md).",
          );
        },
      };
    },
  },

  "test-no-request-capture": {
    description: "Capturing an outgoing request's body to assert on it",
    create(_context, report) {
      return {
        AssignmentExpression(node) {
          if (node.left.type !== "Identifier" || node.right.type !== "AwaitExpression") return;
          const call = unwrap(node.right.argument);
          if (call.type !== "CallExpression" || !BODY_READERS.has(calleeName(call))) return;
          const callee = unwrap(call.callee);
          if (callee.type === "MemberExpression" && isIdentifier(callee.object, "request")) {
            report(
              node,
              "Assert on the result, not the request: answer with a stateful fake (src/mocks/) and check what is on screen or returned (testing.md).",
            );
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
