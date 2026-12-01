import { Globe2 } from "lucide-react"
import { Country } from "@/components/NodeCard"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n"
import { regionName } from "@/lib/regions"
import { cn } from "@/lib/utils"

export function RegionFilter({ codes, counts, total, selected, onSelect }: {
  codes: string[]
  counts: Map<string, number>
  total: number
  selected: string | null
  onSelect: (code: string | null) => void
}) {
  const { lang, tr } = useI18n()
  const label = tr("地区筛选", "Region filter")
  const options = [
    { code: null, name: tr("全部地区", "All regions"), count: total },
    ...codes.map(code => ({ code, name: regionName(code, lang), count: counts.get(code) ?? 0 })),
  ]
  return <>
    <label className="inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-xs font-medium sm:hidden">
      <Globe2 aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <select value={selected ?? "*"} aria-label={label}
        onChange={event => onSelect(event.target.value === "*" ? null : event.target.value)}
        className="min-h-9 min-w-0 max-w-full cursor-pointer rounded-sm bg-transparent text-foreground focus-visible:outline-ring">
        {options.map(({ code, name, count }) => <option key={code ?? "*"} value={code ?? "*"}>{name} · {count}</option>)}
      </select>
    </label>
    <div role="group" aria-label={label} className="hidden min-w-0 flex-wrap items-center gap-1.5 sm:flex">
      {options.map(({ code, name, count }) => (
        <Button type="button" key={code ?? "*"} size="sm" variant={code === selected ? "default" : "outline"}
          className="shrink-0 gap-1.5 rounded-xl" title={name} aria-label={name + " · " + count}
          aria-pressed={code === selected} onClick={() => onSelect(code)}>
          {code ? <span aria-hidden="true"><Country node={{ country: code }} className="h-3 w-4" /></span>
            : <Globe2 aria-hidden="true" className="size-3.5" />}
          {code || name}
          <span className={cn("tnum rounded-full px-1.5 text-[11px]", code === selected
            ? "bg-white/20 text-primary-foreground" : "bg-secondary text-muted-foreground")}>{count}</span>
        </Button>
      ))}
    </div>
  </>
}
