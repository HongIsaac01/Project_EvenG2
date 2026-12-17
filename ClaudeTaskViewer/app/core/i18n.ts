// Phone UI language: Korean when the phone is set to Korean, English otherwise (WebView reports the OS language).
export const KO = (navigator.language || '').toLowerCase().startsWith('ko')
export const t = (ko: string, en: string) => (KO ? ko : en)
