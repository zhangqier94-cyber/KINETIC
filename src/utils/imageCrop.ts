export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Unable to read image"))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function cropImageSource(
  source: string,
  aspectRatio: number,
  outputWidth = 1200,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const sourceRatio = image.naturalWidth / image.naturalHeight
      let sourceWidth = image.naturalWidth
      let sourceHeight = image.naturalHeight
      let sourceX = 0
      let sourceY = 0

      if (sourceRatio > aspectRatio) {
        sourceWidth = sourceHeight * aspectRatio
        sourceX = (image.naturalWidth - sourceWidth) / 2
      } else {
        sourceHeight = sourceWidth / aspectRatio
        sourceY = (image.naturalHeight - sourceHeight) / 2
      }

      const canvas = document.createElement("canvas")
      canvas.width = outputWidth
      canvas.height = Math.round(outputWidth / aspectRatio)
      const context = canvas.getContext("2d")
      if (!context) {
        reject(new Error("Canvas is unavailable"))
        return
      }
      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      )
      resolve(canvas.toDataURL("image/jpeg", 0.92))
    }
    image.onerror = () => reject(new Error("Unable to load image"))
    image.src = source
  })
}
