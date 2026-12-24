import { Check } from 'lucide-react'
import { hues, treatments, type Hue, type Treatment } from '../core/courseTheme'
import type { useAppearance } from '../platform/appearance'

export function ColorPicker({ appearance }: { appearance: ReturnType<typeof useAppearance> }) {
  const {
    courseTheme: { hue, treatment },
    paint,
    colorTemporary,
  } = appearance
  return (
    <div className="color-picker">
      <div className="tone-label">
        <strong>主题颜色</strong>
        <span aria-live="polite">{hues[hue][0]}</span>
      </div>
      <div className="tone-options" role="group" aria-label="主题颜色">
        {(Object.keys(hues) as Hue[]).map((key) => {
          const [name, bg, fg] = hues[key]
          return (
            <button
              key={key}
              type="button"
              title={name}
              aria-label={name}
              aria-pressed={key === hue}
              style={{ backgroundColor: bg, color: fg, outlineColor: bg }}
              onClick={() => paint({ hue: key, treatment })}
            >
              {key === hue && <Check />}
            </button>
          )
        })}
      </div>
      <strong>课程外观</strong>
      <div className="tabs modes" role="group" aria-label="课程外观">
        {(Object.keys(treatments) as Treatment[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === treatment}
            onClick={() => paint({ hue, treatment: key })}
          >
            {treatments[key]}
          </button>
        ))}
      </div>
      <small>
        {treatment === 'multi'
          ? '按每门课程的颜色显示'
          : treatment === 'soft'
            ? '同色浅底，保留每门课的原有颜色设置'
            : '所有课程使用同一种高亮色'}
      </small>
      {colorTemporary && <small role="alert">颜色保存失败，仅本次生效</small>}
    </div>
  )
}
