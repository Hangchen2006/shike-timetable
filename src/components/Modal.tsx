import { useEffect, useRef, type ReactNode } from 'react'
import { X, AlertCircle, TriangleAlert } from 'lucide-react'

export type Confirmation = {
  title: string
  description: string
  label: string
  action: () => void
}

export function ConfirmDialog({ request, cancel }: { request: Confirmation; cancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-description"
      className="confirm"
      onCancel={(event) => {
        event.preventDefault()
        cancel()
      }}
    >
      <div className="body">
        <h2 id="confirm-title">
          <TriangleAlert />
          {request.title}
        </h2>
        <p id="confirm-description">{request.description}</p>
        <footer>
          <button className="outline" onClick={cancel}>
            取消
          </button>
          <button
            className="destructive"
            onClick={() => {
              cancel()
              request.action()
            }}
          >
            {request.label}
          </button>
        </footer>
      </div>
    </dialog>
  )
}

export function Modal({
  title,
  close,
  children,
  wide = false,
  sheet = false,
  error = '',
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
  sheet?: boolean
  error?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      className={sheet ? 'color-sheet' : wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <h2 id="dialog-title">{title}</h2>
        {sheet ? (
          <button className="link" onClick={close}>
            完成
          </button>
        ) : (
          <button className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        )}
      </header>
      {error && <Warning text={error} />}
      {children}
    </dialog>
  )
}
export function Warning({ text }: { text: string }) {
  return text ? (
    <div className="warning" role="alert">
      <AlertCircle />
      {text}
    </div>
  ) : null
}
export const numbers = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
