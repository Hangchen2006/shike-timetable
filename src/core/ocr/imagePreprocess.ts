export async function validateImage(file: File) {
  if (!file.size) throw Error('图片为空，请重新选择')
  if (file.size > 15 * 1024 * 1024) throw Error('图片不能超过 15 MB，请裁剪后重试')
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const tag = String.fromCharCode(...b)
  const type = tag.startsWith('\x89PNG\r\n\x1a\n')
    ? 'image/png'
    : tag.startsWith('\xff\xd8\xff')
      ? 'image/jpeg'
      : tag.startsWith('RIFF') && tag.endsWith('WEBP')
        ? 'image/webp'
        : ''
  if (!type || (file.type && file.type !== type))
    throw Error('图片格式错误或文件损坏，请选择 PNG、JPG 或 WebP 截图')
}

export async function preprocess(url: string) {
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch {
    throw Error('图片损坏或无法解码，请重新选择截图')
  }
  const w = img.naturalWidth,
    h = img.naturalHeight
  const scale = w < 1000 ? Math.min(2, 2200 / Math.max(w, h)) : Math.min(1, 2400 / Math.max(w, h))
  const canvas = document.createElement('canvas')
  const width = Math.round(w * scale),
    height = Math.round(h * scale)
  canvas.width = width + 32
  canvas.height = height + 32
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 16, 16, width, height)
  const pixels = ctx.getImageData(16, 16, width, height)
  const data = pixels.data
  let sum = 0
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
    sum += data[i]
  }
  const dark = sum / (width * height) < 120
  for (let i = 0; i < data.length; i += 4) {
    const gray = dark ? 255 - data[i] : data[i]
    data[i] = data[i + 1] = data[i + 2] = (gray - 128) * 1.35 + 128
  }
  return (binary = false) => {
    if (binary)
      for (let i = 0; i < data.length; i += 4) data[i] = data[i + 1] = data[i + 2] = data[i] > 165 ? 255 : 0
    ctx.putImageData(pixels, 16, 16)
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(Error('无法处理图片，请裁剪后重试')))),
    )
  }
}
