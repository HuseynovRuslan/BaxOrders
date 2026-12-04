import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation, useMatches } from 'react-router'
import {
  BarChart3, ChevronDown, ChevronsLeft, ChevronsRight, FileSpreadsheet, LayoutDashboard, MapPinned, Menu, Moon, Package, Sun, X, type LucideIcon,
} from 'lucide-react'
import { YEARS } from '../data/model'
import { useThemeChoice, type Theme } from '../ui/theme'
import { latestYear } from '../overview/metrics'
import { overviewLinks } from '../overview/links'
import './exec.css'

/*
 * The application's frame (Konsept A.3): a navy sidebar and the page, on every screen — the overview, «Hesabat», the
 * year screens («İllər»; «Müdiriyyət» until the owner renamed it, 2026-12-04), the areas map and «Mallar». The year
 * screens bring their own inner frame (`Shell`: its toolbar, its page column and its footer) and their own look; this
 * frame only puts the sidebar beside them. Their routes say so with `handle: { frame: 'year' }`, and then the page
 * column is theirs, outside the executive tokens. The sidebar folds to a rail of icons on a desktop (remembered in this
 * browser) and becomes a menu behind a button below 1280 px: the year screens were laid out for the whole width, and
 * beside a sidebar they keep enough of it only from there on (at 1100 px their month figures would run into each
 * other). On a phone (below 768 px) the sections are a dock at the bottom of the screen, within the thumb's reach
 * (owner, 2026-12-04), and the top bar keeps the name and the theme.
 */

/** Set on a route whose screens draw their own page column (the year screens' `Shell`). */
export interface FrameHandle {
  frame?: 'year'
}

const collapseKey = 'baxorders-sidebar'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(collapseKey) === 'yığılıb'
  } catch {
    return false
  }
}

/**
 * Whether a media query holds, following it as the window changes. Without `matchMedia` (the tests' document) it is
 * false, so what only a phone shows is not drawn there.
 */
function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const media = window.matchMedia?.(query)
    if (!media) return
    const follow = () => setMatches(media.matches)
    follow()
    media.addEventListener('change', follow)
    return () => media.removeEventListener('change', follow)
  }, [query])
  return matches
}

type Section = 'home' | 'report' | 'years' | 'map' | 'products'

/** Where an address sits in the sidebar, and the year it is about (a year screen, a month, the analysis, «Mallar»). */
export function placeOf(pathname: string): { section: Section | null; year: number | null } {
  if (pathname === '/') return { section: 'home', year: null }
  const [first, second] = pathname.split('/').filter(Boolean)
  if (first === 'xerite') return { section: 'map', year: null }
  if (first === 'hesabat') return { section: 'report', year: null }
  const year = Number(first)
  if (!YEARS.includes(year)) return { section: null, year: null }
  return { section: second === 'mallar' ? 'products' : 'years', year }
}

