// A small pill stepper: − value unit +. The break cards (in the app and on the desktop) and the desktop card's minutes.
import { icon } from "./icons.js";
// It keeps its clicks and keys to itself, so a row that ticks on a click is not ticked by it.
export function dbStep({ value, unit, label, step = 1, min = 0, max = 9999, onSet }) {
  const el = (tag, props) => Object.assign(document.createElement(tag), props);
  const root = el("span", { className: "db-step" });
  const fix = (v) => Math.min(max, Math.max(min, Math.round((Number(v) || 0) * 100) / 100)); // typed 12 kg stays 12, not the step's 12.5
  let cur = fix(value);
  const val = el("input", { value: String(cur), inputMode: "numeric", spellcheck: false });
  val.setAttribute("aria-label", label);
  const put = (v) => { v = fix(v); val.value = String(v); if (v !== cur) { cur = v; onSet(v); } };
  const btn = (d, ic, title) => { const b = el("button", { type: "button", title, tabIndex: -1 }); b.append(icon(ic)); b.onclick = () => put(cur + d); return b; };
  val.onchange = () => put(val.value);
  val.onfocus = () => val.select();
  val.onkeydown = (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowDown") { e.preventDefault(); put(cur + (e.key === "ArrowUp" ? step : -step)); }
    else if (e.key === "Enter") val.blur();
  };
  root.append(btn(-step, "minus", `${step} less`), val, unit ? el("span", { className: "db-unit", textContent: unit }) : "", btn(step, "plus", `${step} more`));
  root.addEventListener("click", (e) => e.stopPropagation());
  root.addEventListener("keydown", (e) => e.stopPropagation());
  return root;
}
