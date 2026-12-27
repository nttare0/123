export interface PlayerRect {
  top: number
  left: number
  width: number
  height: number
}

function finite(value: number, fallback = 0): number {
  return Number.isFinite(value) ? value : fallback
}

/**
 * Fit a player rectangle inside a viewport without changing its aspect ratio.
 * The rectangle is never enlarged; if it is too large, it is scaled down and
 * then moved back inside the available area.
 */
export function clampPlayerRect(
  rect: PlayerRect,
  viewportWidth: number,
  viewportHeight: number,
  padding = 0,
): PlayerRect {
  const vw = Math.max(0, finite(viewportWidth))
  const vh = Math.max(0, finite(viewportHeight))
  const width = Math.max(0, finite(rect.width))
  const height = Math.max(0, finite(rect.height))
  const padX = Math.min(Math.max(0, finite(padding)), vw / 2)
  const padY = Math.min(Math.max(0, finite(padding)), vh / 2)
  const availableWidth = Math.max(0, vw - padX * 2)
  const availableHeight = Math.max(0, vh - padY * 2)
  const scale = Math.min(
    1,
    width > 0 ? availableWidth / width : 1,
    height > 0 ? availableHeight / height : 1,
  )
  const fittedWidth = width * scale
  const fittedHeight = height * scale
  const maxLeft = Math.max(padX, vw - fittedWidth - padX)
  const maxTop = Math.max(padY, vh - fittedHeight - padY)
  const left = Math.min(Math.max(finite(rect.left, padX), padX), maxLeft)
  const top = Math.min(Math.max(finite(rect.top, padY), padY), maxTop)

  return { top, left, width: fittedWidth, height: fittedHeight }
}
