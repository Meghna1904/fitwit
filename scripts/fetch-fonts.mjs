import { mkdir, readFile, writeFile } from 'node:fs/promises'

const directory = new URL('../public/fonts/', import.meta.url)
const fonts = {
  'clash-display-variable.woff2': 'https://cdn.fontshare.com/wf/DK2FOA46SRWJ5HXWWU5TK4N4CMHYD236/FPEAXZZSH5L2K5MTJFRIWD2MC32IJMN3/THOOS4VOCKT7H2XEB27NQDYM2NYS4AAR.woff2',
  'satoshi-variable.woff2': 'https://cdn.fontshare.com/wf/NWBQYJIM7GCZ5XWD7D26ARB3VDY55ZRT/K63EV2KZIGKLE7RANQ2U42S6SVHU5RJ7/X6XYTKIVDUW7GZTZPZNN4EUM5KH54KHF.woff2',
}

const isWoff2 = (bytes) => bytes.subarray(0, 4).toString('ascii') === 'wOF2' && bytes.length > 48

await mkdir(directory, { recursive: true })
await Promise.all(Object.entries(fonts).map(async ([name, url]) => {
  const destination = new URL(name, directory)
  const cached = await readFile(destination).catch((error) => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (cached && isWoff2(cached)) return
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`Fontshare returned ${response.status} for ${name}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!isWoff2(bytes)) throw new Error(`Fontshare returned an invalid WOFF2 for ${name}`)
  await writeFile(destination, bytes)
}))
