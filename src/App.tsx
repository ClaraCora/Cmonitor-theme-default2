import { ViewportPanel } from "@/components/ViewportPanel"
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { Glass, SegmentedControl } from "glisse"
import {
  Bell,
  Coins,
  LayoutGrid,
  LayoutList,
  Moon,
  Rows3,
  Search,
  SlidersHorizontal,
  Sun,
  Tag,
  Wrench,
} from "lucide-react"

import { BillingView } from "@/components/BillingView"
import { NodeCard, NodeCompactCard } from "@/components/NodeCard"
import { RegionFilter } from "@/components/RegionFilter"
import { ServerTable } from "@/components/ServerTable"
import { SettingsDrawer } from "@/components/SettingsDrawer"
import { TrafficRanking } from "@/components/TrafficRanking"
import { Summary } from "@/components/Summary"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { api, groupsOf, setHistoryPresets, useNodes, usePingSummaries } from "@/lib/api"
import { defaultConfig, loadConfig, type ThemeConfig } from "@/lib/config"
import { expiresIn, monthUsage, percent } from "@/lib/format"
import { I18nProvider, useI18n } from "@/lib/i18n"
import { hasTag, parsePresetTags, presetHistoryKey } from "@/lib/tags"
import { regionCode, regionCounts } from "@/lib/regions"
import { cn } from "@/lib/utils"

type Me = {
  authed: boolean
  github: boolean
  site_name: string
  public_page: boolean
  admin_url?: string | null
  preset_tag?: string
  history_days?: number
}

type StatusFilter = "all" | "online" | "offline" | "busy" | "expiring"
type SortKey = "default" | "cpu" | "mem" | "disk" | "speed" | "ping" | "traffic" | "expiry"
type ViewMode = "grid" | "compact" | "table" | "billing"

const loadDetail = () => import("@/components/NodeDetail").then((m) => ({ default: m.NodeDetail }))
const NodeDetail = lazy(loadDetail)

function useNodeRoute() {
  const read = () => {
    const match = location.pathname.match(/^\/node\/(\d+)/)
    return match ? Number(match[1]) : null
  }
  const [id, setId] = useState(read)
  useEffect(() => {
    const sync = () => setId(read())
    addEventListener("popstate", sync)
    return () => removeEventListener("popstate", sync)
  }, [])
  return [
    id,
    (next: number | null) => {
      const path = next === null ? "/" : `/node/${next}`
      if (location.pathname !== path) history.pushState({}, "", path)
      setId(next)
      scrollTo(0, 0)
    },
  ] as const
}

const DARK_MEDIA = matchMedia("(prefers-color-scheme: dark)")

function useTheme(siteDefault: "system" | "light" | "dark") {
  const [saved, setSaved] = useState(() => {
    try {
      return localStorage.getItem("theme")
    } catch {
      return null
    }
  })
  const system = useSyncExternalStore(
    (notify) => {
      DARK_MEDIA.addEventListener("change", notify)
      return () => DARK_MEDIA.removeEventListener("change", notify)
    },
    () => DARK_MEDIA.matches,
  )
  const dark = saved
    ? saved === "dark"
    : siteDefault === "dark"
      ? true
      : siteDefault === "light"
        ? false
        : system

  useEffect(() => {
    const hold = document.createElement("style")
    hold.textContent = "*,*::before,*::after{transition:none!important}"
    document.head.append(hold)
    document.documentElement.classList.toggle("dark", dark)
    document.documentElement.dataset.theme = dark ? "dark" : "light"
    void document.body.offsetWidth
    hold.remove()
  }, [dark])

  return [
    dark,
    () => {
      const next = dark ? "light" : "dark"
      try {
        localStorage.setItem("theme", next)
      } catch {
        // Ignore storage errors
      }
      setSaved(next)
    },
  ] as const
}

