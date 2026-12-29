import { equal, match, ok } from 'node:assert'
import { describe, test } from 'node:test'
import { setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'

import { nanoid, urlAlphabet } from '../index.js'

describe('pool pollution', () => {
  test(`generates large IDs`, () => {
    try {
      nanoid(1000)
    } catch {}
    try {
      nanoid(500)
    } catch {}
    let id = nanoid(100)
    equal(id.length, 100)
    for (let char of id) {
      match(urlAlphabet, new RegExp(char, 'g'))
    }
  })

  test('does not keep the pool in memory by a saved ID', () => {
    setFlagsFromString('--expose-gc')
    let gc = runInNewContext('gc')
    let saved = []
    gc()
    let before = process.memoryUsage().heapUsed
    for (let i = 0; i < 1000; i++) {
      saved.push(nanoid())
      // Skip more IDs than a single pool can have
      for (let j = 0; j < 2000; j++) nanoid()
    }
    gc()
    let perId = (process.memoryUsage().heapUsed - before) / saved.length
    ok(perId < 1024, `${Math.round(perId)} bytes per ID`)
  })
})
