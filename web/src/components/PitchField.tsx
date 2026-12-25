import type { ReactNode } from 'react'

/** Boş saha, hücum yukarı. `children` 100 x 140 birimlik çizim alanına eklenir. */
export function PitchField({ label, className = '', children }: { label?: string; className?: string; children?: ReactNode }) {
  return (
    <svg viewBox="0 0 100 140" className={`block w-full ${className}`} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <rect width="100" height="140" rx="4" className="fill-pitch" />
      <g fill="none" strokeWidth="0.6" className="stroke-chalk">
        <rect x="4" y="4" width="92" height="132" />
        <path d="M4 70H96M27 4V24H73V4M38 4V11H62V4M27 136V116H73V136M38 136V129H62V136" />
        <circle cx="50" cy="70" r="12" />
        <path d="M41 24A10.5 10.5 0 0 0 59 24M41 116A10.5 10.5 0 0 1 59 116" />
      </g>
      {children}
    </svg>
  )
}
