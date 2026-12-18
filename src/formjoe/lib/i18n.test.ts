import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DICT } from './i18n'

const CYR = /[\u0400-\u04FF]/
// Words that read the same in both languages.
const SAME = new Set(['FormJoe', 'Email'])

describe('Bulgarian completeness', () => {
  it('every client string has an English and a Bulgarian version', () => {
    const missing = Object.entries(DICT).filter(([, v]) => {
      const [en, bg] = v as readonly string[]
      return !en?.trim() || !bg?.trim() || (!CYR.test(bg) && !SAME.has(bg))
    })
    expect(missing.map(([k]) => k)).toEqual([])
  })
  it('inline client texts always come with a bg version', () => {
    const dir = path.resolve(__dirname, '../client')
    const bad: string[] = []
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.tsx'))) {
      readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
        if (/\ben: ['`"]/.test(line) && !/\bbg: /.test(line)) bad.push(`${f}:${i + 1}`)
      })
    }
    expect(bad).toEqual([])
  })
})
