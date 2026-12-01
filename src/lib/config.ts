import manifest from "../../theme.json" with { type: "json" }

export type ConfigField = {
  key?: string
  type: string
  label?: string
  help?: string
  default?: unknown
  options?: { value: string; label?: string }[]
  min?: number
  max?: number
}

export type ThemeConfig = {
  language: "zh" | "en" | "auto"
  subtitle: string
  notice: string
  accent_color: "blue" | "cyan" | "teal" | "indigo"
  default_theme: "system" | "light" | "dark"
  default_view: "grid" | "compact" | "table"
  columns: number
  show_kpi: boolean
  show_analytics: boolean
  map_style: "globe" | "dotted"
  show_sparkline: boolean
  show_ping: boolean
  show_billing: boolean
  footer_text: string
}

function fits(field: ConfigField, value: unknown): boolean {
  switch (field.type) {
    case "boolean":
      return typeof value === "boolean"
    case "number":
      return (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= (field.min ?? -Infinity) &&
        value <= (field.max ?? Infinity)
      )
    case "select":
      return !!field.options?.some((option) => option.value === value)
    default:
      return typeof value === "string"
  }
}

export const allManifestItems = manifest.config as ConfigField[]
export const fields = allManifestItems.filter((f): f is ConfigField & { key: string } => f.type !== "title" && typeof f.key === "string")

export function defaultConfig(): ThemeConfig {
  return Object.fromEntries(fields.map((f) => [f.key, f.default])) as unknown as ThemeConfig
}

const configUrl = `/api/themes/${manifest.short}/config`
const storageKey = `cmonitor.theme.${manifest.short}.config.v1`
let browserOnly = false

export function usesBrowserConfig(): boolean {
  return browserOnly
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

async function readOverrides(): Promise<Record<string, unknown>> {
  if (!browserOnly) {
    const response = await fetch(configUrl, { signal: AbortSignal.timeout(6000), cache: "no-store" })
    if (response.ok) return record(await response.json())
    // Cmonitor has no per-theme settings API. A temporary service error
    // must not silently switch a Hub with site-wide settings to local saves.
    if (response.status !== 404 && response.status !== 405) throw new Error(`HTTP ${response.status}`)
    browserOnly = true
  }
  try {
    return record(JSON.parse(localStorage.getItem(storageKey) || "{}"))
  } catch {
    return {}
  }
}

export async function loadConfig(): Promise<ThemeConfig> {
  try {
    const saved = await readOverrides()
    const pick = (f: ConfigField & { key: string }) => (fits(f, saved[f.key]) ? saved[f.key] : f.default)
    return Object.fromEntries(fields.map((f) => [f.key, pick(f)])) as unknown as ThemeConfig
  } catch {
    return defaultConfig()
  }
}

export async function saveConfig(values: Record<string, unknown>): Promise<void> {
  const next = await readOverrides()
  for (const f of fields) {
    if (!fits(f, values[f.key]) || values[f.key] === f.default) delete next[f.key]
    else next[f.key] = values[f.key]
  }
  if (browserOnly) {
    localStorage.setItem(storageKey, JSON.stringify(next))
    return
  }
  const res = await fetch(configUrl, {
    method: "PUT",
    signal: AbortSignal.timeout(10_000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify(next),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
}
