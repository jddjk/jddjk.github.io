(() => {
  const root = document.documentElement;
  const systemTheme = matchMedia("(prefers-color-scheme: dark)");
  let preference;
  try {
    preference = localStorage.getItem("theme");
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }

  function applyTheme() {
    const theme = preference === "light" || preference === "dark"
      ? preference
      : systemTheme.matches ? "dark" : "light";
    if (root.dataset.theme !== theme) root.dataset.theme = theme;
  }

  applyTheme();
  systemTheme.addEventListener("change", applyTheme);
  window.addEventListener("storage", event => {
    if (event.key !== "theme" && event.key !== null) return;
    preference = event.newValue;
    applyTheme();
  });

  document.addEventListener("DOMContentLoaded", () => {
    const toggle = document.querySelector(".theme-toggle");
    function syncToggle() {
      const label = root.dataset.theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
      toggle.setAttribute("aria-label", label);
      toggle.title = label;
    }
    toggle.addEventListener("click", () => {
      preference = root.dataset.theme === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("theme", preference);
      } catch {
        // Keep the in-page choice when storage is unavailable.
      }
      applyTheme();
    });
    new MutationObserver(syncToggle).observe(root, { attributeFilter: ["data-theme"] });
    syncToggle();

    const topButton = document.querySelector(".floating-top");
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

    function updateTopButton() {
      const visible = window.scrollY > 200;
      topButton.classList.toggle("is-visible", visible);
      topButton.inert = !visible;
      topButton.tabIndex = visible ? 0 : -1;
    }

    function goToTop() {
      document.querySelector(".site-header nav a").focus({ preventScroll: true });
      if (location.hash) history.pushState(null, "", location.pathname + location.search);
      window.scrollTo({ top: 0, behavior: reducedMotion.matches ? "instant" : "smooth" });
    }

    topButton.addEventListener("click", goToTop);
    document.querySelector(".part-sidebar .back-to-top")?.addEventListener("click", event => {
      if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      goToTop();
    });
    window.addEventListener("scroll", updateTopButton, { passive: true });
    window.addEventListener("pageshow", updateTopButton);
    updateTopButton();
  });
})();
