import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { resolveSwipe, type BoundaryEdge } from '../core/navigation'

export interface SwipeOptions {
  disabled?: boolean
  canPrev: boolean
  canNext: boolean
  onPrev: () => void
  onNext: () => void
  onBoundary?: (edge: BoundaryEdge) => void
  enableWheel?: boolean
}

type Axis = 'pending' | 'horizontal' | 'vertical'

const EDGE_GUARD = 22
const LOCK_DISTANCE = 10
const LOCK_RATIO = 1.15
const RUBBER_FACTOR = 0.25
const WHEEL_THRESHOLD = 60
const WHEEL_COOLDOWN = 380
const WHEEL_IDLE_RESET = 180

function modalOpen() {
  return typeof document !== 'undefined' && Boolean(document.querySelector('dialog[open]'))
}

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export function useSwipe({
  disabled = false,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onBoundary,
  enableWheel = false,
}: SwipeOptions) {
  const stageElRef = useRef<HTMLDivElement | null>(null)
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null)
  const stageRef = useCallback((node: HTMLDivElement | null) => {
    stageElRef.current = node
    setStageEl(node)
  }, [])
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)

  const latest = useRef({ disabled, canPrev, canNext, onPrev, onNext, onBoundary })
  latest.current = { disabled, canPrev, canNext, onPrev, onNext, onBoundary }

  const activePointers = useRef(new Set<number>())
  const gesture = useRef<{
    id: number
    startX: number
    startY: number
    lastX: number
    startTime: number
    axis: Axis
  } | null>(null)
  const suppressClick = useRef(false)
  const clickTimer = useRef<number | undefined>(undefined)
  const wheelState = useRef({ acc: 0, lastEvent: -Infinity, lastTrigger: -Infinity })

  const animateEnter = useCallback((direction: -1 | 1) => {
    if (reducedMotion()) return
    const el = stageElRef.current
    if (!el || typeof el.animate !== 'function') return
    el.getAnimations?.().forEach((a) => a.cancel())
    const fromX = direction > 0 ? 26 : -26
    el.animate(
      [
        { transform: `translate3d(${fromX}px, 0, 0)`, opacity: 0.6 },
        { transform: 'translate3d(0, 0, 0)', opacity: 1 },
      ],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [])

  const armClickSuppress = useCallback(() => {
    suppressClick.current = true
    window.clearTimeout(clickTimer.current)
    clickTimer.current = window.setTimeout(() => {
      suppressClick.current = false
    }, 90)
  }, [])

  const cancelGesture = useCallback(() => {
    gesture.current = null
    setDragging(false)
    setOffset(0)
  }, [])

  useEffect(() => {
    function onMove(e: PointerEvent) {
      const g = gesture.current
      if (!g || g.id !== e.pointerId) return
      if (latest.current.disabled || modalOpen() || activePointers.current.size > 1) {
        cancelGesture()
        return
      }
      const dx = e.clientX - g.startX
      const dy = e.clientY - g.startY
      g.lastX = e.clientX

      if (g.axis === 'pending') {
        if (Math.hypot(dx, dy) < LOCK_DISTANCE) return
        if (Math.abs(dx) > Math.abs(dy) * LOCK_RATIO) {
          g.axis = 'horizontal'
          setDragging(true)
        } else {
          g.axis = 'vertical'
          return
        }
      }

      if (g.axis !== 'horizontal') return

      const width = stageElRef.current?.clientWidth || window.innerWidth || 360
      const blocked = (dx > 0 && !latest.current.canPrev) || (dx < 0 && !latest.current.canNext)
      const damped = blocked ? dx * RUBBER_FACTOR : dx
      const maxShift = Math.min(120, width * 0.35)
      const clamped = Math.max(-maxShift, Math.min(maxShift, damped))
      setOffset(clamped)
    }

    function finish(e: PointerEvent, cancelled: boolean) {
      activePointers.current.delete(e.pointerId)
      const g = gesture.current
      if (!g || g.id !== e.pointerId) return
      gesture.current = null
      const wasHorizontal = g.axis === 'horizontal'
      const dx = e.clientX - g.startX
      const duration = performance.now() - g.startTime
      const width = stageElRef.current?.clientWidth || window.innerWidth || 360

      setDragging(false)
      setOffset(0)

      if (!wasHorizontal) return
      armClickSuppress()
      if (cancelled || latest.current.disabled || modalOpen()) return

      const intent = resolveSwipe(dx, duration, width)
      if (intent === 1) {
        if (latest.current.canNext) {
          latest.current.onNext()
          animateEnter(1)
        } else {
          latest.current.onBoundary?.('end')
        }
      } else if (intent === -1) {
        if (latest.current.canPrev) {
          latest.current.onPrev()
          animateEnter(-1)
        } else {
          latest.current.onBoundary?.('start')
        }
      }
    }

    const onUp = (e: PointerEvent) => finish(e, false)
    const onCancel = (e: PointerEvent) => finish(e, true)
    const onBlur = () => {
      activePointers.current.clear()
      cancelGesture()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onUp, { passive: true })
    window.addEventListener('pointercancel', onCancel, { passive: true })
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onBlur)
      window.clearTimeout(clickTimer.current)
    }
  }, [animateEnter, armClickSuppress, cancelGesture])

  useEffect(() => {
    if (!enableWheel || !stageEl) return
    function onWheel(e: WheelEvent) {
      if (latest.current.disabled || modalOpen()) return
      if (Math.abs(e.deltaX) <= Math.max(12, Math.abs(e.deltaY) * 1.6)) return
      const now = performance.now()
      const state = wheelState.current
      if (now - state.lastTrigger < WHEEL_COOLDOWN) {
        state.acc = 0
        e.preventDefault()
        return
      }
      if (
        now - state.lastEvent > WHEEL_IDLE_RESET ||
        (state.acc !== 0 && Math.sign(state.acc) !== Math.sign(e.deltaX))
      ) {
        state.acc = 0
      }
      state.lastEvent = now
      state.acc += e.deltaX
      e.preventDefault()

      if (Math.abs(state.acc) >= WHEEL_THRESHOLD) {
        const direction: -1 | 1 = state.acc > 0 ? 1 : -1
        state.acc = 0
        state.lastTrigger = now
        if (direction === 1) {
          if (latest.current.canNext) {
            latest.current.onNext()
            animateEnter(1)
          } else {
            latest.current.onBoundary?.('end')
          }
        } else {
          if (latest.current.canPrev) {
            latest.current.onPrev()
            animateEnter(-1)
          } else {
            latest.current.onBoundary?.('start')
          }
        }
      }
    }
    stageEl.addEventListener('wheel', onWheel, { passive: false })
    return () => stageEl.removeEventListener('wheel', onWheel)
  }, [animateEnter, enableWheel, stageEl])

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (latest.current.disabled || modalOpen()) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      activePointers.current.add(e.pointerId)
      if (!e.isPrimary || activePointers.current.size > 1) {
        cancelGesture()
        return
      }
      if (
        e.pointerType === 'touch' &&
        (e.clientX <= EDGE_GUARD || e.clientX >= window.innerWidth - EDGE_GUARD)
      ) {
        return
      }
      gesture.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        startTime: performance.now(),
        axis: 'pending',
      }
    },
    [cancelGesture],
  )

  const onClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!suppressClick.current) return
    e.preventDefault()
    e.stopPropagation()
    suppressClick.current = false
    window.clearTimeout(clickTimer.current)
  }, [])

  const style: CSSProperties | undefined =
    offset !== 0 ? { transform: `translate3d(${offset}px, 0, 0)` } : undefined

  return {
    stageRef,
    bind: {
      onPointerDown,
      onClickCapture,
    },
    style,
    dragging,
  }
}
