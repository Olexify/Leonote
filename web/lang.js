// The interface's dictionary, read before the app's own code runs (a plain script ahead of the bundle in index.html):
// the build wraps every word the code shows in __tr("...") / __trf("{0} open", [n]) (scripts/i18n-ast.mjs), and a
// word can be shown the moment a file loads. English has no dictionary; a word missing from one stays English.
(function () {
  var LANGS = ["en", "uk", "de", "es", "pl", "pt", "ja"];
  var code = "";
  try { code = localStorage.getItem("leonote.lang") || ""; } catch (e) {}
  if (!code) {
    var ls = navigator.languages || [navigator.language || "en"];
    for (var i = 0; i < ls.length && !code; i++) { var c = String(ls[i]).toLowerCase().split("-")[0]; if (LANGS.indexOf(c) >= 0) code = c; }
  }
  if (LANGS.indexOf(code) < 0) code = "en";
  var dict = null;
  if (code !== "en") {
    try {
      // the app's own file, from inside the app: read at once, before anything is drawn
      var x = new XMLHttpRequest();
      x.open("GET", "locales/" + code + ".json", false);
      x.send();
      if (x.status === 200 || x.status === 0) dict = JSON.parse(x.responseText);
    } catch (e) { dict = null; }
  }
  document.documentElement.lang = code;
  window.__leoLang = code;
  window.__tr = function (s) { return (dict && dict[s]) || s; };
  window.__trf = function (pattern, parts) {
    var p = (dict && dict[pattern]) || pattern;
    return p.replace(/\{(\d+)\}/g, function (m, i) { return parts[i] === undefined ? m : String(parts[i]); });
  };
  if (!dict) return;
  // the window's own markup (index.html, already read - this script is at its end): its words and hints
  var tr = window.__tr;
  var all = document.body.querySelectorAll("[title],[aria-label],[placeholder]");
  for (var k = 0; k < all.length; k++) {
    ["title", "aria-label", "placeholder"].forEach(function (a) { var v = all[k].getAttribute(a); if (v) all[k].setAttribute(a, tr(v)); });
  }
  var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), t;
  while ((t = w.nextNode())) { var s = t.nodeValue.trim(); if (s && dict[s]) t.nodeValue = t.nodeValue.replace(s, dict[s]); }
  // dates and times in the language too, wherever the code leaves the locale to the system
  var loc = code === "pt" ? "pt-BR" : code;
  ["toLocaleDateString", "toLocaleTimeString", "toLocaleString"].forEach(function (m) {
    var f = Date.prototype[m];
    Date.prototype[m] = function (l, o) { return f.call(this, l === undefined ? loc : l, o); };
  });
  ["DateTimeFormat", "RelativeTimeFormat", "ListFormat", "PluralRules"].forEach(function (n) {
    var C = Intl[n]; if (!C) return;
    var W = function (l, o) { return new C(l === undefined ? loc : l, o); };
    W.prototype = C.prototype; W.supportedLocalesOf = C.supportedLocalesOf;
    Intl[n] = W;
  });
})();
