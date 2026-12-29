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
const fields = allManifestItems.filter((f): f is ConfigField & { key: keyof ThemeConfig } => f.type !== "title" && typeof f.key === "string")

function resolveConfig(saved: Record<string, unknown>): ThemeConfig {
  return Object.fromEntries(fields.map((f) => [f.key, fits(f, saved[f.key]) ? saved[f.key] : f.default])) as ThemeConfig
}

export function defaultConfig(): ThemeConfig {
  return resolveConfig({})
}

const storageKey = `cmonitor.theme.${manifest.short}.config.v1`

function readOverrides(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "{}")
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
  } catch {
    return {}
  }
}

export function loadConfig(): ThemeConfig {
  return resolveConfig(readOverrides())
}

export function saveConfig(values: ThemeConfig): void {
  const next = readOverrides()
  for (const f of fields) {
    if (!fits(f, values[f.key]) || values[f.key] === f.default) delete next[f.key]
    else next[f.key] = values[f.key]
  }
  localStorage.setItem(storageKey, JSON.stringify(next))
}
