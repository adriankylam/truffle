/* Truffle (truffle.adrianlam.com): keeps CyberChef's theme in step with the
 * shared light / dark / system toggle in the site bar.
 *
 * CyberChef keeps its theme as a class on <html> ("classic", "dark",
 * "geocities", "solarizedDark", "solarizedLight") and saves it in
 * localStorage "options". truffle.css points the classic and dark themes at the
 * shared colour tokens, so here we only pick classic or dark to match the
 * shared toggle, and turn CyberChef's own theme menu into a second switch for
 * it. The other CyberChef themes still work if picked from CyberChef's menu;
 * the shared toggle switches back to ours.
 *
 * Loaded at the end of <head>, after CyberChef's own pre-paint script and
 * before its app script (which is deferred), so the right theme is in place
 * before anything paints. No network, no inline styles.
 */
(function () {
  "use strict";
  var OURS = { classic: "light", dark: "dark" };
  var root = document.documentElement;

  function readOptions() {
    try { return JSON.parse(localStorage.getItem("options")) || {}; } catch (e) { return {}; }
  }

  function wanted() {
    return window.MiniTheme && MiniTheme.resolved() === "dark" ? "dark" : "classic";
  }

  // Apply classic/dark for the current shared theme. Saved so CyberChef's
  // app, when it starts, reads the same theme back from its options.
  function apply(force) {
    var opts = readOptions();
    var current = opts.theme;
    // Someone picked geocities or a solarized theme in CyberChef: leave it,
    // unless the shared toggle was just used.
    if (!force && current && !(current in OURS)) return;
    var theme = wanted();
    root.classList.remove("classic", "dark", "geocities", "solarizedDark", "solarizedLight");
    root.classList.add(theme);
    if (current !== theme) {
      opts.theme = theme;
      try { localStorage.setItem("options", JSON.stringify(opts)); } catch (e) { /* private mode */ }
      // Once CyberChef is running, keep its in-memory options and menu in step.
      var app = window.app;
      if (app && app.options) app.options.theme = theme;
      var select = document.getElementById("theme");
      if (select && select.value !== theme) select.value = theme;
    }
  }

  apply(false);

  // The shared toggle (bar button, or the system setting changing).
  document.addEventListener("mini:theme", function () { apply(true); });

  // CyberChef's own theme menu: classic and dark drive the shared toggle.
  document.addEventListener("change", function (e) {
    var t = e.target;
    if (!t || t.id !== "theme" || !window.MiniTheme) return;
    if (t.value === "classic") MiniTheme.set("light");
    else if (t.value === "dark") MiniTheme.set("dark");
  });
})();
