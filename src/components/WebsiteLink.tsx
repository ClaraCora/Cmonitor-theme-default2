import { ExternalLink } from "lucide-react"

import type { Node } from "@/lib/api"
import { useI18n } from "@/lib/i18n"
import { websiteHref } from "@/lib/website"

export function WebsiteLink({ node }: { node: Pick<Node, "name" | "website"> }) {
  const { tr } = useI18n()
  const href = websiteHref(node.website)
  if (!href) return null
  const label = tr(`${node.name} 官网（新标签页打开）`, `${node.name} website (opens in a new tab)`)
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" title={label} aria-label={label}
      onClick={event => event.stopPropagation()}
      className="inline-flex min-h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-border bg-card px-1.5 text-[10px] font-medium leading-none text-muted-foreground transition-colors hover:border-ring/55 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">
      <ExternalLink aria-hidden="true" className="size-3" />
      {tr("官网", "Website")}
    </a>
  )
}
