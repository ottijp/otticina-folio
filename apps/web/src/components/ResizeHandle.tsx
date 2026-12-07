import type { Dispatch, SetStateAction } from 'react'
import styles from './ResizeHandle.module.css'

type Props = {
  label: string
  width: number
  setWidth: Dispatch<SetStateAction<number>>
  min: number
  max: number
}

export function ResizeHandle({ label, width, setWidth, min, max }: Props) {
  return (
    <div
      className={styles.root}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        const pane = event.currentTarget.parentElement
        if (!pane) return
        setWidth(Math.max(min, Math.min(max, event.clientX - pane.getBoundingClientRect().left)))
      }}
      onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        setWidth((current) =>
          Math.max(min, Math.min(max, current + (event.key === 'ArrowRight' ? 10 : -10))),
        )
      }}
    />
  )
}
