// Which strings in a source file are words a person reads, found by parsing it (acorn): the same rule for the build,
// which wraps them for translation (web/build.mjs), and for the catalogue (scripts/i18n-extract.mjs).
// Left alone: object keys, import paths, comparisons ("x === 'Tasks'"), switch cases, computed member names, tagged
// templates - anything the code uses as a value rather than shows. A template literal becomes its pattern:
// `${n} open` -> "{0} open", translated with its parts kept.
import * as acorn from "acorn";
import { isWords } from "./i18n-words.mjs";

const SKIP_CALLS = new Set(["querySelector", "querySelectorAll", "closest", "matches", "getAttribute", "setAttribute", "removeAttribute",
  "addEventListener", "removeEventListener", "getItem", "setItem", "removeItem", "setSetting", "getPropertyValue", "setProperty",
  "add", "remove", "toggle", "contains", "has", "get", "set", "delete", "emit", "on", "off", "call", "invoke", "require", "import",
  "createElement", "fetch", "trace", "log", "warn", "error", "info", "debug", "startsWith", "endsWith", "includes", "indexOf", "split", "replace"]);

// values of these properties are names the code works with, not words shown: a key binding, a font, an icon...
const SKIP_PROPS = new Set(["key", "keys", "font", "fontFamily", "family", "icon", "id", "kind", "type", "mode", "value", "class", "className", "lang", "code", "role", "view", "tag", "event", "status", "priority", "trigger", "op", "by", "owner", "unit", "format", "align", "cursor", "layout", "look", "style", "theme", "accent", "shape", "sort", "order", "action", "method", "cmd", "command", "engine", "provider", "model", "voice", "locale", "lang", "slug", "ext", "mime"]);

function walk(node, parent, visit, up) {
  if (!node || typeof node.type !== "string") return;
  visit(node, parent, up);
  const next = [node, ...up];
  for (const k in node) {
    if (k === "type" || k === "start" || k === "end" || k === "loc") continue;
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) { if (c && typeof c.type === "string") walk(c, node, visit, next); }
    else if (v && typeof v.type === "string") walk(v, node, visit, next);
  }
}

const PATHISH = /folder|dir|path|file|url|href|src/i;
const propName = (p) => (p.key.type === "Identifier" ? p.key.name : String(p.key.value));
/** A list the code looks things up in - ["Shift", "Alt"].includes(e.key), new Set([...]) - is names, not words. */
function lookupList(arr, above) {
  if (!above) return false;
  if (above.type === "MemberExpression" && above.object === arr) return true;
  if (above.type === "NewExpression" && /^(Set|Map)$/.test(calleeName(above.callee))) return true;
  return false;
}

/** Whether a default ends in a text people read: straight in a label, or as small words inside a sentence. */
function shownDefault(n, above) {
  const a = above.find((x) => x.type !== "ConditionalExpression" && x.type !== "BinaryExpression");
  if (!a) return false;
  if (a.type === "TemplateLiteral") return typeof n.value === "string" && /^[a-z]/.test(n.value);
  return a.type === "Property" && !a.computed && /^(text|title|label|header|tip|hint|sub|placeholder)$/.test(propName(a));
}

const calleeName = (c) => (c.type === "Identifier" ? c.name : c.type === "MemberExpression" && !c.computed && c.property.type === "Identifier" ? c.property.name : "");

