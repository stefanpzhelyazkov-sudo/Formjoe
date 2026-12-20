/**
 * Items added by an import keep a small "imported" tag in the lists until someone opens and saves
 * them, so staff can see what came from their files. Kept on this device; ids are unique across venues.
 */
const KEY = 'formjoe:imported'

function read(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

function write(s: Set<string>) {
  try {
    localStorage.setItem(KEY, JSON.stringify([...s].slice(-2000)))
  } catch {
    /* not remembered */
  }
}

export const isImported = (id: string) => read().has(id)

export function rememberImported(ids: string[]) {
  const s = read()
  for (const id of ids) s.add(id)
  write(s)
}

export function forgetImported(ids: string[]) {
  const s = read()
  for (const id of ids) s.delete(id)
  write(s)
}
