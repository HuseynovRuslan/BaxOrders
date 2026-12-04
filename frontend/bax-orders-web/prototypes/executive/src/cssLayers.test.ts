/*
 * Cascade layers rank by where they are first named, across every stylesheet of the page. The build splits the styles
 * into chunks, and a chunk can reach the browser before Tailwind's own: a file that opens with `@layer components { … }`
 * then names `components` first, below Tailwind's `base`, and the reset wins over it (the dropdowns lost their border
 * and ground on the built site, 2026-12-04, while the dev server looked right). So every file that writes into
 * Tailwind's layers, other than the one that imports Tailwind, names the whole order before its first layer.
 */
const ORDER = '@layer properties, theme, base, components, utilities;'

// The test runner hands every stylesheet over empty, `?raw` too, so the names come from the glob and the text from disk.
const names = Object.keys(import.meta.glob('./**/*.css'))
const { readFileSync } = (globalThis as unknown as {
  process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: URL, encoding: 'utf8'): string } }
}).process.getBuiltinModule('node:fs')

describe('stylesheets and Tailwind’s layer order', () => {
  it('finds the stylesheets', () => {
    expect(names).toEqual(expect.arrayContaining(['./ui/select.css', './exec/exec.css', './styles.css']))
  })

  for (const name of names) {
    const css = readFileSync(new URL(name, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    if (/@import\s+["']tailwindcss["']/.test(css) || !css.includes('@layer')) continue
    it(`${name} names Tailwind’s layer order before its first layer`, () => {
      const first = css.slice(css.indexOf('@layer')).split(/[;{]/)[0]
      expect(`${first.replace(/\s+/g, ' ').trim()};`).toBe(ORDER)
    })
  }
})
