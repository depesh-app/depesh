import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'

// Audience measurement with Sonar's tracker (Umami's API), without cookies or identity. Only depesh's own build passes
// the site id: a self-hosted image loads nothing.
// Several addresses here are secrets or identifiers (invitation tokens, message ids, unsubscribe and deletion
// tokens, OAuth parameters): nothing is sent with the real address. Page views and events carry the route's pattern
// ("/invite/:token") instead, and only an external referrer is kept. Never use data-umami-event attributes in the
// app: the tracker would send them with the address the page was loaded at.
const WEBSITE_ID = import.meta.env.VITE_SONAR_WEBSITE_ID as string | undefined
const SCRIPT_URL = 'https://sonar.jorisgallot.dev/script.js'

type EventData = Record<string, string>

interface Payload {
  url?: string
  title?: string
  referrer?: string
  name?: string
  data?: EventData
  [key: string]: unknown
}

declare global {
  interface Window {
    umami?: { track: (payload: (base: Payload) => Payload) => void }
  }
}

let router: Router | undefined

function pattern(route: RouteLocationNormalizedLoaded): string {
  return route.matched.at(-1)?.path ?? '/'
}

function send(name?: string, data?: EventData): void {
  const route = router?.currentRoute.value
  // Before the first navigation ends there is no route yet: whichever comes second, it or the script, sends the view.
  if (!route?.matched.length || !window.umami)
    return
  window.umami.track(base => ({
    ...base,
    url: pattern(route),
    title: String(route.name ?? ''),
    // Internal referrers would carry our own addresses; the tracker leaves them as paths.
    referrer: base.referrer && !base.referrer.startsWith('/')
      ? base.referrer
      : '',
    ...(name && { name, data }),
  }))
}

/** Counts an action. Properties must never hold an address, a name or an id. */
export function track(name: string, data?: EventData): void {
  send(name, data)
}

export function initAnalytics(app: Router): void {
  if (!import.meta.env.PROD || !WEBSITE_ID)
    return
  router = app
  const script = document.createElement('script')
  script.defer = true
  script.src = SCRIPT_URL
  script.dataset.websiteId = WEBSITE_ID
  script.dataset.autoTrack = 'false'
  script.dataset.domains = 'inbox.depesh.app'
  script.dataset.excludeSearch = 'true'
  script.dataset.excludeHash = 'true'
  script.addEventListener('load', () => send())
  document.head.append(script)
  // One view per kind of page: opening another message is counted by its event, not as a view.
  app.afterEach((to, from, failure) => {
    if (!failure && (!from.matched.length || pattern(to) !== pattern(from)))
      send()
  })
}
