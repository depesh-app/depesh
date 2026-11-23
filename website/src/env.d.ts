/** Sonar's tracker (loaded by Base.astro in production), absent in development and when blocked. */
interface Window {
  umami?: { track: (event: string, data?: Record<string, string | number | boolean>) => void }
}