export function ExecLayout() {
  const location = useLocation()
  const yearFrame = useMatches().some((match) => (match.handle as FrameHandle | undefined)?.frame === 'year')
  const [collapsed, setCollapsed] = useState(readCollapsed)
  const [menuOpen, setMenuOpen] = useState(false)
  const phone = useMedia('(max-width: 767.98px)')
  const menuButton = useRef<HTMLButtonElement>(null)
  const closeMenu = useCallback(() => { setMenuOpen(false); menuButton.current?.focus() }, [])

  // A new place moves the focus to its heading (every screen's is #page-title) and closes the phone menu.
  useEffect(() => {
    setMenuOpen(false)
    const frame = requestAnimationFrame(() => document.getElementById('page-title')?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [location.pathname])

  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    try {
      window.localStorage.setItem(collapseKey, next ? 'yığılıb' : 'açıq')
    } catch {
      // Not remembered this time; the choice still holds for this visit.
    }
  }

  return (
    // The executive tokens colour the whole page of the new screens; on a year screen only the sidebar's parts carry
    // them (`exec contents` adds no box), so the year screen's own colours, type and focus rings stay its own.
    <div className={`${yearFrame ? '' : 'exec '}min-h-dvh xl:flex`}>
      <div className="exec contents">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-[1000] focus:rounded-md focus:bg-(--x-surface) focus:px-3 focus:py-2 focus:text-(--x-ink)">
          Əsas məzmuna keç
        </a>

        {/* Desktop: the sidebar in the page's flow, wide or folded to its icons. */}
        {/* The navy runs the page's whole height; the menu inside it stays in view while the page scrolls. */}
        <div className="hidden shrink-0 border-r border-(--x-side-line) bg-(--x-side) xl:block">
          <aside
            aria-label="Əsas naviqasiya"
            className={`sticky top-0 flex h-dvh flex-col text-(--x-side-ink) transition-[width] duration-200 motion-reduce:transition-none ${collapsed ? 'w-[76px]' : 'w-[248px]'}`}
          >
            <SidebarBody place="side" collapsed={collapsed} onToggle={toggleCollapsed} />
          </aside>
        </div>

        {/* Below 1280 px: a top bar, and the same sidebar as a menu over the page. */}
        <div className="sticky top-0 z-[900] flex h-14 items-center justify-between gap-3 border-b border-(--x-side-line) bg-(--x-side) px-4 text-(--x-side-ink) xl:hidden">
          <Brand />
          {phone ? <ThemeSwitch compact /> : <button
            ref={menuButton}
            type="button"
            aria-expanded={menuOpen}
            aria-controls="exec-menu"
            onClick={() => setMenuOpen(true)}
            className="grid size-11 place-items-center rounded-lg hover:bg-(--x-side-2)"
          >
            <Menu aria-hidden="true" className="size-5" />
            <span className="sr-only">Menyunu aç</span>
          </button>}
        </div>
        {menuOpen && !phone && <MobileMenu onClose={closeMenu} />}
        {phone && <Dock />}
      </div>

      {/* On a phone the page ends above the dock, so its last line is never under it. */}
      <div className={`app-canvas min-w-0 flex-1${phone ? ' pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]' : ''}`}>
        {yearFrame ? <Outlet /> : (
          <main id="main" className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 px-4 pb-14 pt-5 sm:px-6 lg:px-8 lg:pt-7">
            <Outlet />
          </main>
        )}
      </div>
      <ScrollRestoration />
    </div>
  )
}

/** «Hesabat» of the year on screen; the latest year's, the page's own default, carries no year. */
const reportLink = (year: number | null, latest: number) => overviewLinks.report(year === null || year === latest ? undefined : year)

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="flex min-h-11 items-center gap-2.5 rounded-lg" aria-label={compact ? 'BaxOrders — ümumi baxış' : undefined}>
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-white">
        <svg viewBox="0 0 24 24" className="size-5">
          <rect x="4" y="13" width="3.5" height="7" rx="1" fill="#0e9384" />
          <rect x="10.25" y="8" width="3.5" height="12" rx="1" fill="#10243a" />
          <rect x="16.5" y="4" width="3.5" height="16" rx="1" fill="#10243a" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col">
          <span className="text-[19px] font-extrabold leading-tight tracking-[-0.01em] text-white">BaxOrders</span>
          <span className="text-xs font-semibold text-(--x-side-muted)">Rəhbərlik paneli</span>
        </span>
      )}
    </Link>
  )
}