export default function App() {
  const [config, setConfig] = useState<ThemeConfig>(defaultConfig)
  const [configLoaded, setConfigLoaded] = useState(false)

  useEffect(() => {
    void loadConfig().then((cfg) => {
      setConfig(cfg)
      setConfigLoaded(true)
    })
  }, [])

  return (
    <I18nProvider defaultLanguage={config.language}>
      <DashboardApp
        config={config}
        setConfig={setConfig}
        configLoaded={configLoaded}
      />
    </I18nProvider>
  )
}

function DashboardApp({
  config,
  setConfig,
  configLoaded,
}: {
  config: ThemeConfig
  setConfig: (next: ThemeConfig) => void
  configLoaded: boolean
}) {
  const { isEn, toggleLang, tr } = useI18n()
  const [me, setMe] = useState<Me | null>(null)
  const [meError, setMeError] = useState("")
  const [dark, toggleTheme] = useTheme(config.default_theme)
  const { nodes, error, closed } = useNodes()
  const pingSummaries = usePingSummaries(nodes, config.show_ping)
  const [openNodeId, goNode] = useNodeRoute()
  const [detailTab, setDetailTab] = useState<"resources" | "latency">("resources")

  const openNode = useCallback(
    (id: number | null, tab: "resources" | "latency" = "resources") => {
      setDetailTab(tab)
      goNode(id)
    },
    [goNode],
  )

  // Workspace UI States
  const [group, setGroup] = useState<string | null>(null)
  const [region, setRegion] = useState<string | null>(null)
  const [preset, setPreset] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [sortBy, setSortBy] = useState<SortKey>("default")
  const [viewModeOverride, setViewModeOverride] = useState<ViewMode | null>(null)

  const viewMode: ViewMode = viewModeOverride ?? config.default_view
  const viewOptions = [
    ["grid", tr("卡片", "Cards"), LayoutGrid],
    ["compact", tr("紧凑", "Compact"), Rows3],
    ["table", tr("表格", "Table"), LayoutList],
    ...(config.show_billing ? ([["billing", tr("账单", "Billing"), Coins]] as const) : []),
  ] as const

  // Apply accent color attribute to root
  useEffect(() => {
    document.documentElement.dataset.accent = config.accent_color || "blue"
  }, [config.accent_color])

  const loadMe = useCallback(() => {
    return api<Me>("/me")
      .then((next) => {
        setHistoryPresets(parsePresetTags(next.preset_tag))
        setMe(next)
        setMeError("")
      })
      .catch((e: Error) => setMeError(e.message))
  }, [])

  useEffect(() => {
    loadMe()
    const refresh = () => { if (!document.hidden) void loadMe() }
    document.addEventListener("visibilitychange", refresh)
    return () => document.removeEventListener("visibilitychange", refresh)
  }, [loadMe])

  useEffect(() => {
    if (closed) void loadMe()
  }, [closed, loadMe])


  const canSeeWebsites = me?.authed === true
  const sortedNodes = useMemo(() => {
    // Drop any signed-in links still in the live snapshot when the session changes.
    const visible = (nodes ?? []).map(node => !canSeeWebsites && node.website ? { ...node, website: undefined } : node)
    return visible.sort((a, b) => a.sort - b.sort || a.id - b.id)
  }, [nodes, canSeeWebsites])
  const selectedNode = sortedNodes.find((n) => n.id === openNodeId)

  // Group tabs in exact operator node order
  const groups = useMemo(() => groupsOf(sortedNodes), [sortedNodes])
  const ungroupedCount = useMemo(
    () => sortedNodes.filter((n) => !n.group).length,
    [sortedNodes],
  )
  const presetTags = useMemo(() => parsePresetTags(me?.preset_tag), [me?.preset_tag])
  const activePreset = preset !== null && presetTags.includes(preset) ? preset : null
  const currentGroup =
    group === null || (group === "" ? ungroupedCount > 0 : groups.includes(group))
      ? group
      : null

  useEffect(() => {
    if (currentGroup !== group) setGroup(currentGroup)
  }, [currentGroup, group])

  // Regions intersect with the active tag or group. Each control shows counts in the other dimension.
  const taggedNodes = useMemo(
    () => {
      if (activePreset !== null) return sortedNodes.filter(n => hasTag(n.tags, activePreset))
      return currentGroup === null ? sortedNodes : sortedNodes.filter(n => (n.group ?? "") === currentGroup)
    },
    [sortedNodes, activePreset, currentGroup],
  )

  const regionInventory = useMemo(() => regionCounts(sortedNodes), [sortedNodes])
  const codes = useMemo(() => [...regionInventory.keys()].sort((a, b) => {
    if (a === "" || b === "") return Number(a === "") - Number(b === "")
    return regionInventory.get(b)! - regionInventory.get(a)! || a.localeCompare(b)
  }), [regionInventory])
  const currentRegion = region !== null && regionInventory.has(region) ? region : null
  useEffect(() => {
    if (nodes && region !== currentRegion) setRegion(null)
  }, [nodes, region, currentRegion])
  const regionalNodes = useMemo(() => currentRegion === null ? sortedNodes :
    sortedNodes.filter(n => regionCode(n.country) === currentRegion), [sortedNodes, currentRegion])
  const groupNodes = useMemo(() => currentRegion === null ? taggedNodes :
    taggedNodes.filter(n => regionCode(n.country) === currentRegion), [taggedNodes, currentRegion])
  const scopedCounts = useMemo(() => regionCounts(taggedNodes), [taggedNodes])

  // Further filtered & sorted nodes for the Node List / Table
  const displayedNodes = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = groupNodes.filter((n) => {
      if (q) {
        const hay = [
          n.name,
          n.group ?? "",
          n.country,
          n.os,
          n.cpu_name,
          n.public_remark ?? "",
          n.remark ?? "",
          n.ip ?? "",
        ]
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      if (statusFilter === "online") return n.online
      if (statusFilter === "offline") return !n.online
      if (statusFilter === "busy") {
        if (!n.online || !n.metrics) return false
        return (
          n.metrics.cpu >= 75 ||
          percent(n.metrics.mem_used, n.metrics.mem_total) >= 85 ||
          percent(n.metrics.disk_used, n.metrics.disk_total) >= 85
        )
      }
      if (statusFilter === "expiring") {
        const d = expiresIn(n)
        return d !== null && d <= 7
      }
      return true
    })

    if (sortBy === "default") return filtered
    return [...filtered].sort((a, b) => {
      if (sortBy === "cpu") {
        return (b.online && b.metrics ? b.metrics.cpu : -1) - (a.online && a.metrics ? a.metrics.cpu : -1)
      }
      if (sortBy === "mem") {
        return (
          (b.online && b.metrics ? percent(b.metrics.mem_used, b.metrics.mem_total) : -1) -
          (a.online && a.metrics ? percent(a.metrics.mem_used, a.metrics.mem_total) : -1)
        )
      }
      if (sortBy === "disk") {
        return (
          (b.online && b.metrics ? percent(b.metrics.disk_used, b.metrics.disk_total) : -1) -
          (a.online && a.metrics ? percent(a.metrics.disk_used, a.metrics.disk_total) : -1)
        )
      }
      if (sortBy === "speed") {
        const sa = a.online && a.metrics ? a.metrics.net_rx + a.metrics.net_tx : -1
        const sb = b.online && b.metrics ? b.metrics.net_rx + b.metrics.net_tx : -1
        return sb - sa
      }
      if (sortBy === "ping") {
        const pa = pingSummaries.get(a.id)?.medianMs ?? 999999
        const pb = pingSummaries.get(b.id)?.medianMs ?? 999999
        return pa - pb
      }
      if (sortBy === "traffic") {
        return monthUsage(b) - monthUsage(a)
      }
      if (sortBy === "expiry") {
        const da = expiresIn(a) ?? 999999
        const db = expiresIn(b) ?? 999999
        return da - db
      }
      return 0
    })
  }, [groupNodes, search, statusFilter, sortBy, pingSummaries])

  const siteName = me?.site_name || "Monitor"
  const footerText = [config.subtitle.trim(), config.footer_text.trim()].filter(Boolean).join(" · ")

  useEffect(() => {
    document.title = [selectedNode?.name, siteName].filter(Boolean).join(" · ")
  }, [selectedNode?.name, siteName])

  if (!me) {
    return (
      <div className="grid min-h-svh place-items-center p-6 text-sm text-muted-foreground">
        {meError ? (
          <div className="space-y-3 text-center">
            <p role="alert">
              {tr("加载失败：", "Failed to load: ")}
              {meError}
            </p>
            <Button onClick={loadMe}>{tr("重试", "Retry")}</Button>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="size-2.5 animate-ping rounded-full bg-[var(--vibe-blue)]" />
            <span>{tr("正在加载监控看板…", "Loading dashboard…")}</span>
          </div>
        )}
      </div>
    )
  }

  if (!me.public_page && !me.authed) {
    return <main className="grid min-h-svh place-items-center text-sm text-muted-foreground">
      {tr("站点已关闭公开访问。", "This dashboard is private.")}
    </main>
  }

  const groupTabs = [
    [null, tr("全部节点", "All Nodes"), regionalNodes.length] as const,
    ...groups.map((g) => [g, g, regionalNodes.filter((n) => n.group === g).length] as const),
    ...(groups.length && ungroupedCount ? [["", tr("未分组", "Ungrouped"), regionalNodes.filter(n => !n.group).length] as const] : []),
  ]

  const gridColsClass =
    config.columns === 2
      ? "sm:grid-cols-2"
      : config.columns === 4
        ? "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        : "sm:grid-cols-2 lg:grid-cols-3"

  return (
    <div className="flex min-h-svh flex-col">
      {/* Main Full-Bleed Workspace Container (No Left Menu, No Top Header Bar) */}
      <main className="mx-auto w-full max-w-[1600px] flex-1 space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        {/* Site Notice Banner */}
        {config.notice && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-blue-500/25 bg-accent px-4 py-3 text-xs text-accent-foreground">
            <Bell className="mt-0.5 size-4 shrink-0 text-[var(--vibe-blue)]" />
            <p className="leading-relaxed whitespace-pre-wrap">{config.notice}</p>
          </div>
        )}

        {/* Live Stream / Network Error Alert */}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {openNodeId !== null ? (
          !nodes ? (
            <Skeleton className="h-96" />
          ) : selectedNode ? (
            <Suspense fallback={<Skeleton className="h-96" />}>
              <NodeDetail
                key={`${selectedNode.id}-${detailTab}`}
                node={selectedNode}
                nodes={sortedNodes}
                historyDays={me.history_days ?? 7}
                showBilling={config.show_billing}
                initialTab={detailTab}
                onBack={() => openNode(null)}
                onSelectNode={(id) => openNode(id, detailTab)}
              />
            </Suspense>
          ) : (
            <div className="vibe-card py-16 text-center text-sm text-muted-foreground">
              {tr("节点不存在或未公开。", "Node not found or not public.")}{" "}
              <button className="font-medium text-primary underline" onClick={() => openNode(null)}>
                {tr("返回看板首页", "Back to Dashboard")}
              </button>
            </div>
          )
        ) : !nodes || !configLoaded ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-28" />
              ))}
            </div>
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-64" />
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              {(presetTags.length > 0 || groups.length > 0) && (
                <div
                  role="group"
                  aria-label={tr("节点筛选", "Node filters")}
                  className="flex max-w-full min-w-0 items-center gap-1.5 overflow-x-auto py-0.5"
                >
                  {presetTags.map(tag => (
                    <Button key={presetHistoryKey(tag)} size="sm"
                      aria-pressed={activePreset === tag}
                      variant={activePreset === tag ? "default" : "outline"}
                      className="shrink-0 rounded-xl"
                      onClick={() => { setGroup(null); setPreset(activePreset === tag ? null : tag) }}>
                      <Tag aria-hidden="true" className="size-3.5" />
                      {tag}
                      <span className={cn("tnum rounded-full px-1.5 text-[11px]",
                        activePreset === tag ? "bg-white/20 text-primary-foreground" : "bg-secondary text-muted-foreground")}>
                        {regionalNodes.filter(n => hasTag(n.tags, tag)).length}
                      </span>
                    </Button>
                  ))}
                  {groupTabs.map(([value, label, count]) => (
                    <Button
                      key={value === null ? "*" : `=${value}`}
                      aria-pressed={activePreset === null && currentGroup === value}
                      size="sm"
                      variant={activePreset === null && currentGroup === value ? "default" : "outline"}
                      className="shrink-0 rounded-xl"
                      onClick={() => { setPreset(null); setGroup(value) }}
                    >
                      {label}
                      <span
                        className={cn(
                          "tnum rounded-full px-1.5 py-0.2 text-[11px]",
                          activePreset === null && currentGroup === value
                            ? "bg-white/20 text-primary-foreground"
                            : "bg-secondary text-muted-foreground",
                        )}
                      >
                        {count}
                      </span>
                    </Button>
                  ))}
                </div>
              )}
              <RegionFilter codes={codes} counts={scopedCounts} total={taggedNodes.length}
                selected={currentRegion} onSelect={setRegion} />
            </div>

            <Summary
              nodes={groupNodes}
              costNodes={regionalNodes}
              region={currentRegion}
              presetTags={presetTags}
              showBilling={config.show_billing}
              group={activePreset === null ? currentGroup : presetHistoryKey(activePreset)}
              showKpi={config.show_kpi}
              showAnalytics={config.show_analytics}
              mapStyle={config.map_style}
              onSelectNode={(id) => openNode(id)}
            />

            {/* Server Fleet Toolbar & List */}
            <section className="space-y-3.5">
              {/* Unified Toolbar: Status Filter Pills + Search + Sort + View Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-card px-4 py-2.5">
                <div role="group" aria-label={tr("节点状态", "Node status")} className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["all", tr("全部", "All"), groupNodes.length],
                      ["online", tr("在线", "Online"), groupNodes.filter((n) => n.online).length],
                      ["offline", tr("离线", "Offline"), groupNodes.filter((n) => !n.online).length],
                      [
                        "busy",
                        tr("高负载", "High Load"),
                        groupNodes.filter(
                          (n) =>
                            n.online &&
                            n.metrics &&
                            (n.metrics.cpu >= 75 ||
                              percent(n.metrics.mem_used, n.metrics.mem_total) >= 85 ||
                              percent(n.metrics.disk_used, n.metrics.disk_total) >= 85),
                        ).length,
                      ],
                      [
                        "expiring",
                        tr("临期", "Expiring"),
                        groupNodes.filter((n) => {
                          const d = expiresIn(n)
                          return d !== null && d <= 7
                        }).length,
                      ],
                    ] as const
                  ).map(([key, label, count]) => (
                    <Button
                      key={key}
                      size="xs"
                      variant={statusFilter === key ? "default" : "outline"}
                      aria-pressed={statusFilter === key}
                      onClick={() => setStatusFilter(key)}
                    >
                      <span>{label}</span>
                      <span className="tnum opacity-80">{count}</span>
                    </Button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <TrafficRanking nodes={groupNodes} stale={!!error} />
                  {/* Inline Search Input */}
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="search"
                      aria-label={tr("搜索节点", "Search nodes")}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={tr(
                        "搜索节点、地区、系统、备注…",
                        "Search node, region, OS, remarks…",
                      )}
                      className="h-8 w-44 rounded-lg border border-border bg-card-subtle pr-2.5 pl-8 text-xs text-foreground outline-none transition-colors focus:border-ring focus:bg-card sm:w-56"
                    />
                  </div>

                  {/* Sort Selector */}
                  {viewMode !== "billing" && (
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortKey)}
                      aria-label={tr("排序方式", "Sort order")}
                      className="h-8 rounded-lg border border-border bg-card-subtle px-2.5 text-xs font-medium text-foreground outline-none focus:border-ring"
                    >
                      <option value="default">{tr("排序：默认顺序", "Sort: Default")}</option>
                      <option value="cpu">{tr("排序：CPU 占用 ↓", "Sort: CPU Load ↓")}</option>
                      <option value="mem">{tr("排序：内存占用 ↓", "Sort: Memory ↓")}</option>
                      <option value="disk">{tr("排序：硬盘占用 ↓", "Sort: Disk ↓")}</option>
                      <option value="speed">{tr("排序：实时网速 ↓", "Sort: Speed ↓")}</option>
                      {config.show_ping && (
                        <option value="ping">{tr("排序：网络延迟 ↑", "Sort: Latency ↑")}</option>
                      )}
                      <option value="traffic">{tr("排序：月流量 ↓", "Sort: Traffic ↓")}</option>
                      <option value="expiry">{tr("排序：到期时间 ↑", "Sort: Expiry ↑")}</option>
                    </select>
                  )}

                  {/* View Mode Switcher */}
                  <div role="group" aria-label={tr("节点视图", "Node view")}
                    className="inline-flex rounded-lg bg-secondary p-0.5 md:hidden">
                    {viewOptions.map(([mode, label, Icon]) => (
                      <button key={mode} type="button" aria-label={label} aria-pressed={viewMode === mode}
                        onClick={() => setViewModeOverride(mode)}
                        className={cn("grid size-8 cursor-pointer place-items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          viewMode === mode ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground")}>
                        <Icon aria-hidden="true" className="size-3.5" />
                      </button>
                    ))}
                  </div>
                  <div className="hidden md:flex">
                    <SegmentedControl size="sm" className="vibe-view-control"
                      aria-label={tr("节点视图", "Node view")}
                      value={viewMode}
                      onValueChange={value => setViewModeOverride(value as ViewMode)}
                      items={viewOptions.map(([mode, label, Icon]) => ({
                        value: mode,
                        label: <span className="inline-flex items-center gap-1">
                          <Icon aria-hidden="true" className="size-3.5" />
                          {label}
                        </span>,
                      }))}
                    />
                  </div>
                </div>
              </div>

              {/* Nodes / Billing Render */}
              {viewMode === "billing" ? (
                <BillingView nodes={displayedNodes} onSelectNode={(id) => openNode(id)} />
              ) : sortedNodes.length === 0 ? (
                <div className="vibe-card py-16 text-center text-sm text-muted-foreground">
                  {tr("还没有添加任何服务器节点", "No server nodes have been added yet")}
                </div>
              ) : displayedNodes.length === 0 ? (
                <div className="vibe-card py-14 text-center text-sm text-muted-foreground">
                  {tr("没有匹配的节点。", "No matching nodes found.")}{" "}
                  <button
                    type="button"
                    className="font-medium text-primary underline"
                    onClick={() => {
                      setPreset(null)
                      setGroup(null)
                      setRegion(null)
                      setSearch("")
                      setStatusFilter("all")
                    }}
                  >
                    {tr("重置筛选条件", "Reset filters")}
                  </button>
                </div>
              ) : viewMode === "table" ? (
                <ServerTable
                  nodes={displayedNodes}
                  showBilling={config.show_billing}
                  showPing={config.show_ping}
                  pingSummaries={pingSummaries}
                  onOpen={(id, tab) => openNode(id, tab ?? "resources")}
                />
              ) : viewMode === "compact" ? (
                <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {displayedNodes.map((n) => (
                    <ViewportPanel key={JSON.stringify([n.id, n.website])}>
                      <NodeCompactCard
                        node={n}
                        showBilling={config.show_billing}
                        showPing={config.show_ping}
                        pingSummary={pingSummaries.get(n.id)}
                        onOpen={() => openNode(n.id)}
                        onOpenLatency={() => openNode(n.id, "latency")}
                      />
                    </ViewportPanel>
                  ))}
                </div>
              ) : (
                <div className={cn("grid items-start gap-4", gridColsClass)}>
                  {displayedNodes.map((n) => (
                    <ViewportPanel key={JSON.stringify([n.id, n.website])}>
                      <NodeCard
                        node={n}
                        showSparkline={config.show_sparkline}
                        showBilling={config.show_billing}
                        showPing={config.show_ping}
                        pingSummary={pingSummaries.get(n.id)}
                        onOpen={() => openNode(n.id)}
                        onOpenLatency={() => openNode(n.id, "latency")}
                      />
                    </ViewportPanel>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {footerText && (
        <footer className="mt-auto border-t border-border/60 px-4 py-4 text-center text-xs text-muted-foreground sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1600px] [overflow-wrap:anywhere]">{footerText}</div>
        </footer>
      )}

      {/* Right-Edge Bottom-Docked Floating Control Capsule (吸附在屏幕右侧边缘靠下方) */}
      <Glass
        role="toolbar"
        aria-label={tr("快捷工具栏", "Quick Toolbar")}
        className="vibe-quick-tools fixed right-0 bottom-16 z-40 flex flex-col items-center gap-1.5 rounded-l-2xl rounded-r-none border border-r-0 border-border/90 p-1.5"
      >
        <button
          type="button"
          onClick={toggleLang}
          title={tr("切换为英文", "Switch to Chinese")}
          aria-label={tr("切换中英文语言", "Switch language")}
          className="group relative flex size-9 cursor-pointer items-center justify-center rounded-xl text-[11px] font-bold tracking-tight text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <span className="rounded-md border border-border/80 bg-card-subtle px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--vibe-blue)]">
            {isEn ? "中" : "EN"}
          </span>
          <span className="pointer-events-none absolute right-full mr-2.5 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-md group-hover:block dark:bg-slate-800">
            {tr("切换英文", "中文界面")}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          title={
            dark
              ? tr("切换为浅色模式", "Switch to Light Mode")
              : tr("切换为深色模式", "Switch to Dark Mode")
          }
          aria-label={tr("切换浅色或深色模式", "Toggle light or dark mode")}
          aria-pressed={dark}
          className="group relative flex size-9 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          {dark ? <Sun className="size-4 text-amber-400" /> : <Moon className="size-4" />}
          <span className="pointer-events-none absolute right-full mr-2.5 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-md group-hover:block dark:bg-slate-800">
            {dark ? tr("浅色模式", "Light Mode") : tr("深色模式", "Dark Mode")}
          </span>
        </button>

        {me.authed && (
          <SettingsDrawer config={config} onChange={setConfig} trigger={
            <button
              type="button"
              title={tr("看板设置", "Dashboard Settings")}
              aria-label={tr("打开看板设置", "Open dashboard settings")}
              className="group relative flex size-9 cursor-pointer items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <SlidersHorizontal className="size-4 text-[var(--vibe-blue)]" />
              <span className="pointer-events-none absolute right-full mr-2.5 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-md group-hover:block dark:bg-slate-800">
                {tr("看板设置", "Settings")}
              </span>
            </button>
          } />
        )}

        {me.authed && me.admin_url && (
          <>
            <div className="h-px w-5 bg-border/80" />
            <a
              href={me.admin_url}
              aria-label={tr("进入管理后台", "Open Admin Console")}
              title={tr("进入管理后台", "Open Admin Console")}
              className="group relative flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <Wrench className="size-4" />
              <span className="pointer-events-none absolute right-full mr-2.5 hidden whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white shadow-md group-hover:block dark:bg-slate-800">
                {tr("进入后台", "Admin Console")}
              </span>
            </a>
          </>
        )}
      </Glass>

    </div>
  )
}

