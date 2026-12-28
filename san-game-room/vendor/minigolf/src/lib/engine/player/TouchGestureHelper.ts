/**
 * TouchGestureHelper.ts
 * Pure touch-grab radius selection and two-finger pinch-to-zoom delta tracker.
 */

export const MOUSE_BALL_GRAB_RADIUS = 0.8;
export const TOUCH_BALL_GRAB_RADIUS = 1.4;
export const PINCH_ZOOM_SENSITIVITY = 2.5;
export const MIN_PINCH_DELTA_PX = 0.25;

export interface PinchTransitionState {
  enteredPinch: boolean;
  isPinching: boolean;
}

/**
 * Returns a wider ground grab radius for touch pointers so fingers never miss the ball,
 * while preserving the tighter 0.8m cursor grab radius for mouse/pen precision.
 */
export function resolveBallGrabRadius(pointerType?: string): number {
  return pointerType === "touch" ? TOUCH_BALL_GRAB_RADIUS : MOUSE_BALL_GRAB_RADIUS;
}

/**
 * Tracks active touch pointers and converts two-finger distance changes into
 * signed zoom scroll deltas for CameraController.handleZoomScroll().
 */
export class TouchPinchTracker {
  private activeTouches: Map<number, { x: number; y: number }> = new Map();
  private isPinching: boolean = false;
  private lastPinchDistance: number = 0;

  /** Registers a touch contact; transitions into pinch mode when a second finger touches down. */
  public onPointerDown(pointerId: number, x: number, y: number): PinchTransitionState {
    const wasPinching = this.isPinching;
    this.activeTouches.set(pointerId, { x, y });

    if (this.activeTouches.size >= 2 && !wasPinching) {
      this.isPinching = true;
      this.lastPinchDistance = this.computePairDistance();
      return { enteredPinch: true, isPinching: true };
    }

    return { enteredPinch: false, isPinching: this.isPinching };
  }

  /**
   * Updates an active touch point and returns a scroll-equivalent zoom delta when pinching.
   * Spreading fingers apart produces negative delta (zoom in); pinching closer produces positive delta.
   */
  public onPointerMove(pointerId: number, x: number, y: number): number {
    if (!this.activeTouches.has(pointerId)) return 0;
    this.activeTouches.set(pointerId, { x, y });

    if (!this.isPinching || this.activeTouches.size < 2) return 0;

    const nextDistance = this.computePairDistance();
    const deltaPx = this.lastPinchDistance - nextDistance;
    if (Math.abs(deltaPx) < MIN_PINCH_DELTA_PX) {
      return 0;
    }

    this.lastPinchDistance = nextDistance;
    return deltaPx * PINCH_ZOOM_SENSITIVITY;
  }

  /** Removes a lifted or cancelled touch contact; exits pinch mode once all fingers lift. */
  public onPointerUp(pointerId: number): void {
    this.activeTouches.delete(pointerId);
    if (this.activeTouches.size === 0) {
      this.isPinching = false;
      this.lastPinchDistance = 0;
    } else if (this.activeTouches.size >= 2) {
      this.lastPinchDistance = this.computePairDistance();
    }
  }

  public hasActiveTouches(): boolean {
    return this.activeTouches.size > 0;
  }

  public isPinchingActive(): boolean {
    return this.isPinching;
  }

  public reset(): void {
    this.activeTouches.clear();
    this.isPinching = false;
    this.lastPinchDistance = 0;
  }

  private computePairDistance(): number {
    const points = Array.from(this.activeTouches.values());
    if (points.length < 2) return 0;
    return Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y);
  }
}