function SidebarBody({ place, collapsed, onToggle, onNavigate }: {
  /** Which copy of the sidebar this is (the desktop column or the phone menu): their ids must differ. */
  place: 'side' | 'menu'
  collapsed: boolean
  onToggle?: () => void
  onNavigate?: () => void
}) {
  const { pathname } = useLocation()
  const { section, year } = placeOf(pathname)
  const latest = latestYear()
  return (
    <div className="flex h-full flex-col px-3 pb-4 pt-5">
      <div className={`flex items-center ${collapsed ? 'justify-center' : 'px-2'}`}>
        <Brand compact={collapsed} />
      </div>
      <div aria-hidden="true" className="mx-2 mb-4 mt-5 border-t border-(--x-side-line)" />
      {/* Folded, the list is short and shows each name in a tip beside the rail, so it does not scroll (a scrolling box
          would cut the tips off). */}
      <nav aria-label="Bölmələr" className={collapsed ? '' : 'min-h-0 overflow-y-auto'}>
        <ul className="flex flex-col gap-1">
          <li>
            <NavRow to="/" label="Ümumi baxış" Icon={BarChart3} active={section === 'home'} current={pathname === '/' ? 'page' : undefined} collapsed={collapsed} onNavigate={onNavigate} />
          </li>
          <li>
            {/* The report of the year on screen, or of the latest year. */}
            <NavRow
              to={reportLink(year, latest)}
              label="Hesabat"
              Icon={FileSpreadsheet}
              active={section === 'report'}
              current={section === 'report' ? 'page' : undefined}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          </li>
          <li>
            <YearsGroup listId={`${place}-years`} section={section} year={year} pathname={pathname} collapsed={collapsed} onNavigate={onNavigate} />
          </li>
          <li>
            <NavRow to="/xerite" label="Ərazilər xəritəsi" Icon={MapPinned} active={section === 'map'} current={section === 'map' ? 'page' : undefined} collapsed={collapsed} onNavigate={onNavigate} />
          </li>
          <li>
            {/* The catalogue of the year on screen, or of the latest year. */}
            <NavRow
              to={overviewLinks.products(year ?? latest)}
              label="Mallar"
              Icon={Package}
              active={section === 'products'}
              current={section === 'products' ? 'page' : undefined}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          </li>
        </ul>
      </nav>

      <div className={`mt-auto flex flex-col pt-4 ${collapsed ? 'items-center gap-2' : 'gap-3'}`}>
        {onToggle && (collapsed ? (
          <span className="group relative">
            <button
              type="button"
              onClick={onToggle}
              aria-label="Paneli aç"
              className="grid size-11 place-items-center rounded-xl text-(--x-side-muted) transition-colors hover:bg-(--x-side-2)/70 hover:text-white"
            >
              <ChevronsRight aria-hidden="true" className="size-5" />
            </button>
            <RailTip>Paneli aç</RailTip>
          </span>
        ) : (
          <button
            type="button"
            onClick={onToggle}
            aria-label="Paneli yığ"
            title="Paneli yığ"
            className="flex min-h-10 items-center gap-2 rounded-[10px] px-3 text-sm font-semibold text-(--x-side-muted) hover:bg-(--x-side-2)/60 hover:text-white"
          >
            <ChevronsLeft aria-hidden="true" className="size-5" />Paneli yığ
          </button>
        ))}
        <ThemeSwitch compact={collapsed} rail={collapsed} />
      </div>
    </div>
  )
}

/**
 * One top-level destination: the teal bar and the lit row mark the section the page belongs to. A section whose open
 * list already lights the page's own row (a year under «İllər») keeps only its white name and teal icon, so one
 * row is lit, not two.
 */
/** A name beside the folded rail, under the pointer or the keyboard's focus: the rail's icons say what they are. */
function RailTip({ children }: { children: ReactNode }) {
  return <span aria-hidden="true" className="x-rail-tip">{children}</span>
}

/** The mark on the rail's edge beside the lit tile: the section the page belongs to. */
const railMark = <span aria-hidden="true" className="absolute -left-3 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-(--x-side-accent)" />

