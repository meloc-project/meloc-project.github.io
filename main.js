"use strict";

// Their documents are in the folder `modules`.
const EXAMPLES = ["order-total", "hello", "budget-calculator", "customer-discount"];

let compiled;
let meloc;

async function start() {
  const response = await fetch("meloc.wasm");
  if (!response.ok) throw new Error(`meloc.wasm: ${response.status}`);
  compiled = await WebAssembly.compile(await response.arrayBuffer());
  meloc = (await WebAssembly.instantiate(compiled)).exports;
}

/** Executes a module with the inputs written as Meloc expressions. */
function run(source, inputs) {
  const parts = [source, ...Object.entries(inputs).flat()];
  const request = new TextEncoder().encode(
    parts.map((part) => part.replaceAll("\0", "")).join("\0"),
  );
  const start = meloc.reserve(request.length);
  new Uint8Array(meloc.memory.buffer, start, request.length).set(request);
  const answer = meloc.run(start, request.length);
  const length = new DataView(meloc.memory.buffer).getUint32(answer, true);
  const text = new TextDecoder().decode(
    new Uint8Array(meloc.memory.buffer, answer + 4, length),
  );
  meloc.release(answer, length + 4);
  return JSON.parse(text);
}

const plainType = (input) => input.type.replace(/\?$/, "");

// `1,125` and `1.125` are a thousand and something for some people, and one and
// something for others. `0,125` can only have decimals.
const DOUBTFUL_NUMBER = /^-?[1-9]\d{0,2}[.,]\d{3}$/;

/** People may write zeros at the beginning, but they are not valid in Meloc. */
function withoutZeros(value) {
  return value.trim().replace(/^(-?)0+(?=\d)/, "$1");
}

/** Reads a number of the calculator, which also admits a decimal comma. */
function plainNumber(value) {
  const number = withoutZeros(value);
  // with a comma it is not valid in Meloc, so there is no result until it is clear
  if (DOUBTFUL_NUMBER.test(number)) return number.replace(".", ",");
  return /^-?\d+,\d+$/.test(number) ? number.replace(",", ".") : number;
}

/** What to write instead of a value that is not a number. */
function numberProblem(value) {
  const number = withoutZeros(value);
  if (DOUBTFUL_NUMBER.test(number)) {
    return `Is it ${number.replace(/[.,]/, "")} or ${number}0? Write it in one of these ways.`;
  }
  return "Write a number, such as 99.5 or 99,5, without separating the thousands.";
}

