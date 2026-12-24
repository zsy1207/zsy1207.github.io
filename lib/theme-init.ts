// Keep this synchronous and independent of the client bundle: saved theme and
// language preferences must be applied before first paint, including when
// storage is unavailable.
export const THEME_INIT_SCRIPT = `(function(){var root=document.documentElement,ssrLang=root.lang||'en',theme,lang;try{theme=localStorage.getItem('theme');lang=localStorage.getItem('language')}catch(e){}var dark=theme==='dark'||(theme!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);root.classList.toggle('dark',dark);var isZh=lang==='zh';root.lang=isZh?'zh-CN':ssrLang;if(isZh){root.setAttribute('data-lang-pending','');if(typeof setTimeout==='function'){setTimeout(function(){if(root.hasAttribute('data-lang-pending')){root.lang=ssrLang;root.removeAttribute('data-lang-pending')}},350)}}})()`
