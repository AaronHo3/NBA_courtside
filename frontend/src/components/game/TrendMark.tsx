import type { JSX, ReactNode } from 'react'
import { MARK_SHAPES, type MarkShape } from './trends'

/** Shape outlines centred on 0,0, about 9px across (markers stay at least 8px). */
const SHAPE_PATHS: Record<Exclude<MarkShape, 'circle'>, string> = {
  square: 'M-4,-4H4V4H-4Z',
  triangle: 'M0,-5L4.8,3.6H-4.8Z',
  diamond: 'M0,-5.5L5.5,0L0,5.5L-5.5,0Z',
  'triangle-down': 'M0,5L4.8,-3.6H-4.8Z',
  plus: 'M-1.8,-5H1.8V-1.8H5V1.8H1.8V5H-1.8V1.8H-5V-1.8H-1.8Z',
}

function Shape({ shape }: { shape: MarkShape }): JSX.Element {
  return shape === 'circle' ? <circle r={4.5} /> : <path d={SHAPE_PATHS[shape]} />
}

/** A chart slot's marker at x,y: its colour plus a shape, so lines never differ by colour alone. */
export function TrendMark({ slot, x, y, children }: { slot: number; x: number; y: number; children?: ReactNode }): JSX.Element {
  const shape = MARK_SHAPES[slot % MARK_SHAPES.length]
  return (
    <g className={`gx-trend-mark gx-trend-c${slot}`} data-shape={shape} transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
      <Shape shape={shape} />
      {children}
    </g>
  )
}

/** Legend swatch: a short line with the slot's marker, matching the chart. */
export function TrendSwatch({ slot }: { slot: number }): JSX.Element {
  return (
    <svg className={`gx-trend-swatch gx-trend-c${slot}`} viewBox="-12 -6 24 12" width="24" height="12" aria-hidden="true">
      <line x1={-11} x2={11} y1={0} y2={0} />
      <TrendMark slot={slot} x={0} y={0} />
    </svg>
  )
}
