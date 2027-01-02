#!/usr/bin/env node

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { customAlphabet, nanoid } from '../index.js'

function print(msg) {
  process.stdout.write(msg + '\n')
}

function error(msg) {
  process.stderr.write(msg + '\n')
  process.exit(1)
}

let alphabet, size
for (let i = 2; i < process.argv.length; i++) {
  let arg = process.argv[i]
  if (arg === '--version' || arg === '-v') {
    let json = readFileSync(join(import.meta.dirname, '..', 'package.json'))
    print(JSON.parse(json).version)
    process.exit()
  } else if (arg === '--help' || arg === '-h') {
    print(`Usage
  $ nanoid [options]

Options
  -s, --size       Generated ID size
  -a, --alphabet   Alphabet to use
  -v, --version    Show version number
  -h, --help       Show this help

Examples
  $ nanoid -s 15
  S9sBF77U6sDB8Yg

  $ nanoid --size 10 --alphabet abc
  bcabababca`)
    process.exit()
  } else if (arg === '--size' || arg === '-s') {
    size = Number(process.argv[i + 1])
    i += 1
    if (!Number.isInteger(size) || size <= 0) {
      error('Size must be positive integer')
    }
  } else if (arg === '--alphabet' || arg === '-a') {
    alphabet = process.argv[i + 1]
    i += 1
    if (!alphabet || alphabet.length > 256) {
      error('Alphabet must contain from 1 to 256 symbols')
    }
  } else {
    error('Unknown argument ' + arg)
  }
}

if (alphabet) {
  let customNanoid = customAlphabet(alphabet, size)
  print(customNanoid())
} else {
  print(nanoid(size))
}
