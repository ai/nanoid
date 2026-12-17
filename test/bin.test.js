import { equal, match, rejects } from 'node:assert'
import child from 'node:child_process'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

let exec = promisify(child.exec)

const BIN = join(fileURLToPath(import.meta.url), '..', '..', 'bin', 'nanoid.js')

describe('CLI', () => {
  test('prints unique ID', async () => {
    let { stderr, stdout } = await exec(`node "${BIN}"`)
    equal(stderr, '')
    match(stdout, /^[\w-]{21}\n$/)
  })

  test('uses size', async () => {
    let { stderr, stdout } = await exec(`node "${BIN}" --size 10`)
    equal(stderr, '')
    match(stdout, /^[\w-]{10}\n$/)
  })

  test('uses alphabet', async () => {
    let { stderr, stdout } = await exec(
      `node "${BIN}" --alphabet abc --size 15`
    )
    equal(stderr, '')
    match(stdout, /^[abc]{15}\n$/)
  })

  test('uses astral alphabet', async () => {
    let { stderr, stdout } = await exec(
      `node "${BIN}" --alphabet 😀😃 --size 10`
    )
    equal(stderr, '')
    equal(Array.from(stdout.trim()).length, 10)
    match(stdout, /^[😀😃]+\n$/u)
  })

  test('accepts 256 astral symbols', async () => {
    let alphabet = Array.from({ length: 256 }, (_, i) =>
      String.fromCodePoint(0x1f600 + i)
    ).join('')
    let { stderr, stdout } = await exec(
      `node "${BIN}" --alphabet ${alphabet} --size 5`
    )
    equal(stderr, '')
    equal(Array.from(stdout.trim()).length, 5)
  })

  test('shows an error if alphabet is missing', async () => {
    await rejects(
      () => exec(`node "${BIN}" --alphabet`),
      /Alphabet must contain from 1 to 256 symbols/
    )
  })

  test('shows an error if alphabet is empty', async () => {
    await rejects(
      () => exec(`node "${BIN}" --alphabet ""`),
      /Alphabet must contain from 1 to 256 symbols/
    )
  })

  test('shows an error if alphabet is too long', async () => {
    await rejects(
      () =>
        exec(`node "${BIN}" --alphabet ${'a'.repeat(257)}`, { timeout: 5000 }),
      /Alphabet must contain from 1 to 256 symbols/
    )
  })

  test('shows an error on unknown argument', async () => {
    await rejects(() => exec(`node "${BIN}" -test`), /Unknown argument -test/)
  })

  test('shows an error if size is not a number', async () => {
    await rejects(
      () => exec(`node "${BIN}" -s abc`),
      /Size must be positive integer/
    )
  })

  test('requires error if size is a negative number', async () => {
    await rejects(
      () => exec(`node "${BIN}" --size "-1"`),
      /Size must be positive integer/
    )
  })

  for (let size of ['0.5', '1.5', 'Infinity']) {
    test(`rejects non-integer size ${size}`, async () => {
      await rejects(
        () => exec(`node "${BIN}" --size ${size}`),
        /Size must be positive integer/
      )
    })
  }

  test('displays help', async () => {
    let { stderr, stdout } = await exec(`node "${BIN}" --help`)
    equal(stderr, '')
    match(stdout, /Usage/)
    match(stdout, /\$ nanoid \[options]/)
  })

  test('displays version', async () => {
    let { stderr, stdout } = await exec(`node "${BIN}" --version`)
    equal(stderr, '')
    match(stdout, /^\d+\.\d+\.\d+\n$/)
  })
})
