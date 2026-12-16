// Drawing pictures smaller in the browser: for Jarvis (lib/attachments.ts)
// and for storing (lib/images.ts).

/** The picture on a canvas, its long side at most `maxEdge`; on
 * `background` when it's going to a format without transparency. */
export function scaledCanvas(
  bitmap: ImageBitmap,
  maxEdge: number,
  background?: string,
) {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error("Couldn't read the image")
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function toBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
) {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  )
  if (!blob) throw new Error("Couldn't read the image")
  return blob
}
