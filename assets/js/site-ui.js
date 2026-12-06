const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export function scrollToPosition(top) {
  window.scrollTo({ top, behavior: reducedMotion.matches ? "instant" : "smooth" });
}

export function isPlainClick(event) {
  return event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
}

