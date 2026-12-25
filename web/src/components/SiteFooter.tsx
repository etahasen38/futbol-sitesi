import { useState } from 'react'
import { clock, shortDate } from '../format'
import { msg } from '../i18n'
import { Sheet } from './Sheet'

const DIALOGS = ['methodology', 'privacy'] as const
/** Bu başlığın altına Cloudflare politikasının bağlantısı eklenir. */
const HOSTING = 3

export function SiteFooter({ lastUpdated }: { lastUpdated?: string }) {
  const [open, setOpen] = useState<(typeof DIALOGS)[number] | null>(null)
  return (
    <footer className="mt-6 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 text-xs text-soft">
        <p>{msg.site.disclaimer}{lastUpdated && ` ${msg.site.updated(shortDate(lastUpdated, true), clock(lastUpdated))}`}</p>
        <div className="flex flex-wrap gap-x-5">
          {DIALOGS.map((key) => (
            <button key={key} type="button" onClick={() => setOpen(key)} className="cursor-pointer hover:text-ink hover:underline max-md:min-h-11">{msg[key].title}</button>
          ))}
        </div>
      </div>
      {open && (
        <Sheet wide title={msg[open].title} onClose={() => setOpen(null)}>
          <div className="space-y-4 text-sm leading-relaxed text-soft">
            {open === 'privacy' && <p>{msg.privacy.updated}</p>}
            {msg[open].sections.map(([title, text], i) => (
              <section key={title}>
                <h3 className="mb-1 font-semibold text-ink">{title}</h3>
                <p>{text}{open === 'privacy' && i === HOSTING && (
                  <>{' '}<a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noreferrer" className="text-accent underline">{msg.privacy.policyLink}</a></>
                )}</p>
              </section>
            ))}
          </div>
        </Sheet>
      )}
    </footer>
  )
}
