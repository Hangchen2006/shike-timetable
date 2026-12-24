import { createWorker, PSM } from 'tesseract.js'

// 独立任务 Worker 让调用方在 createWorker 尚未完成初始化时也能立即终止整次任务。
const engine = createWorker('eng', 1, {
  workerPath: '/ocr/worker.min.js',
  corePath: '/ocr/tesseract-core-lstm.js',
  langPath: '/ocr',
  workerBlobURL: false,
  cacheMethod: 'none',
  gzip: true,
  errorHandler: () => self.postMessage({ error: true }),
  logger: ({ status, progress }) => {
    if (status === 'recognizing text') self.postMessage({ progress })
  },
})
self.onmessage = async ({ data }: { data: { image: Blob; retry: boolean } }) => {
  try {
    const worker = await engine
    await worker.setParameters({
      tessedit_pageseg_mode: data.retry ? PSM.SINGLE_BLOCK : PSM.SPARSE_TEXT,
      user_defined_dpi: '200',
    })
    const { data: result } = await worker.recognize(data.image, {}, { blocks: true })
    const words = (result.blocks ?? []).flatMap((block) =>
      block.paragraphs.flatMap((p) =>
        p.lines.flatMap((l) => l.words.map(({ text, bbox }) => ({ text, bbox }))),
      ),
    )
    self.postMessage({ words })
  } catch {
    self.postMessage({ error: true })
  }
}
