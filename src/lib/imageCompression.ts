/**
 * Compresses raster images (JPEG/PNG/WebP) client-side before Supabase Storage upload.
 * Leaves SVG files untouched. Falls back cleanly to the original file if canvas fails.
 */
export async function compressImageForUpload(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; quality?: number } = {},
): Promise<File> {
  if (file.type === 'image/svg+xml' || typeof document === 'undefined') {
    return file
  }

  const maxWidth = options.maxWidth ?? 1200
  const maxHeight = options.maxHeight ?? 1500
  const quality = options.quality ?? 0.84

  try {
    const bitmap = await createImageBitmap(file)
    let { width, height } = bitmap

    if (width > maxWidth || height > maxHeight) {
      const ratio = Math.min(maxWidth / width, maxHeight / height)
      width = Math.max(1, Math.round(width * ratio))
      height = Math.max(1, Math.round(height * ratio))
    }

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return file
    }

    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()

    const targetType = file.type === 'image/png' ? 'image/webp' : 'image/jpeg'
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetType, quality),
    )

    if (!blob || blob.size >= file.size) {
      return file
    }

    const ext = targetType === 'image/webp' ? 'webp' : 'jpg'
    const baseName = file.name.replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.${ext}`, { type: targetType })
  } catch {
    return file
  }
}
