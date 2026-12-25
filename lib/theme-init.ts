import { CHINESE_NOT_FOUND_TITLE, getChineseDocumentTitleMap } from "@/lib/document-title"

function escapeInlineScriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c")
}

const ZH_TITLES_JSON = escapeInlineScriptJson(getChineseDocumentTitleMap())
const ZH_NOT_FOUND_JSON = escapeInlineScriptJson(CHINESE_NOT_FOUND_TITLE)

// Keep this synchronous and independent of the client bundle: saved theme,
// language, OS motion preferences, and localized document title must be applied
// before first paint, including when storage is unavailable.
export const THEME_INIT_SCRIPT = `(function(){var root=document.documentElement,ssrLang=root.lang||'en',theme,lang;try{theme=localStorage.getItem('theme');lang=localStorage.getItem('language')}catch(e){}var dark=theme==='dark'||(theme!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);root.classList.toggle('dark',dark);root.setAttribute('data-motion',matchMedia('(prefers-reduced-motion: reduce)').matches?'reduced':'full');var isZh=lang==='zh';root.lang=isZh?'zh-CN':ssrLang;if(isZh&&typeof location!=='undefined'&&location&&typeof location.pathname==='string'){var p=location.pathname==='/'?'/':(location.pathname.replace(/\\/+$/,'')||'/');try{p=decodeURIComponent(p)}catch(e){}var t=${ZH_TITLES_JSON};document.title=Object.prototype.hasOwnProperty.call(t,p)?t[p]:${ZH_NOT_FOUND_JSON}}})()`
