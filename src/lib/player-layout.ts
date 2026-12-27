export interface PlayerRect {
  top: number
  left: number
  width: number
  height: number
}

/**
 * Convert a viewport measurement to document coordinates. Absolute theater
 * positioning then follows the page slot naturally when the page scrolls.
 */
export function documentPlayerRect(box: PlayerRect, scrollX: number, scrollY: number): PlayerRect {
  return {
    top: box.top + scrollY,
    left: box.left + scrollX,
    width: box.width,
    height: box.height,
  }
}
