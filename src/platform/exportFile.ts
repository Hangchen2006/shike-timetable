import { Directory, Filesystem } from '@capacitor/filesystem'
import { registerPlugin } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { isNativeApp } from './runtime'

const documents = registerPlugin<{
  save(options: { path: string }): Promise<{ saved: boolean }>
}>('ShikeDocuments')

function asBase64(content: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = reader.onabort = () => reject(Error('无法读取导出文件'))
    reader.readAsDataURL(content)
  })
}

export async function exportFile(name: string, content: Blob, saveToFiles = false) {
  const clean = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
  if (!isNativeApp()) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(content)
    a.download = clean
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    return 'downloaded'
  }
  // 保留扩展名，限制 UTF-8 文件名长度，每次分享使用独立的缓存路径。
  const ext = clean.lastIndexOf('.')
  const title =
    [...clean.slice(0, ext)]
      .slice(0, 58)
      .join('')
      .replace(/^[.\s]+/, '') || '拾课'
  const filename = title + clean.slice(ext)
  const path = 'shike/' + Date.now() + '/' + filename
  let uri: string
  try {
    const result = await Filesystem.writeFile({
      directory: Directory.Cache,
      path,
      recursive: true,
      data: await asBase64(content),
    })
    uri = result.uri
  } catch {
    throw Error('无法写入应用缓存，请检查剩余空间和存储权限后重试。课表未更改。')
  }
  if (saveToFiles) {
    try {
      const result = await documents.save({ path })
      return result.saved ? 'saved' : 'cancelled'
    } catch {
      throw Error('无法保存文件，请检查目标位置和剩余空间，或改用系统分享。课表未更改。')
    }
  }
  try {
    await Share.share({ title: filename, url: uri, dialogTitle: '保存或分享课表' })
    return 'shared'
  } catch (error) {
    const failure = error as { name?: string; message?: string }
    if (/cancel(?:l?ed)?|取消/i.test(failure?.message || String(error)) || failure?.name === 'AbortError')
      return 'cancelled'
    throw Error('无法打开系统分享面板，请改用保存到文件。课表未更改。')
  }
}
