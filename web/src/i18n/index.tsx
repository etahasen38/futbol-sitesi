import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { en } from './en'
import { tr, type Messages } from './tr'

export type { Messages }
export const LANGUAGES = { tr, en }
export type Lang = keyof typeof LANGUAGES
const STORAGE_KEY = 'transferlab-lang'

/**
 * Seçili dilin metinleri. Biçimlendirme ve PNG kartı gibi bileşen olmayan kod da buradan okur.
 * Dil değişince içerik `key={lang}` ile yeniden kurulur; bu yüzden metin modül düzeyinde bir sabite kopyalanmaz.
 */
export let msg: Messages = tr
export function setMessages(lang: Lang) {
  msg = LANGUAGES[lang]
}

/** Saklanan tercih, yoksa tarayıcının ilk dili; Türkçe değilse İngilizce. */
export function initialLang(stored: string | null, browser: readonly string[]): Lang {
  if (stored === 'tr' || stored === 'en') return stored
  return browser[0]?.toLowerCase().startsWith('tr') ? 'tr' : 'en'
}

// Gizli pencerede ya da depolama kapalıyken localStorage hata verebilir; site yine açılır.
function readStored() {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

const LangContext = createContext<{ lang: Lang; setLang: (lang: Lang) => void }>({ lang: 'tr', setLang: () => {} })
export const useLang = () => useContext(LangContext)

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState(() => initialLang(readStored(), navigator.languages ?? [navigator.language]))
  setMessages(lang)
  useEffect(() => {
    document.documentElement.lang = lang
    document.querySelector('meta[name="description"]')?.setAttribute('content', msg.site.description)
  }, [lang])
  const value = useMemo(() => ({
    lang,
    setLang: (next: Lang) => {
      try {
        localStorage.setItem(STORAGE_KEY, next)
      } catch { /* tercih yalnızca bu ziyarette geçerli olur */ }
      setLang(next)
    },
  }), [lang])
  return <LangContext value={value}>{children}</LangContext>
}
