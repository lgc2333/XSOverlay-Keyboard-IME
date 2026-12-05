export function Dropdown(
  parent: HTMLElement,
  direction: 'up' | 'down',
  options: string[],
  selectedIndex: number,
  optionsHeight: number,
  maxOptionsToShow: number,
  width: number,
  height: number,
  scale: number,
  showIndicators: boolean,
  config: { closeOnMouseLeave: boolean; autoFlip: boolean },
): {
  button: HTMLButtonElement
  dropdown: HTMLElement
  close: () => void
  setIndex: (index: number) => void
  onChange: (callback: (label: string, index: number) => void) => void
}
