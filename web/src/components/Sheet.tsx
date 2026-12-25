import { useEffect, useRef, type ReactNode } from 'react'
import { msg } from '../i18n'

/** Telefonda alttan kayan panel, geniş ekranda ortada pencere. Odak ve Escape tarayıcının `<dialog>` öğesinden gelir. */
export function Sheet({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog ref={dialog} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => e.target === e.currentTarget && onClose()}
      className={`sheet mt-auto mb-0 w-full max-w-none rounded-t-2xl border border-line bg-panel text-ink backdrop:bg-black/60 sm:m-auto sm:rounded-2xl ${wide ? 'sm:w-[42rem]' : 'sm:w-[28rem]'}`}>
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-line py-2 pr-2 pl-4">
          <h2 className="font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={msg.site.close} className="flex size-11 cursor-pointer items-center justify-center rounded-md text-soft hover:bg-raised hover:text-ink">
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 stroke-current" strokeWidth="1.75" strokeLinecap="round"><path d="M3 3l10 10M13 3 3 13" /></svg>
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain p-4">{children}</div>
        {footer && <div className="flex gap-2 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))] *:flex-1">{footer}</div>}
      </div>
    </dialog>
  )
}
