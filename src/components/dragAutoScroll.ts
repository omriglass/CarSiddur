/** Pixels from a scroller edge inside which a drag starts auto-scrolling. */
export const AUTO_SCROLL_ZONE_PX = 48;
/** Maximum scroll speed in pixels per animation frame. */
export const AUTO_SCROLL_MAX_STEP_PX = 18;

/**
 * Scroll step for one axis: negative towards `start`, positive towards `end`, 0 away from both
 * edges. Speed grows linearly as the pointer nears (or passes) the edge.
 */
export function edgeScrollStep(pos: number, start: number, end: number, zone = AUTO_SCROLL_ZONE_PX, max = AUTO_SCROLL_MAX_STEP_PX): number {
  if (end - start < zone * 2) return 0;
  if (pos < start + zone) return -Math.round(max * Math.min(1, (start + zone - pos) / zone));
  if (pos > end - zone) return Math.round(max * Math.min(1, (pos - (end - zone)) / zone));
  return 0;
}

/** R24U6 (owner 2026-12-01): the share of the edge speed after the pointer has stayed `heldMs` at an edge - a fifth at
 *  first (a short pause at the edge moves the grid a little), the full speed after 1.5 s. */
export const AUTO_SCROLL_RAMP_MS = 1500;
export const AUTO_SCROLL_START_SHARE = 0.2;
export function edgeScrollRamp(heldMs: number): number {
  const t = Math.min(1, Math.max(0, heldMs) / AUTO_SCROLL_RAMP_MS);
  return AUTO_SCROLL_START_SHARE + (1 - AUTO_SCROLL_START_SHARE) * t * t;
}
