import barStyles from './candidate-bar.css'
import type { ComposerStateView, CompositionView, ProfileView } from './ime-view'
import { reportCandidateArea, requestCandidate, requestProfile } from './native-bridge'
import { ensurePageStyle } from './page-style'

export const CandidateBarId = 'keyboard-ime-bar'
const StyleId = 'keyboard-ime-bar-style'
const ContainerId = 'keyboard-container'
const BackgroundId = 'keyboard-background'
const SelectedClass = 'ime-selected'
const OverflowStartClass = 'ime-overflow-start'
const OverflowEndClass = 'ime-overflow-end'
const CurrentProfileClass = 'ime-profile-current'
/** The page's ray only hits these classes, so the clickable parts borrow them. */
const RayButtonClass = 'dropdown-button'
const RayItemClass = 'dropdown-item'

/** The bar draws a digit on this many candidates, so only they can be picked. */
const ClickableCandidates = 9

/** The width of the side fade; the reveal keeps the active candidate clear of it. */
const EdgeFadeWidth = 32

/** The stylesheet names the bar by a placeholder, so the id lives in one place. */
const BarStyle = barStyles.replaceAll('#bar-id', `#${CandidateBarId}`)

export interface CandidateBar {
  render: (view: CompositionView | null) => void
  showState: (view: ComposerStateView) => void
}

/**
 * The candidate bar: one row between the toolbar and the keys, owned by this script.
 * It shows the candidates, and the IME this thread composes with while the composer
 * holds the focus. See ADR 0004, ADR 0035, ADR 0070 and ADR 0071.
 * The name opens every IME this machine offers and picking one asks the plugin to
 * activate it; the language is drawn only when the list spans more than one. See ADR 0039.
 * The active candidate is scrolled just far enough into view, never centred, and only
 * a side that still hides candidates fades.
 * The page rebuilds the whole keyboard tree on every layout update, so the bar is put
 * back whenever it is not a child of the current container. See ADR 0004.
 */
