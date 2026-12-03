import assert from 'node:assert/strict'
import { analyze } from 'lunte'

const invalid = await analyze({ source: 'missingGlobal\n', sourceFile: 'bad.js' })
assert.ok(invalid.diagnostics.some((d) => d.ruleId === 'no-undef'))

const valid = await analyze({ source: 'console.log(1)\n', sourceFile: 'good.js' })
assert.equal(valid.diagnostics.length, 0)

const ts = await analyze({ source: 'export const value: number = 1\n', sourceFile: 'good.ts' })
assert.equal(ts.diagnostics.length, 0)

const json = await analyze({ source: '{"value":1}\n', sourceFile: 'good.json' })
assert.equal(json.diagnostics.length, 0)
