// The card over the level badge: rank and the way to the next level, the timer with its controls and
// lengths, and today's goals. It opens on hover, stays while the pointer or a number being typed is in it,
// and leaves the caret in the note (a button here does not take the focus).
import { h, dayKey } from "./util.js";
import { icon } from "./icons.js";
import { rankOf, rankColor, fmtDuration } from "./stats.js";
import { dbStep } from "./dbstep.js";

const GOAL_VIEW = { focusMin: "timer", habitDone: "habits" }; // the rest are tasks

export function mountLevelCard(app, chip) {
  let card = null, timer = 0, drawTimer = null, drawStats = null;
  const close = () => { clearTimeout(timer); if (card) card.remove(); card = drawTimer = drawStats = null; };
  const go = (fn) => () => { close(); fn(); };
  const typing = () => !!card && card.contains(document.activeElement) && document.activeElement.tagName === "INPUT";
  const leave = () => {
    clearTimeout(timer);
    // time to cross the gap between the badge and the card
    timer = setTimeout(() => { if (!card || (!typing() && !card.matches(":hover") && !chip.matches(":hover"))) close(); }, 300);
  };

  function open() {
    if (chip.hidden || !chip.isConnected) return;
    const S = app.stats, P = app.pomo;
    const head = h("button", { class: "sb-lc-top", title: "Levels, ranks and badges", onclick: go(() => app.openLevels()) });

    const phase = h("button", { class: "sb-lc-phase", title: "Open the timer", onclick: go(() => app.openView("timer")) });
    const time = h("span", { class: "sb-lc-time" });
    const play = h("button", { class: "icon-btn sb-lc-play", onclick: () => P.toggle() });
    const skip = h("button", { class: "icon-btn", onclick: () => P.skip() }, icon("forward"));
    const reset = h("button", { class: "icon-btn", title: "Start over (reset)", "aria-label": "Start over (reset)", onclick: () => P.reset() }, icon("undo"));
    const clock = h("div", { class: "sb-lc-clock" },
      h("div", { class: "sb-lc-now" }, phase, time),
      reset,
      h("button", { class: "icon-btn sb-lc-more", title: "Add 5 minutes", "aria-label": "Add 5 minutes", onclick: () => P.extend(5) }, "+5"),
      skip, play);
    const name = (el, text) => { if (el.title !== text) { el.title = text; el.setAttribute("aria-label", text); } };
    let shown = "";
    drawTimer = () => {
      const brk = P.phase === "break";
      time.textContent = P.label();
      const state = `${brk}|${P.running}|${P.touched}`;
      if (state === shown) return; // the clock ticks each second; the rest changes on a click
      shown = state;
      phase.textContent = brk ? "Break" : "Focus";
      clock.classList.toggle("is-break", brk);
      clock.classList.toggle("is-running", P.running);
      play.replaceChildren(icon(P.running ? "pause" : "play"));
      name(play, P.running ? "Pause" : P.touched ? "Resume" : "Start");
      name(skip, brk ? "End the break - start focusing" : "Finish this block - take the break");
      reset.disabled = !P.touched;
    };

    const mins = (key, label, max, stat) => h("label", { class: "sb-lc-min" }, h("span", { text: label }),
      dbStep({ value: Number(S.data[stat]) || 1, unit: "min", min: 1, max, label: `${label}, minutes`, onSet: (v) => app.deskBreaks.setMins(key, v) }));

    const today = h("div", { class: "sb-lc-today" });
    drawStats = () => {
      const p = S.progress(), r = rankOf(p.level), st = S.streak();
      card.style.setProperty("--rc", rankColor(p.level));
      head.replaceChildren(
        h("span", { class: "sb-lc-head" }, h("span", { class: "sb-lc-ico" }, icon(r.icon)),
          h("span", { class: "sb-lc-who" }, h("span", { class: "sb-lc-rank", text: r.name }), h("span", { class: "sb-lc-sub", text: `Level ${p.level} · ${S.xp.toLocaleString()} XP` }))),
        h("span", { class: "sb-lc-bar" }, h("span", { style: { width: `${Math.round((p.into / p.span) * 100)}%` } })),
        h("span", { class: "sb-lc-line", text: `${(p.span - p.into).toLocaleString()} XP to level ${p.level + 1}` }),
        r.next ? h("span", { class: "sb-lc-line", text: `Next rank: ${r.next.name} at level ${r.next.level}` }) : "",
        st.count > 1 ? h("span", { class: "sb-lc-line", text: `${st.count} days in a row` }) : "");
      const goals = S.challenges(), focused = S.focusOn(dayKey());
      today.replaceChildren(
        h("div", { class: "sb-lc-h" }, h("b", { text: "Today" }), focused >= 60 ? h("small", { text: `${fmtDuration(focused)} focused` }) : ""),
        ...goals.map((c) => h("button", { class: "sb-lc-goal" + (c.done ? " is-done" : ""), onclick: go(() => app.openView(GOAL_VIEW[c.kind] || "tasks")) },
          h("span", { class: "sb-lc-mark" }, c.done ? icon("check") : ""),
          h("span", { class: "sb-lc-text", text: c.text }),
          h("small", { text: c.done ? `+${c.reward} XP` : `${Math.min(c.have, c.target)} / ${c.target}` }))));
    };

    const box = chip.getBoundingClientRect();
    card = h("div", { class: "sb-level-card", role: "dialog", "aria-label": "Level, timer and today",
      style: { left: Math.max(8, Math.min(box.left, innerWidth - 308)) + "px", bottom: innerHeight - box.top + 8 + "px", maxHeight: box.top - 16 + "px" },
      onmouseenter: () => clearTimeout(timer), onmouseleave: leave,
      onmousedown: (e) => { if (e.target.tagName !== "INPUT") { if (typing()) document.activeElement.blur(); e.preventDefault(); } },
      onfocusout: leave },
    head, clock,
    h("div", { class: "sb-lc-mins" }, mins("work", "Work", 180, "pomo_work_mins"), mins("brk", "Break", 60, "pomo_break_mins")),
    today);
    drawStats();
    drawTimer();
    document.getElementById("overlay-root").append(card);
  }

  chip.addEventListener("mouseenter", () => {
    clearTimeout(timer);
    if (!card && matchMedia("(hover: hover)").matches) timer = setTimeout(open, 250);
  });
  chip.addEventListener("mouseleave", leave);
  chip.addEventListener("click", close);
  document.addEventListener("mousedown", (e) => { if (card && !card.contains(e.target)) close(); }, true);
  document.addEventListener("keydown", (e) => { if (card && e.key === "Escape") close(); }, true);
  app.bus.on("pomo", () => { if (drawTimer) drawTimer(); });
  app.stats.bus.on("changed", () => { if (drawStats) drawStats(); });
  return { close };
}
