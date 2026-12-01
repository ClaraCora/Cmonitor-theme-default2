/** Hub stores absolute HTTP(S) provider links and omits them on anonymous responses. */
export function websiteHref(raw: unknown): string | undefined {
  if (typeof raw !== "string") return
  const value = raw.trim()
  if (!/^https?:\/\//i.test(value) || /[\s\p{Cc}\\]/u.test(value)) return
  try {
    const url = new URL(value)
    if (url.hostname && !url.username && !url.password) return url.href
  } catch { /* Incomplete or invalid URL. */ }
}