function NavRow({ to, label, Icon, active, lit = active, current, collapsed, onNavigate, trailing, toggle }: {
  to: string
  label: string
  Icon: LucideIcon
  active: boolean
  lit?: boolean
  current?: 'page' | 'true'
  collapsed: boolean
  onNavigate?: () => void
  trailing?: ReactNode
  /** Folded only: the tile opens and closes the list under it instead of going to its page. */
  toggle?: { open: boolean; controls: string; onToggle: () => void }
}) {
  if (collapsed) {
    // Folded: one square tile per section, its name in a tip; the lit one is ringed and marked on the rail's edge.
    const tile = lit
      ? 'bg-(--x-side-2) text-white shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--x-side-accent)_40%,transparent),0_6px_16px_-8px_rgb(0_0_0/0.6)]'
      : 'text-(--x-side-ink) hover:bg-(--x-side-2)/70 hover:text-white'
    return (
      <div className="group relative flex justify-center">
        {lit && railMark}
        {toggle ? (
          <button
            type="button"
            aria-expanded={toggle.open}
            aria-controls={toggle.controls}
            aria-current={current}
            onClick={toggle.onToggle}
            className={`relative grid size-11 place-items-center rounded-xl transition-colors ${tile}`}
          >
            <Icon aria-hidden="true" strokeWidth={2.1} className={`size-5 ${active ? 'text-(--x-side-accent)' : 'text-(--x-side-muted) group-hover:text-white'}`} />
            <span className="sr-only">{label}</span>
            {/* A small chevron in the corner: the tile opens something, and says which way it will go. */}
            <ChevronDown aria-hidden="true" strokeWidth={2.6} className={`x-rail-caret absolute bottom-[3px] right-[3px] size-3 text-(--x-side-muted) ${toggle.open ? 'rotate-180' : ''}`} />
          </button>
        ) : (
          <Link to={to} aria-current={current} onClick={onNavigate} className={`grid size-11 place-items-center rounded-xl transition-colors ${tile}`}>
            <Icon aria-hidden="true" strokeWidth={2.1} className={`size-5 ${active ? 'text-(--x-side-accent)' : 'text-(--x-side-muted) group-hover:text-white'}`} />
            <span className="sr-only">{label}</span>
          </Link>
        )}
        <RailTip>{label}</RailTip>
      </div>
    )
  }
  const tone = lit ? 'bg-(--x-side-2) text-white' : active ? 'text-white hover:bg-(--x-side-2)/60' : 'text-(--x-side-ink) hover:bg-(--x-side-2)/60 hover:text-white'
  return (
    <div className={`group relative flex items-center rounded-[10px] transition-colors ${tone}`}>
      {lit && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-(--x-side-accent)" />}
      <Link
        to={to}
        aria-current={current}
        onClick={onNavigate}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-[10px] px-3 text-[15px] font-semibold"
      >
        <Icon aria-hidden="true" strokeWidth={2.1} className={`size-5 shrink-0 ${active ? 'text-(--x-side-accent)' : 'text-(--x-side-muted) group-hover:text-white'}`} />
        <span className="truncate">{label}</span>
      </Link>
      {trailing}
    </div>
  )
}

/**
 * «İllər» (owner, 2026-12-04; «Müdiriyyət» before): the year screens. The name opens the latest year; the chevron
 * beside it — a control of its own — shows or hides every year the data has, newest first, so a new year appears here
 * by itself. On a year screen the list opens and its year is lit; the year switch on the screen itself stays as it was.
 * Folded to a rail, the icon itself opens and closes the years (owner, 2026-12-04): they unfold slowly in a tray of
 * their own under it, one after another. One thing is lit: the year on screen while the tray is open, the icon while it
 * is closed.
 */
function YearsGroup({ listId, section, year, pathname, collapsed, onNavigate }: {
  /** A fixed id, not useId(): a generated one here would renumber the ids of every screen drawn after the sidebar. */
  listId: string
  section: Section | null
  year: number | null
  pathname: string
  collapsed: boolean
  onNavigate?: () => void
}) {
  const inside = section === 'years'
  const [open, setOpen] = useState(inside)
  // Arriving on a year screen opens the list, so the year on screen is in sight.
  useEffect(() => {
    if (inside) setOpen(true)
  }, [inside, year])
  const years = [...YEARS].reverse()
  const latest = latestYear()

  return (
    <>
      <NavRow
        to={overviewLinks.year(latest)}
        label="İllər"
        Icon={LayoutDashboard}
        active={inside}
        lit={inside && !open}
        current={inside ? 'true' : undefined}
        collapsed={collapsed}
        onNavigate={onNavigate}
        toggle={collapsed && years.length > 0 ? { open, controls: `${listId}-rail`, onToggle: () => setOpen((value) => !value) } : undefined}
        trailing={years.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            aria-label={open ? 'İlləri gizlət' : 'İlləri göstər'}
            title={open ? 'İlləri gizlət' : 'İlləri göstər'}
            onClick={() => setOpen((value) => !value)}
            className="mr-1 grid size-9 shrink-0 place-items-center rounded-lg text-(--x-side-muted) transition-colors hover:bg-white/10 hover:text-white"
          >
            <ChevronDown aria-hidden="true" strokeWidth={2.2} className={`size-4 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
          </button>
        )}
      />

      {collapsed ? (
        // Folds by its height (`x-rail-years`), out of reach while folded; each year comes in a moment after the one above.
        <div id={`${listId}-rail`} inert={!open} aria-hidden={!open || undefined} data-open={open || undefined} className="x-rail-years mx-auto w-[52px]">
          <div className="x-rail-years-clip">
        <ul aria-label="İllər" className="mt-1.5 flex flex-col gap-0.5 rounded-[14px] border border-(--x-side-line) bg-black/15 p-1">
          {years.map((item, index) => {
            const selected = inside && item === year
            return (
              <li key={item} className="group relative" style={{ '--i': index } as CSSProperties}>
                {selected && <span aria-hidden="true" className="absolute -left-[17px] top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-(--x-side-accent)" />}
                <Link
                  to={overviewLinks.year(item)}
                  onClick={onNavigate}
                  aria-label={`${item} · İllik icmal`}
                  aria-current={selected ? (pathname === `/${item}` ? 'page' : 'true') : undefined}
                  className={`tnum grid h-7 place-items-center rounded-[10px] text-[12.5px] font-bold tracking-[0.01em] transition-colors ${
                    selected ? 'bg-(--x-side-accent) text-(--x-side) shadow-[0_4px_12px_-6px_var(--x-side-accent)]' : 'text-(--x-side-muted) hover:bg-white/[0.07] hover:text-white'
                  }`}
                >
                  {item}
                </Link>
                <RailTip>{item} · İllik icmal</RailTip>
              </li>
            )
          })}
        </ul>
          </div>
        </div>
      ) : (
        // The list folds by its height (the grid row), and is out of reach while folded.
        <div
          id={listId}
          inert={!open}
          aria-hidden={!open || undefined}
          className={`grid transition-[grid-template-rows,visibility] duration-200 motion-reduce:transition-none ${open ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'}`}
        >
          <ul aria-label="İllik icmallar" className="ml-[21px] flex min-h-0 flex-col gap-0.5 overflow-hidden border-l border-(--x-side-line) pl-2.5">
            {years.map((item, index) => {
              const selected = inside && item === year
              return (
                <li key={item} className={index === 0 ? 'pt-1' : index === years.length - 1 ? 'pb-1' : undefined}>
                  <Link
                    to={overviewLinks.year(item)}
                    onClick={onNavigate}
                    aria-current={selected ? (pathname === `/${item}` ? 'page' : 'true') : undefined}
                    className={`relative flex min-h-10 items-center gap-2 rounded-lg px-3 text-[14px] transition-colors ${
                      selected ? 'bg-(--x-side-2) text-white' : 'text-(--x-side-ink) hover:bg-(--x-side-2)/60 hover:text-white'
                    }`}
                  >
                    {/* The year on screen is marked on the list's line as well as by its lit row. */}
                    {selected && <span aria-hidden="true" className="absolute -left-[12px] top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-(--x-side-accent)" />}
                    {/* The spaces keep the name «2026 İllik icmal» for a screen reader; the flex row ignores them. */}
                    <span className="tnum font-bold">{item}</span>{' '}
                    <span aria-hidden="true" className="text-(--x-side-muted)">·</span>{' '}
                    <span className={selected ? 'text-white/85' : 'text-(--x-side-muted)'}>İllik icmal</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </>
  )
}

/** Light or dark for every screen — the app's own choice, as on the year screens — in the sidebar's navy. */
function ThemeSwitch({ compact, rail = false }: { compact: boolean; rail?: boolean }) {
  const [theme, choose] = useThemeChoice()
  const options: { value: Theme; label: string; Icon: LucideIcon }[] = [
    { value: 'light', label: 'Açıq', Icon: Sun },
    { value: 'dark', label: 'Tünd', Icon: Moon },
  ]
  if (compact) {
    const next = theme === 'dark' ? options[0] : options[1]
    const button = (
      <button
        type="button"
        onClick={() => choose(next.value)}
        aria-label={`${next.label} mövzuya keç`}
        title={rail ? undefined : `${next.label} mövzu`}
        className={`grid size-11 place-items-center rounded-full border border-(--x-side-line) text-(--x-side-ink) transition-colors hover:bg-(--x-side-2) ${rail ? 'mx-auto' : ''}`}
      >
        <next.Icon aria-hidden="true" className="size-4" />
      </button>
    )
    return rail ? <span className="group relative">{button}<RailTip>{next.label} mövzu</RailTip></span> : button
  }
  return (
    <div role="group" aria-label="Mövzu" className="grid grid-cols-2 rounded-full border border-(--x-side-line) p-1">
      {options.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => choose(value)}
          className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-colors ${
            theme === value ? 'bg-white text-[#10243a]' : 'text-(--x-side-ink) hover:text-white'
          }`}
        >
          <Icon aria-hidden="true" className="size-4" strokeWidth={2.2} />
          {label}
        </button>
      ))}
    </div>
  )
}

/**
 * The sections on a phone: a dock floating at the bottom, within the thumb's reach (owner, 2026-12-04, after a mobile
 * reference). The section the page belongs to is a teal capsule with its name; the others are icons, named for a
 * screen reader. «İllər» opens the year on screen, or the latest one; «Hesabat» that year's report.
 */
function Dock() {
  const { pathname } = useLocation()
  const { section, year } = placeOf(pathname)
  const latest = latestYear()
  const items: { section: Section; to: string; label: string; Icon: LucideIcon }[] = [
    { section: 'home', to: '/', label: 'Ümumi baxış', Icon: BarChart3 },
    { section: 'report', to: reportLink(year, latest), label: 'Hesabat', Icon: FileSpreadsheet },
    { section: 'years', to: overviewLinks.year(year ?? latest), label: 'İllər', Icon: LayoutDashboard },
    { section: 'map', to: '/xerite', label: 'Xəritə', Icon: MapPinned },
    { section: 'products', to: overviewLinks.products(year ?? latest), label: 'Mallar', Icon: Package },
  ]
  return (
    <nav aria-label="Bölmələr" className="pointer-events-none fixed inset-x-0 bottom-0 z-[850] flex justify-center px-3 pb-[max(12px,env(safe-area-inset-bottom,0px))]">
      <ul className="x-dock pointer-events-auto flex items-center gap-1 rounded-full p-1.5">
        {items.map(({ section: place, to, label, Icon }) => {
          const here = section === place
          const exact = place === 'years' ? pathname === to.split('?')[0] : here
          return (
            <li key={place}>
              <Link
                to={to}
                aria-current={here ? (exact ? 'page' : 'true') : undefined}
                aria-label={here ? undefined : label}
                className={`flex h-12 items-center justify-center rounded-full transition-[background-color,color,padding] duration-200 motion-reduce:transition-none ${
                  here ? 'gap-2 bg-(--x-side-accent) pl-4 pr-5 text-(--x-side)' : 'w-12 text-(--x-side-muted) hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                <Icon aria-hidden="true" strokeWidth={here ? 2.4 : 2.1} className="size-5 shrink-0" />
                {here && <span className="whitespace-nowrap text-[14px] font-extrabold tracking-[-0.01em]">{label}</span>}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

/** The sidebar over the page on a narrow screen: Escape, the backdrop and the close button put it away. */
function MobileMenu({ onClose }: { onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('a, button')?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[1000] xl:hidden">
      <button type="button" aria-label="Menyunu bağla" onClick={onClose} className="absolute inset-0 bg-black/50" tabIndex={-1} />
      <div
        id="exec-menu"
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Menyu"
        className="x-slide-in absolute inset-y-0 left-0 flex w-[min(300px,86vw)] flex-col overflow-y-auto bg-(--x-side) text-(--x-side-ink) shadow-2xl"
      >
        <button type="button" onClick={onClose} className="absolute right-3 top-4 z-10 grid size-10 place-items-center rounded-lg hover:bg-(--x-side-2)">
          <X aria-hidden="true" className="size-5" />
          <span className="sr-only">Menyunu bağla</span>
        </button>
        <SidebarBody place="menu" collapsed={false} onNavigate={onClose} />
      </div>
    </div>
  )
}
