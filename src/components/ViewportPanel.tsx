import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react"

const listeners = new Map<Element, (visible: boolean) => void>()
let observer: IntersectionObserver | undefined

function watchPage(notify: () => void) {
  document.addEventListener("visibilitychange", notify)
  return () => document.removeEventListener("visibilitychange", notify)
}

export function useViewport<T extends Element>() {
  const target = useRef<T>(null)
  const ref = useCallback((node: T | null) => { target.current = node }, [])
  const [inView, setInView] = useState(true)
  const pageVisible = useSyncExternalStore(watchPage, () => !document.hidden, () => true)
  useEffect(() => {
    const element = target.current
    if (!element || typeof IntersectionObserver === "undefined") return
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting)
    })
    listeners.set(element, setInView)
    observer.observe(element)
    return () => {
      listeners.delete(element)
      observer?.unobserve(element)
      if (!listeners.size) {
        observer?.disconnect()
        observer = undefined
      }
    }
  }, [])
  return { ref, active: inView && pageVisible }
}

// Keep the measured DOM and expanded state. On re-entry React receives the
// latest children directly, without replaying samples collected off screen.
const LiveContent = memo(
  ({ children }: { active: boolean; children: ReactNode }) => children,
  (previous, next) => !previous.active && !next.active,
)

export function ViewportPanel({ children, table = false }: { children: ReactNode; table?: boolean }) {
  const { ref, active } = useViewport<HTMLDivElement | HTMLTableSectionElement>()
  const content = <LiveContent active={active}>{children}</LiveContent>
  return table ? <tbody ref={ref}>{content}</tbody> : <div className="min-w-0" ref={ref}>{content}</div>
}
