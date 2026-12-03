#!/usr/bin/env node

// Compare Acorn and Acorn+TypeScript on the same JavaScript from sibling projects.
import process from 'process'
import { access, readdir, readFile } from 'fs/promises'
import { basename, join } from 'path'
import { fileURLToPath } from 'url'

import { resolveFileTargets } from '../src/core/file-resolver.js'
import { loadIgnore } from '../src/core/ignore.js'
import { parse } from '../src/core/parser.js'

const ITERATIONS = parseInt(process.env.ITERATIONS || '2', 10)
const SAMPLE_SIZE = parseInt(process.env.SAMPLE_SIZE || '10', 10)
const SEED = parseInt(process.env.SEED || '1337', 10)

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const parentDir = fileURLToPath(new URL('../..', import.meta.url))

function seededShuffle(array, seed) {
  const result = [...array]
  let state = seed >>> 0
  const rand = () => {
    state = (1664525 * state + 1013904223) % 0xffffffff
    return state / 0xffffffff
  }
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

async function findCandidateProjects() {
  const entries = await readdir(parentDir, { withFileTypes: true })
  const candidates = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const dir = join(parentDir, entry.name)
    if (entry.name === basename(repoRoot)) continue
    try {
      await access(join(dir, 'package.json'))
      candidates.push(dir)
    } catch {
      /* ignore */
    }
  }
  return candidates
}

function sampleProjects(candidates) {
  if (candidates.length === 0) {
    throw new Error('No candidate projects with package.json found in parent directory')
  }
  const shuffled = seededShuffle(candidates, SEED)
  return shuffled.slice(0, Math.min(SAMPLE_SIZE, shuffled.length))
}

function formatMs(value) {
  return value.toFixed(1).padStart(8)
}

function formatPct(value) {
  return `${value >= 0 ? '+' : ''}${value.toFixed(1).padStart(5)}%`
}

function timeParses(inputs, pathKey) {
  const start = process.hrtime.bigint()
  for (const input of inputs) parse(input.source, { filePath: input[pathKey] })
  return Number(process.hrtime.bigint() - start) / 1e6
}

async function benchmarkProject(dir) {
  const ignore = await loadIgnore({ cwd: dir })
  const files = await resolveFileTargets(['.'], { cwd: dir, ignore })
  const inputs = []
  let skipped = 0

  for (const filePath of files) {
    if (!/\.[cm]?js$/i.test(filePath)) continue
    const source = await readFile(filePath, 'utf8')
    // The extension selects the parser; neither the file nor its contents change.
    const tsPath = `${filePath}.ts`
    try {
      parse(source, { filePath })
      parse(source, { filePath: tsPath })
      inputs.push({ source, filePath, tsPath })
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error
      skipped += 1
    }
  }

  console.log(
    `${basename(dir)}: ${inputs.length} comparable files, ${skipped} parse failures skipped`
  )
  if (inputs.length === 0) return null

  let acorn = 0
  let typescript = 0
  for (let i = 0; i < ITERATIONS; i += 1) {
    acorn += timeParses(inputs, 'filePath')
    typescript += timeParses(inputs, 'tsPath')
  }
  return { dir, acorn: acorn / ITERATIONS, typescript: typescript / ITERATIONS }
}

async function main() {
  const candidates = await findCandidateProjects()
  const projects = sampleProjects(candidates)

  console.log(`Found ${candidates.length} candidate projects; sampling ${projects.length}.`)
  console.log(`ITERATIONS=${ITERATIONS}, SAMPLE_SIZE=${SAMPLE_SIZE}, SEED=${SEED}\n`)

  const results = []
  for (const dir of projects) {
    const result = await benchmarkProject(dir)
    if (result) results.push(result)
  }
  if (results.length === 0) throw new Error('No JavaScript files accepted by both parsers')

  console.log('\nSummary (average parse time per project)')
  console.log('project'.padEnd(28), 'acorn ms', 'ts ms', 'diff ms', 'overhead')
  for (const { dir, acorn, typescript } of results) {
    const diff = typescript - acorn
    console.log(
      basename(dir).padEnd(28),
      formatMs(acorn),
      formatMs(typescript),
      formatMs(diff),
      formatPct((diff / acorn) * 100)
    )
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
