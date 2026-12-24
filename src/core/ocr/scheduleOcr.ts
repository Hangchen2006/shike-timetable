import { preprocess } from './imagePreprocess'
import { parseScheduleTimes, type OcrWord } from './scheduleTimeParser'

export async function recognizeSchedule(url: string, signal: AbortSignal, progress: (value: number) => void) {
  const prepare = await preprocess(url)
  signal.throwIfAborted()
  const image = await prepare()
  signal.throwIfAborted()
  const job = new Worker(new URL('./recognize.worker.ts', import.meta.url), { type: 'module' })
  const read = (image: Blob, retry: boolean) =>
    new Promise<OcrWord[]>((resolve, reject) => {
      const fail = () => reject(Error('离线识别引擎启动或运行失败，请重新打开应用后再试'))
      job.onerror = fail
      job.onmessage = ({ data }) => {
        if (data.error) fail()
        else if (data.words) resolve(data.words)
        else progress(Math.round((retry ? 60 : 10) + data.progress * (retry ? 38 : 50)))
      }
      job.postMessage({ image, retry })
    })
  let timeout: number | undefined
  let cancel: () => void
  const stop = new Promise<never>((_, reject) => {
    cancel = () => {
      job.terminate()
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
    timeout = window.setTimeout(() => reject(Error('识别超时，请裁剪到作息表区域后重试')), 90000)
  })
  try {
    progress(10)
    const words = await Promise.race([read(image, false), stop])
    progress(100)
    let choices = parseScheduleTimes(words)
    const count = (list: typeof choices) => Math.max(0, ...list.map((c) => c.count))
    if (count(choices) < 4) {
      progress(60)
      const second = await prepare(true)
      signal.throwIfAborted()
      const retry = parseScheduleTimes(await Promise.race([read(second, true), stop]))
      if (count(retry) > count(choices)) choices = retry
    }
    if (!choices.length) throw Error('没有识别到有效的上课和下课时间，请裁剪清晰的作息表截图后重试')
    return choices
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', cancel!)
    job.terminate()
  }
}
