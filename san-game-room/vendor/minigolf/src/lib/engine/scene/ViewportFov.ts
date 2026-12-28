/**
 * ViewportFov.ts
 * Pure responsive vertical-FOV calculation for portrait and landscape viewports.
 */

export const BASE_VERTICAL_FOV = 50;
export const MAX_PORTRAIT_FOV = 68;
export const MIN_PORTRAIT_ASPECT = 0.44;
export const PORTRAIT_FOV_EXPONENT = 0.38;

/**
 * Computes a portrait-aware vertical FOV so narrow mobile screens preserve
 * horizontal fairway visibility and bottom-screen slingshot pullback space.
 */
export function computeResponsiveFov(
  aspect: number,
  baseFov: number = BASE_VERTICAL_FOV
): number {
  if (!Number.isFinite(aspect) || aspect <= 0 || aspect >= 1) {
    return baseFov;
  }
  const clampedAspect = Math.max(MIN_PORTRAIT_ASPECT, aspect);
  const scaled = baseFov / Math.pow(clampedAspect, PORTRAIT_FOV_EXPONENT);
  return Math.min(MAX_PORTRAIT_FOV, Number(scaled.toFixed(2)));
}