/** The display strings of a file: [{ start, end, kind: "lit"|"tpl", text, exprs: [[start,end],...] }]. */
export function displayStrings(src) {
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true }); } catch { return []; }
  const out = [];
  walk(ast, null, (n, p, up) => {
    const lit = n.type === "Literal" && typeof n.value === "string";
    const tpl = n.type === "TemplateLiteral";
    if (!lit && !tpl) return;
    if (!p) return;
    if (p.type === "Property" && p.key === n && !p.computed) return;
    // anything that ends up in a class: { class: "a" + (on ? " is-on" : "") }, el.className = x ? "w now" : "w"
    if ([p, ...up].slice(0, 6).some((a) => (a.type === "Property" && !a.computed && /^(class|className|input_schema|parameters|schema)$/.test(propName(a)))
      || (a.type === "AssignmentExpression" && a.left.type === "MemberExpression" && !a.left.computed && a.left.property.name === "className"))) return;
    if (p.type === "Property" && p.value === n && !p.computed && (SKIP_PROPS.has(propName(p)) || PATHISH.test(propName(p)) || /Args$|^args$|^argv$|^base$|^cmd|^command/.test(propName(p)))) return;
    // a default folder - settings.templateFolder || "Templates" - is where files go, not a word;
    // but one that lands in a text ({ text: dir || "Vault root" }) or in a sentence (`Moved to ${dir || "the vault root"}`) is
    if (p.type === "LogicalExpression" && p.right === n && PATHISH.test(src.slice(p.left.start, p.left.end)) && !shownDefault(n, up.slice(1))) return;
    if (p.type === "ArrayExpression" && lookupList(p, up[1])) return;
    if (p.type === "VariableDeclarator" || (p.type === "ArrayExpression" && up[1] && up[1].type === "VariableDeclarator")) {
      const d = p.type === "VariableDeclarator" ? p : up[1];
      if (d.id.type === "Identifier" && /FONT|KEYS?$|_EN$/i.test(d.id.name)) return;
    }
    // the languages' own names ("English", "Deutsch") are shown as each language calls itself, never translated
    if ([p, ...up].slice(0, 4).some((a) => a.type === "VariableDeclarator" && a.id.type === "Identifier" && a.id.name === "LANGS")) return;
    if (p.type === "MethodDefinition" || p.type === "PropertyDefinition") return;
    if (p.type === "ImportDeclaration" || p.type === "ExportNamedDeclaration" || p.type === "ExportAllDeclaration" || p.type === "ImportExpression") return;
    if (p.type === "BinaryExpression" && /^[!=]==?$/.test(p.operator)) return;
    if (p.type === "SwitchCase") return;
    if (p.type === "MemberExpression" && p.property === n) return;
    if (p.type === "TaggedTemplateExpression") return;
    if (p.type === "CallExpression" && p.arguments[0] === n && SKIP_CALLS.has(calleeName(p.callee))) return;
    if (p.type === "NewExpression" && calleeName(p.callee) === "RegExp") return;
    if (lit) {
      // a single small word ("notes") reads as words only where it is plainly shown: a text, a label, a child of h()
      // through one choice: stat(n, n === 1 ? "note" : "notes") is shown like stat(n, "notes")
      const [sp, sn] = p.type === "ConditionalExpression" && p.test !== n && up[1] ? [up[1], p] : [p, n];
      const shown = (sp.type === "Property" && !sp.computed && /^(text|title|label|placeholder|tip|hint|sub|ok|cancel|alt|unit)$/.test(propName(sp)))
        || (sp.type === "CallExpression" && (calleeName(sp.callee) === "h" && sp.arguments[0] !== sn || calleeName(sp.callee) === "stat"));
      if (isWords(n.value) || (shown && /^[a-z][a-z' ]{2,}(\(s\))?$/.test(n.value))) out.push({ start: n.start, end: n.end, kind: "lit", text: n.value, exprs: [] });
    } else {
      const text = n.quasis.map((q, i) => (q.value.cooked ?? q.value.raw) + (i < n.expressions.length ? `{${i}}` : "")).join("");
      if (isWords(text)) out.push({ start: n.start, end: n.end, kind: "tpl", text, exprs: n.expressions.map((e) => [e.start, e.end]) });
    }
  }, []);
  return out.sort((a, b) => a.start - b.start);
}

/** The file with each display string wrapped: "Tasks" -> __tr("Tasks"), `${n} open` -> __trf("{0} open", [n]).
 *  A template inside another's ${} is wrapped too, inside the outer one's argument list. */
export function wrapDisplay(src) {
  const found = displayStrings(src);
  if (!found.length) return src;
  const wrap = (from, to) => {
    let out = "", at = from;
    for (let i = 0; i < found.length; i++) {
      const f = found[i];
      if (f.start < at || f.end > to) continue; // outside this range, or inside one already wrapped
      out += src.slice(at, f.start);
      out += f.kind === "lit" ? `__tr(${src.slice(f.start, f.end)})` : `__trf(${JSON.stringify(f.text)}, [${f.exprs.map(([a, b]) => wrap(a, b)).join(", ")}])`;
      at = f.end;
    }
    return out + src.slice(at, to);
  };
  return wrap(0, src.length);
}