/** Texts are written without quotes in the form, and the rest as in Meloc. */
function expression(input, value) {
  if (plainType(input) !== "text") return value.trim();
  const escaped = value.replace(/[\\"{}]/g, "\\$&").replaceAll("\n", "\\n");
  return `"${escaped}"`;
}

/** Reads a module of this server, so that its links always use its last version. */
async function readModule(name) {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error("The name of the module is not valid.");
  const response = await fetch(`modules/${name}.meloc`, { cache: "no-cache" });
  // this server answers with its home page when a file does not exist
  const isPage = response.headers.get("Content-Type")?.startsWith("text/html");
  if (!response.ok || isPage) throw new Error(`There is no module '${name}'.`);
  return response.text();
}

async function through(bytes, stream) {
  return new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer();
}

/** Writes a module as text that fits in a link. */
async function pack(source) {
  const bytes = new Uint8Array(await through(source, new CompressionStream("deflate-raw")));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function unpack(text) {
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(
      await through(bytes, new DecompressionStream("deflate-raw")),
    );
  } catch {
    throw new Error("The link is not complete.");
  }
}

/** Says which value a rule needs, without the name of the rule. */
function ruleProblem(message) {
  const [, rule, limit] = message.match(/but '([a-z-]+)' is (.+)$/) ?? [];
  switch (rule) {
    case "min-value":
      return `The lowest value is ${limit}.`;
    case "max-value":
      return `The highest value is ${limit}.`;
    case "is-integer":
      return "Write a number without decimals.";
    default:
      return message;
  }
}

/** Turns a safe name into words: `customer-discount` is "Customer discount". */
function words(name) {
  const text = name.replaceAll("-", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// The calculator of a module is `#app=name`, or `#code=...` with the module inside.
// What follows `#` is never sent to the server.
const LINK = location.hash.match(/^#(app|code)=(.+)$/);
addEventListener("hashchange", () => location.reload());

document.addEventListener("alpine:init", () => {
  Alpine.data("playground", () => ({
    examples: EXAMPLES,
    example: "order-total",
    isApp: LINK !== null,
    isReady: false,
    source: "",
    original: "",
    link: "",
    values: {},
    inputs: [],
    module: null,
    output: null,
    error: null,
    answer: {},

    async init() {
      try {
        await start();
        this.$watch("source", () => this.updateLink());
        if (this.isApp) {
          const [, kind, value] = LINK;
          this.source = await (kind === "app" ? readModule : unpack)(value);
          this.execute();
          document.title = this.title;
        } else {
          await this.load();
        }
      } catch (err) {
        this.error = `The page could not be loaded. ${err.message}`;
      }
      this.isReady = true;
    },

    async load() {
      const example = this.example;
      const source = await readModule(example);
      if (example !== this.example) return;
      this.original = source;
      this.source = source;
      this.values = {};
      this.inputs = [];
      this.execute();
      this.updateLink();
    },

    /** The link of an edited module has the module inside. */
    async updateLink() {
      const source = this.source;
      const link =
        source === this.original ? `#app=${this.example}` : `#code=${await pack(source)}`;
      if (source === this.source) this.link = link;
    },

    get title() {
      if (!this.module) return "Calculator";
      const { name, label } = this.module;
      return label === name ? words(name) : label;
    },

    labelOf({ name, label }) {
      return this.isApp && label === name ? words(name) : label;
    },

    /** What is wrong with the value of an input, for who only sees the calculator. */
    problemOf(input) {
      const error = this.errors.find(({ place }) => place === `input '${input.name}'`);
      if (!this.isApp || !error || error.code === "input/missing") return "";
      const { code, message } = error;
      if (code === "value/rule-not-met") return ruleProblem(message);
      if (plainType(input) === "number") return numberProblem(this.values[input.name]);
      return message;
    },

    /** The errors of the last execution, which are several only in the inputs. */
    get errors() {
      return this.answer.errors ?? [];
    },

    /** Whether the calculator only waits for correct values. */
    get isWaiting() {
      const { code, place } = this.errors[0] ?? {};
      // not the errors of the module, such as an input without a type
      return /^(input|value)\//.test(code) && /^input '[^']*'$/.test(place);
    },

    get canBreak() {
      return this.source.includes("if subtotal > 100");
    },

    breakRule() {
      this.source = this.source.replace("if subtotal > 100", "if subtotal >= 100");
      this.execute();
      // shows what has changed, but without opening the keyboard of a phone
      if (matchMedia("(pointer: fine)").matches) {
        this.$nextTick(() => {
          const change = this.source.indexOf(">= 100");
          this.$refs.source.focus();
          this.$refs.source.setSelectionRange(change, change + 2);
        });
      }
    },

    execute() {
      if (!meloc) return;
      try {
        let answer = run(this.source, this.provided());
        if (answer.inputs && JSON.stringify(answer.inputs) !== JSON.stringify(this.inputs)) {
          this.inputs = answer.inputs;
          // The first test gives something to see without having to write anything.
          // Who only sees the calculator could take its values for their own.
          const example = this.isApp ? {} : answer.example;
          for (const { name } of this.inputs) this.values[name] ??= example[name] ?? "";
          answer = run(this.source, this.provided());
        }
        this.answer = answer;
        this.module = answer.module ?? null;
        this.output = answer.output;
        this.error = answer.error ?? null;
      } catch (err) {
        // the memory of the interpreter cannot be trusted after a failure
        meloc = new WebAssembly.Instance(compiled).exports;
        this.answer = {};
        this.error = `The interpreter failed. This is a bug in Meloc: ${err.message}`;
      }
    },

    /** The inputs of the module that have a value; an empty field is omitted. */
    provided() {
      return Object.fromEntries(
        this.inputs
          .filter(({ name }) => this.values[name]?.trim())
          .map((input) => {
            const value = this.values[input.name];
            const isNumber = this.isApp && plainType(input) === "number";
            return [input.name, isNumber ? plainNumber(value) : expression(input, value)];
          }),
      );
    },

    choices(input) {
      if (plainType(input) === "assertion") {
        return ["yes", "no"].map((value) => ({ value, label: value }));
      }
      return input.options;
    },

    hint(input) {
      const type = plainType(input);
      if (type === "text") return "";
      if (type === "number") return "0";
      return type.startsWith("list(") ? "list(…)" : `${type}(…)`;
    },
  }));
});
