/**
 * Plays a scripted scene: every `[data-step]` inside `root` appears in the order of its number, `data-wait` ms after
 * the previous one. A step with `data-type` is typed out; the rest of its text keeps its place while hidden, so
 * nothing moves. With reduced motion everything is simply there. Returns a function that stops the run.
 */
export function play(root: HTMLElement): () => void {
  let stopped = false
  const steps = [
    ...root.querySelectorAll<HTMLElement>('[data-step]'),
  ]
    .sort((a, b) => Number(a.dataset.step) - Number(b.dataset.step))
  if (!document.documentElement.classList.contains('motion')) {
    steps.forEach(show)
    return () => {}
  }
  root.classList.add('is-started')
  steps.forEach(reset)
  const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

  void (async () => {
    for (const step of steps) {
      await wait(Number(step.dataset.wait ?? 350))
      if (stopped)
        return
      if (step.hasAttribute('data-type'))
        await type(step, () => stopped)
      else
        show(step)
    }
  })()
  return () => {
    stopped = true
  }
}

function show(step: HTMLElement): void {
  step.classList.add('is-shown')
}

function reset(step: HTMLElement): void {
  step.classList.remove('is-shown')
  if (step.hasAttribute('data-type')) {
    const text = step.dataset.text ?? step.textContent ?? ''
    step.dataset.text = text
    step.replaceChildren(sr(text), span('typed', ''), span('typing-rest', text))
  }
}

async function type(step: HTMLElement, stopped: () => boolean): Promise<void> {
  const text = step.dataset.text ?? ''
  const typed = step.querySelector<HTMLElement>('.typed')!
  const rest = step.querySelector<HTMLElement>('.typing-rest')!
  show(step)
  typed.classList.add('caret')
  // About 1.4 s whatever the length: long enough to read along, short enough not to wait.
  const delay = Math.max(14, Math.min(45, 1400 / text.length))
  for (let i = 1; i <= text.length; i++) {
    if (stopped())
      return
    typed.textContent = text.slice(0, i)
    rest.textContent = text.slice(i)
    await new Promise(resolve => setTimeout(resolve, delay))
  }
  typed.classList.remove('caret')
}

function span(className: string, text: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  el.textContent = text
  el.setAttribute('aria-hidden', 'true')
  return el
}

// Screen readers get the whole sentence at once, not one letter at a time.
function sr(text: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = 'sr-only'
  el.textContent = text
  return el
}