export function createCandidateBar(): CandidateBar {
  const bar = document.createElement('div')
  bar.id = CandidateBarId
  // The stylesheet reads the fade width from here, so it lives in one place.
  bar.style.setProperty('--ime-edge-fade-width', `${EdgeFadeWidth}px`)

  const frame = document.createElement('div')
  frame.className = 'ime-candidates-frame'

  const candidates = document.createElement('div')
  candidates.className = 'ime-candidates'

  const startFade = document.createElement('div')
  startFade.className = 'ime-edge-fade ime-edge-fade-start'
  startFade.setAttribute('aria-hidden', 'true')

  const endFade = document.createElement('div')
  endFade.className = 'ime-edge-fade ime-edge-fade-end'
  endFade.setAttribute('aria-hidden', 'true')

  frame.append(candidates, startFade, endFade)

  const chipWrap = document.createElement('div')
  chipWrap.className = 'ime-chip-wrap'

  const chip = document.createElement('div')
  chip.className = 'ime-chip'
  chip.hidden = true

  const menu = document.createElement('div')
  menu.className = 'ime-profiles'
  menu.hidden = true
  menu.setAttribute('role', 'menu')

  chipWrap.append(chip, menu)
  bar.append(frame, chipWrap)

  /** The candidate the IME has highlighted, or null when it reports no selection. */
  let active: HTMLElement | null = null
  let candidateSignature = ''
  let areaSignature = ''
  let revealPending = false
  let lastViewportWidth = 0

  /** The IME name and the profiles the last state carried, in activation order. */
  let ime = ''
  let profiles: ProfileView[] = []
  let activeProfile = -1
  let profileSignature = ''
  let menuOpen = false
  let clickableCandidates = false
  let composing = false

  function render(view: CompositionView | null): void {
    const wasComposing = composing
    composing = view?.composing === true
    const shown = view?.candidates ?? []
    const signature = JSON.stringify([shown, view?.selected ?? -1])
    if (signature === candidateSignature) {
      if (wasComposing !== composing) updateClickTargets()
      return
    }
    candidateSignature = signature
    candidates.replaceChildren(
      ...shown.map((text, index) => createCandidate(text, index, view)),
    )
    updateClickTargets()
    active = candidates.querySelector<HTMLElement>(`.${SelectedClass}`)
    revealPending = true
    revealActive()
    updateEdges()
  }

  function showState(view: ComposerStateView): void {
    ime = view.ime
    profiles = view.profiles
    activeProfile = view.activeProfile
    const nextClickable = view.candidateClick === true
    if (nextClickable !== clickableCandidates) {
      clickableCandidates = nextClickable
      updateClickTargets()
    }

    const shown = view.active
    const clickable = shown && profiles.length > 0
    chip.hidden = !shown
    chip.textContent = ime || '未知输入法'
    chip.classList.toggle('ime-chip-unknown', ime.length === 0)
    chip.classList.toggle(RayButtonClass, clickable)
    if (clickable) {
      chip.setAttribute('aria-haspopup', 'menu')
      chip.setAttribute('aria-expanded', menuOpen ? 'true' : 'false')
      // The page's dropdown class brings its own arrow; ours is drawn in the stylesheet.
      refreshProfiles()
    } else {
      closeMenu()
      chip.removeAttribute('aria-haspopup')
      chip.removeAttribute('aria-expanded')
    }

    updateEdges()
  }

  /** Rebuilds the items only when the list or the current position changed. */
  function refreshProfiles(): void {
    const signature = JSON.stringify([activeProfile, profiles])
    if (signature === profileSignature) {
      return
    }

    profileSignature = signature
    const showLanguage = new Set(profiles.map((profile) => profile.language)).size > 1
    menu.replaceChildren(
      ...profiles.map((profile, index) => createProfile(profile, index, showLanguage)),
    )
  }

  function createProfile(
    profile: ProfileView,
    index: number,
    showLanguage: boolean,
  ): HTMLElement {
    const item = document.createElement('div')
    item.className = `ime-profile ${RayItemClass}`
    item.setAttribute('role', 'menuitem')

    const label = document.createElement('span')
    label.className = 'ime-profile-name'
    label.textContent = profile.name
    item.append(label)

    if (showLanguage && profile.language.length > 0) {
      const language = document.createElement('span')
      language.className = 'ime-profile-language'
      language.textContent = profile.language
      item.append(language)
    }

    // The position the plugin sent decides, so two IMEs with one name stay distinct.
    if (index === activeProfile) {
      item.classList.add(CurrentProfileClass)
      const check = document.createElement('span')
      check.className = 'ime-profile-check'
      check.textContent = '✓'
      item.append(check)
    }

    // Pointerdown, so the press cannot move the focus off the composer. See ADR 0035.
    item.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      closeMenu()
      requestProfile(index)
    })

    return item
  }

  function openMenu(): void {
    if (chip.hidden || profiles.length === 0) {
      return
    }

    menuOpen = true
    menu.hidden = false
    chip.setAttribute('aria-expanded', 'true')
  }

  function closeMenu(): void {
    if (!menuOpen) {
      return
    }

    menuOpen = false
    menu.hidden = true
    chip.setAttribute('aria-expanded', 'false')
  }

  function toggleMenu(): void {
    if (menuOpen) {
      closeMenu()
    } else {
      openMenu()
    }
  }

  /** Scrolls the shortest way that shows the active candidate; it stays where it is. */
  function revealActive(): void {
    if (active == null || candidates.clientWidth === 0) {
      return
    }
    revealPending = false

    // Layout coordinates, so a scaled page does not skew the amount scrolled. A candidate
    // clear of the fades stays put; one the fades or the edge cut into is scrolled in by the
    // shortest amount that shows all of it.
    const itemStart = active.offsetLeft
    const itemEnd = itemStart + active.offsetWidth
    const visibleStart = candidates.scrollLeft
    const visibleEnd = visibleStart + candidates.clientWidth
    const start = itemStart - EdgeFadeWidth
    const end = itemEnd + EdgeFadeWidth
    if (start < visibleStart) {
      candidates.scrollLeft = start
    } else if (end > visibleEnd) {
      // A candidate wider than the list keeps its start in view.
      candidates.scrollLeft = Math.max(start, end - candidates.clientWidth)
    }
  }

  /** Marks each side that still hides candidates, so only that side fades. */
  function updateEdges(): void {
    const max = candidates.scrollWidth - candidates.clientWidth
    const atEnd = max > 0 && candidates.scrollLeft >= max - 0.5
    bar.classList.toggle(OverflowStartClass, candidates.scrollLeft > 0.5)
    bar.classList.toggle(OverflowEndClass, max > 0 && !atEnd)
  }

  function createCandidate(
    text: string,
    index: number,
    view: CompositionView | null,
  ): HTMLElement {
    const element = document.createElement('div')
    element.className = 'ime-candidate'
    element.classList.toggle(SelectedClass, view != null && index === view.selected)

    if (index < ClickableCandidates) {
      const number = document.createElement('span')
      number.className = 'ime-number'
      number.textContent = String(index + 1)
      element.append(number)
    }

    const label = document.createElement('span')
    label.className = 'ime-text'
    label.textContent = text
    element.append(label)

    // Even a display-only press must leave the composer focused.
    element.addEventListener('pointerdown', (event) => {
      event.preventDefault()
      event.stopPropagation()
      if (event.isPrimary && event.button === 0 && element.classList.contains(RayItemClass)) {
        requestCandidate(index)
      }
    })

    return element
  }

  // Changing eligibility alone must not recenter a manually browsed list. See ADR 0043.
  function updateClickTargets(): void {
    for (const item of Array.from(candidates.children).slice(0, ClickableCandidates)) {
      item.classList.toggle(RayItemClass, composing && clickableCandidates)
    }
  }

  // A press on the name keeps the composer's focus, and opens or closes the list.
  chip.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    event.stopPropagation()
    if (chip.classList.contains(RayButtonClass)) {
      toggleMenu()
    }
  })

  // The panel is a small floating layer: it keeps the press off the page behind it.
  menu.addEventListener('pointerdown', (event) => {
    event.preventDefault()
    event.stopPropagation()
  })

  // A press anywhere else closes the list, before the page handles that press.
  document.addEventListener(
    'pointerdown',
    (event) => {
      const target = event.target
      if (menuOpen && !(target instanceof Node && chipWrap.contains(target))) {
        closeMenu()
      }
    },
    true,
  )

  candidates.addEventListener('scroll', updateEdges, { passive: true })
  const observer = new ResizeObserver(() => {
    const width = candidates.clientWidth
    const left = candidates.scrollLeft
    const previouslyVisible = active != null && active.offsetLeft >= left - 1 &&
      active.offsetLeft + active.offsetWidth <= left + lastViewportWidth + 1
    if (revealPending || (width < lastViewportWidth && previouslyVisible)) revealActive()
    lastViewportWidth = width
    updateEdges()
    reportArea()
  })
  observer.observe(candidates)
  observer.observe(bar)
  window.addEventListener('resize', reportArea)
  document.addEventListener('scroll', reportArea, true)

  ensurePageStyle(StyleId, BarStyle)
  render(null)
  mount()
  observeRebuilds()
  return { render, showState }

  function mount(): void {
    const container = document.getElementById(ContainerId)
    if (container == null || bar.parentElement === container) {
      return
    }

    const background = document.getElementById(BackgroundId)
    container.insertBefore(
      bar,
      background?.parentElement === container ? background : null,
    )
    // A rebuild keeps the bar and the open list as they are; only the anchor moved.
    if (revealPending) revealActive()
    updateEdges()
    reportArea()
  }

  function reportArea(): void {
    const bounds = bar.getBoundingClientRect()
    const viewport = candidates.getBoundingClientRect()
    const area =
      bar.isConnected && innerWidth > 0 && innerHeight > 0
        ? {
            left: bounds.left / innerWidth,
            top: bounds.top / innerHeight,
            right: bounds.right / innerWidth,
            bottom: bounds.bottom / innerHeight,
            scrollX: (viewport.left + viewport.width / 2) / innerWidth,
            scrollY: (viewport.top + viewport.height / 2) / innerHeight,
          }
        : null
    const signature = JSON.stringify(area)
    if (signature !== areaSignature) {
      areaSignature = signature
      reportCandidateArea(area)
    }
  }

  function observeRebuilds(): void {
    const mutation = new MutationObserver(mount)
    mutation.observe(document.documentElement, {
      childList: true,
      subtree: true,
    })
  }
}
