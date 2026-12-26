import { useLayoutEffect, useState } from 'react'
import { CODE_PATTERN } from '../shared/protocol'

const roomPath = /^\/(join|play|board)\/([a-z]+)\/?$/i
const routeChange = '7ladder:navigate'

// Keep the AudioContext unlocked by the original tap or remote key alive
// across the asynchronous room request and subsequent screen changes.
export function navigate(path: string, mode: 'push' | 'replace' = 'push') {
  try {
    if (mode === 'replace') history.replaceState(null, '', path)
    else history.pushState(null, '', path)
  } catch {
    // Some embedded browsers restrict the History API.
    return mode === 'replace' ? location.replace(path) : location.assign(path)
  }
  window.dispatchEvent(new Event(routeChange))
  window.scrollTo(0, 0)
}

function followLink(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const link = event.target instanceof Element && event.target.closest('a[href]')
  if (!(link instanceof HTMLAnchorElement) || link.target || link.hasAttribute('download')) return
  if (link.origin !== location.origin || link.hash || link.search) return
  if (link.pathname !== '/' && !roomPath.test(link.pathname)) return
  event.preventDefault()
  navigate(link.pathname)
}

function currentRoute() {
  const path = location.pathname
  const [, page, id] = path.match(roomPath) ?? []
  const code = id?.toUpperCase()
  return { path, page: page?.toLowerCase(), code: code && CODE_PATTERN.test(code) ? code : undefined }
}

export function useRoute() {
  const [route, setRoute] = useState(currentRoute)
  useLayoutEffect(() => {
    // A /play/ link without credentials can become a seated hand at the same URL.
    const refresh = () => setRoute(currentRoute())
    window.addEventListener('popstate', refresh)
    window.addEventListener(routeChange, refresh)
    document.addEventListener('click', followLink)
    return () => {
      window.removeEventListener('popstate', refresh)
      window.removeEventListener(routeChange, refresh)
      document.removeEventListener('click', followLink)
    }
  }, [])
  return route
}
