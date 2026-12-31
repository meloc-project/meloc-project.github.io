"use strict";

// Fields whose value is a text for people, not a formula.
const PLAIN_FIELDS = new Set(["doctype", "name", "display-name", "intention", "version"]);

// Fields that hold elements by their name. The names have no color, like in a formula.
const NAMED_FIELDS = new Set([
  "inputs",
  "static",
  "derived",
  "selects",
  "structures",
  "properties",
  "results",
  "display-names",
  "expected-derived",
]);

const FORMULA = new RegExp(
  [
    /(?<text>"(?:\\.|[^"\\])*"?)/,
    /(?<number>(?<![\w.-])-?\d+(?:\.(?:\d+(?:\(\d+\))?|\(\d+\)))?)/,
    /(?<word>\b(?<![.-])(?:accumulated|and|else|if|it|no|none|not|or|outer-it|some|then|yes)\b(?![-:]))/,
    /(?<member>(?<=\.)[a-z][a-z0-9-]*)/,
    /(?<name>[a-z][a-z0-9-]*)/,
  ]
    .map((part) => part.source)
    .join("|"),
  "g",
);

/** Splits a formula into [kind, text] pairs; an empty kind has no color. */
function formulaTokens(source) {
  const tokens = [];
  let end = 0;
  for (const match of source.matchAll(FORMULA)) {
    if (match.index > end) tokens.push(["", source.slice(end, match.index)]);
    const kind = Object.keys(match.groups).find((key) => match.groups[key] !== undefined);
    if (kind === "text") tokens.push(...textTokens(match[0]));
    else tokens.push([kind === "name" ? "" : kind, match[0]]);
    end = match.index + match[0].length;
  }
  if (end < source.length) tokens.push(["", source.slice(end)]);
  return tokens;
}

/** A text literal, with the formulas between its braces. */
function textTokens(literal) {
  return literal
    .split(/((?<!\\)\{(?:\\.|[^}\\])*\})/)
    .filter(Boolean)
    .map((part, index, parts) => {
      const isFormula = part.startsWith("{") && part.endsWith("}") && parts.length > 1;
      return [isFormula ? "member" : "text", part];
    });
}

/** Splits a module into [kind, text] pairs that joined are the same module. */
function moduleTokens(source) {
  const tokens = [];
  const parents = []; // the keys that contain the current line
  let isPlain = false; // whether the lines with `>` belong to a plain field
  source.split("\n").forEach((line, index) => {
    if (index > 0) tokens.push(["", "\n"]);
    const [, indent, rest] = line.match(/^(\s*)(.*)$/s);
    tokens.push(["", indent]);
    if (rest.startsWith("#")) return tokens.push(["mark", rest]);
    if (!rest) return;
    while (parents.length && parents.at(-1).indent >= indent.length) parents.pop();

    const marked = rest.match(/^([->])( .*)?$/s);
    if (marked) {
      const [, mark, value = ""] = marked;
      tokens.push(["mark", mark]);
      tokens.push(...(mark === ">" && !isPlain ? formulaTokens(value) : [["", value]]));
      return;
    }
    const field = rest.match(/^([^:]+?)(:)( .*)?$/s);
    if (!field) return tokens.push(["", rest]);
    const [, key, colon, value = ""] = field;
    const parent = parents.at(-1);
    const isName = parent !== undefined && !parent.isName && NAMED_FIELDS.has(parent.key);
    parents.push({ indent: indent.length, key, isName });
    isPlain = isName ? parent.key === "display-names" : PLAIN_FIELDS.has(key);
    tokens.push([isName ? "" : "key", key], ["mark", colon]);
    if (key === "type" && !isName) tokens.push(["type", value]);
    else tokens.push(...(isPlain ? [["", value]] : formulaTokens(value)));
  });
  return tokens;
}

/** Shows a module with colors inside an element. */
function highlight(element, source) {
  element.replaceChildren(
    ...moduleTokens(source).map(([kind, text]) => {
      if (!kind) return text;
      const span = document.createElement("span");
      span.className = `token-${kind}`;
      span.textContent = text;
      return span;
    }),
    // the last line needs something in it to have height
    "\n",
  );
}
