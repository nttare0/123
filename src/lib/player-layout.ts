export interface PlayerRect {
  top: number
  left: number
  width: number
  height: number
}

export interface PlayerBounds {
  top: number
  left: number
  right: number
  bottom: number
}

function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/**
 * Fit a fixed player rectangle inside the available viewport rectangle.
 * The rectangle keeps its aspect ratio and is never enlarged.
 */
export function fitPlayerRect(rect: PlayerRect, bounds: PlayerBounds): PlayerRect {
  const leftBound = finite(bounds.left)
  const topBound = finite(bounds.top)
  const rightBound = Math.max(leftBound, finite(bounds.right, leftBound))
  const bottomBound = Math.max(topBound, finite(bounds.bottom, topBound))
  const availableWidth = rightBound - leftBound
  const availableHeight = bottomBound - topBound
  const width = Math.max(0, finite(rect.width))
  const height = Math.max(0, finite(rect.height))
  const scale = Math.min(
    1,
    width > 0 ? availableWidth / width : 1,
    height > 0 ? availableHeight / height : 1,
  )
  const fittedWidth = width * scale
  const fittedHeight = height * scale
  const maxLeft = Math.max(leftBound, rightBound - fittedWidth)
  const maxTop = Math.max(topBound, bottomBound - fittedHeight)
  const left = clamp(finite(rect.left, leftBound), leftBound, maxLeft)
  const top = clamp(finite(rect.top, topBound), topBound, maxTop)

  return { top, left, width: fittedWidth, height: fittedHeight }
}

/** Viewport-only convenience wrapper for callers that do not have a column. */
export function clampPlayerRect(
  rect: PlayerRect,
  viewportWidth: number,
  viewportHeight: number,
  padding = 0,
): PlayerRect {
  const vw = Math.max(0, finite(viewportWidth))
  const vh = Math.max(0, finite(viewportHeight))
  const padX = Math.min(Math.max(0, finite(padding)), vw / 2)
  const padY = Math.min(Math.max(0, finite(padding)), vh / 2)
  return fitPlayerRect(rect, {
    top: padY,
    left: padX,
    right: vw - padX,
    bottom: vh - padY,
  })
}
