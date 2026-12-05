import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'
import { newListId, useAnchoredList } from './anchoredList'
import './select.css'

/*
 * The dropdown for several choices at once (owner, 2026-12-05: «Obyekt qrupu» in «Hesabat», «rəhbərlik belə istəyir»),
 * drawn and placed as the app's one dropdown (Select) is, its choices boxes to tick. The first choice is «all», that is
 * none of the others; a tick on another adds it, a second tick takes it away, and the list stays open for the next one.
 * Ticking every choice is «all» again, and so is taking the last one away. The focus stays on the control and the list
 * follows it with `aria-activedescendant`: arrow keys, Home and End move, Space or Enter ticks, typing a name moves to
 * it, Escape or Tab closes, and so does a press outside.
 */

export interface MultiOption {
  value: string
  label: string
  /** Muted text at the end of the row, such as the choice's amount. */
  meta?: string
}

interface MultiSelectProps {
  /** The chosen values; none is «all». */
  values: readonly string[]
  options: readonly MultiOption[]
  onChange: (values: string[]) => void
  /** The control's name, for a screen reader (and the list's). */
  label: string
  /** The first choice, none of the others: «Bütün obyektlər». */
  allLabel: string
  allMeta?: string
  /** The closed control's text for several choices: «2 qrup». */
  many: (count: number) => string
  icon?: LucideIcon
  /** A muted name inside the control, before the value: «Obyekt qrupu:». */
  prefix?: string
  className?: string
}

export function MultiSelect({ values, options, onChange, label, allLabel, allMeta, many, icon: Icon, prefix, className = '' }: MultiSelectProps) {
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const base = useRef('')
  if (!base.current) base.current = newListId('dd')
  const listId = `${base.current}-list`
  const optionId = (index: number) => `${base.current}-o${index}`

  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const typed = useRef({ text: '', at: 0 })

  // Row 0 is «all»; row i is options[i - 1].
  const rows = [{ value: '', label: allLabel, meta: allMeta }, ...options]
  const chosen = options.filter((option) => values.includes(option.value))
  const isChecked = (index: number) => (index === 0 ? chosen.length === 0 : values.includes(rows[index].value))
  const clamp = (index: number) => Math.max(0, Math.min(rows.length - 1, index))

  function show(at?: number) {
    if (!trigger.current) return
    setActive(at ?? 0)
    setOpen(true)
  }
  const hide = () => setOpen(false)

  function toggle(index: number) {
    if (index === 0) {
      if (chosen.length > 0) onChange([])
      return
    }
    const value = rows[index].value
    const next = options.map((option) => option.value).filter((item) => (item === value ? !values.includes(item) : values.includes(item)))
    onChange(next.length === options.length ? [] : next)
  }

  /** Typing a name moves to the next row that starts with it; a pause starts a new name. */
  function match(key: string) {
    const now = Date.now()
    const text = now - typed.current.at > 700 ? key : typed.current.text + key
    typed.current = { text, at: now }
    const wanted = text.toLocaleLowerCase('az')
    const start = text.length === 1 ? active + 1 : active
    for (let step = 0; step < rows.length; step++) {
      const index = (start + step) % rows.length
      if (rows[index].label.toLocaleLowerCase('az').startsWith(wanted)) return index
    }
    return -1
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event
    const printable = key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ') {
        event.preventDefault()
        show()
      } else if (printable) {
        event.preventDefault()
        const found = match(key)
        show(found >= 0 ? found : undefined)
      }
      return
    }
    switch (key) {
      case 'ArrowDown': event.preventDefault(); setActive((at) => clamp(at + 1)); return
      case 'ArrowUp': event.preventDefault(); setActive((at) => clamp(at - 1)); return
      case 'Home': event.preventDefault(); setActive(0); return
      case 'End': event.preventDefault(); setActive(rows.length - 1); return
      case 'Enter': event.preventDefault(); toggle(active); return
      case ' ':
        event.preventDefault()
        // A space inside a name being typed is part of the name.
        if (Date.now() - typed.current.at < 700 && typed.current.text) {
          const found = match(' ')
          if (found >= 0) setActive(found)
        } else toggle(active)
        return
      // Closes the list only: not the dialog or the menu around it.
      case 'Escape': event.preventDefault(); event.stopPropagation(); hide(); return
      case 'Tab': hide(); return
    }
    if (printable) {
      event.preventDefault()
      const found = match(key)
      if (found >= 0) setActive(found)
    }
  }

  const { host, placed, style } = useAnchoredList(open, trigger, list, hide)

  // The active row stays in sight as the keys move it.
  useEffect(() => {
    if (open && placed) document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' })
  }, [open, placed, active]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = chosen.length === 0 ? allLabel : chosen.length === 1 ? chosen[0].label : many(chosen.length)
  const row = (index: number) => {
    const item = rows[index]
    const checked = isChecked(index)
    return (
      <div
        key={item.value || '*'}
        id={optionId(index)}
        role="option"
        aria-selected={checked}
        data-active={index === active ? '' : undefined}
        className="dd-option"
        onMouseMove={() => { if (index !== active) setActive(index) }}
        onClick={() => { setActive(index); toggle(index) }}
      >
        <span aria-hidden="true" className="dd-box" data-checked={checked ? '' : undefined}>
          <Check strokeWidth={3.2} />
        </span>
        <span className="dd-option-label">{item.label}</span>
        {item.meta && <span className="dd-option-meta">{item.meta}</span>}
      </div>
    )
  }
  const menu = open && host && createPortal(
    <div
      ref={list}
      id={listId}
      role="listbox"
      aria-label={label}
      aria-multiselectable="true"
      className="dd-menu"
      data-measuring={placed ? undefined : ''}
      style={style}
      // The focus stays on the control while the mouse ticks.
      onMouseDown={(event) => event.preventDefault()}
    >
      {row(0)}
      {/* A line under «all»: the choices it stands for follow. */}
      <div role="presentation" className="dd-multi-group">
        {options.map((_, index) => row(index + 1))}
      </div>
    </div>,
    host,
  )

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        title={chosen.length > 1 ? chosen.map((option) => option.label).join(', ') : undefined}
        onClick={() => (open ? hide() : show())}
        onKeyDown={onKeyDown}
        // A Space released on the control must not click it again after the keys above have handled it.
        onKeyUp={(event) => { if (event.key === ' ') event.preventDefault() }}
        className={`dd-trigger ${className}`}
      >
        {Icon && <Icon aria-hidden="true" className="dd-icon" strokeWidth={2} />}
        {prefix && <span className="dd-prefix">{prefix}</span>}
        <span className="dd-value">{shown}</span>
        <ChevronDown aria-hidden="true" className="dd-chevron" strokeWidth={2.2} />
      </button>
      {menu}
    </>
  )
}
