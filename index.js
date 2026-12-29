import { urlAlphabet } from './url-alphabet/index.js'

export { urlAlphabet }

// `crypto.getRandomValues` rejects requests over 65536 bytes,
// so bigger buffers are filled by chunks.
const GET_RANDOM_LIMIT = 65536

function fillRandom(buffer) {
  for (let i = 0; i < buffer.length; i += GET_RANDOM_LIMIT) {
    crypto.getRandomValues(buffer.subarray(i, i + GET_RANDOM_LIMIT))
  }
}

export function random(bytes) {
  // `|=` convert `bytes` to number to prevent `valueOf` abusing
  bytes |= 0
  if (bytes < 0) throw new RangeError('Wrong ID size')
  // `random()` is used rarely and not in hot paths, so it makes
  // a direct crypto call instead of using a byte pool.
  let buffer = Buffer.allocUnsafe(bytes)
  fillRandom(buffer)
  return buffer
}

export function customRandom(alphabet, defaultSize, getRandom) {
  // Random bytes are 0-255. `random % alphabet.length` can waste
  // that entropy by making some symbols more likely.
  //
  // `safeByteCutoff` will be divided by `alphabet.length` without remainder
  // fixing issue of broken distribution.
  //
  // Example: with 17 symbols, `safeByteCutoff` is 255.
  // Bytes 0-254 preserve entropy evenly: each symbol gets 15 source bytes.
  // Byte 255 would map to `0` again, making one symbol slightly more likely.
  // So we reject 255.
  let safeByteCutoff = 256 - (256 % alphabet.length)

  // Power-of-two alphabets can use `& mask` instead of modulo.
  if (safeByteCutoff === 256) {
    let mask = alphabet.length - 1

    return (size = defaultSize) => {
      if (!size) return ''
      let id = ''
      while (true) {
        let bytes = getRandom(size)
        // A compact alternative for `for (let i = 0; i < step; i++)`.
        // `|=` convert `size` to integer, so it can be used as a byte index
        let i = (size |= 0)
        while (i--) {
          // Here, `& mask` is equivalent to `% alphabet.length`, but faster
          id += alphabet[bytes[i] & mask]
          if (id.length >= size) return id
        }
      }
    }
  }

  return (size = defaultSize) => {
    if (!size) return ''
    let id = ''
    // Secure random calls are expensive because system calls
    // for entropy collection take time. To avoid extra calls,
    // extra bytes are requested in advance to cover rejections.
    //
    // `step` determines how many random bytes to request.
    // `1.6` is a magic number chosen from benchmarks.
    let step = Math.ceil((1.6 * 256 * size) / safeByteCutoff)
    while (true) {
      let bytes = getRandom(step)
      // A compact alternative for `for (let i = 0; i < step; i++)`.
      let i = step
      while (i--) {
        // Reject bytes >= `safeByteCutoff` to avoid modulo bias
        // and give each symbol an equal chance.
        if (bytes[i] < safeByteCutoff) {
          id += alphabet[bytes[i] % alphabet.length]
          if (id.length >= size) return id
        }
      }
    }
  }
}

// The pool optimizations in `customAlphabet()` and `nanoid()`
// were ported from the nope-id project by Orhan Aydoğdu:
// https://github.com/orhanayd/nope-id

// Maximum size of the pre-generated pool in `customAlphabet()`.
const POOL_MAX = GET_RANDOM_LIMIT / 2

// The pool is converted to strings by chunks of this size. V8 keeps the whole
// parent string in memory while any `String#substring()` of it is alive,
// so a saved ID holds a single small chunk instead of the whole pool.
const CHUNK_SIZE = 1024

export function customAlphabet(alphabet, defaultSize = 21) {
  if (
    typeof alphabet !== 'string' ||
    !alphabet ||
    alphabet.length > 256
  ) {
    return customRandom(alphabet, defaultSize, random)
  }
  for (let i = 0; i < alphabet.length; i++) {
    if (alphabet.charCodeAt(i) > 255) {
      // The fast path below writes char codes to a byte buffer,
      // so it supports only single-byte characters.
      return customRandom(alphabet, defaultSize, random)
    }
  }

  // Alphabet char codes to write IDs into a byte buffer directly.
  let charCodes = Uint8Array.from(alphabet, str => {
    return str.charCodeAt(0)
  })
  let alphabetLen = alphabet.length
  // The smallest `2^n - 1` covering all alphabet indexes. Rejecting
  // `byte & mask >= alphabetLen` avoids modulo bias without `%` operation.
  let mask = (2 << (31 - Math.clz32((alphabetLen - 1) | 1))) - 1

  // IDs are pre-generated into a byte pool: accepted alphabet chars are
  // written to a buffer, converted to strings by chunks with
  // `Buffer#toString()`, and every ID is a cheap `String#substring()`.
  // It avoids per-character string concatenations and pays string
  // allocation cost once per chunk.
  //
  // The pool starts at the first requested size and grows geometrically,
  // so short-living generators do not pay for a full pool.
  let byteToChar = Uint8Array.from({ length: 256 }, (_, i) => {
    return charCodes[i & mask]
  })
  let pool = Buffer.alloc(0)
  let poolWords
  let poolOffset = 0
  let poolNext = 0
  let chunk = ''
  let chunkOffset = 0

  function nextChunk(size) {
    // Unused chars of the previous chunk go to the next one
    poolOffset += chunkOffset
    if (poolOffset + size > pool.length) {
      let target = Math.max(poolNext, size)
      poolNext = Math.min(target * 16, POOL_MAX)
      // Invalidate the pool, because an error could leave it half-filled
      poolOffset = pool.length
      if (pool.length < target || pool.length > POOL_MAX) {
        // `Uint32Array` needs the length to be a multiple of 4
        poolWords = new Uint32Array(Math.ceil(target / 4))
        pool = Buffer.from(poolWords.buffer)
        poolOffset = pool.length
      }
      if (mask === alphabetLen - 1) {
        // Power-of-two alphabets like `urlAlphabet` accept every byte,
        // so random bytes are translated in place without rejections.
        // Doing it by 4 bytes takes fewer memory reads and writes.
        fillRandom(pool)
        for (let i = 0; i < poolWords.length; i++) {
          let word = poolWords[i]
          poolWords[i] =
            byteToChar[word & 255] |
            (byteToChar[(word >>> 8) & 255] << 8) |
            (byteToChar[(word >>> 16) & 255] << 16) |
            (byteToChar[word >>> 24] << 24)
        }
      } else {
        // Rejection sampling accepts `alphabetLen` of every `mask + 1`
        // random bytes. `1.6` requests extra bytes to cover
        // unlucky streaks in most fills.
        let randomBytes = Buffer.allocUnsafe(
          Math.ceil((1.6 * (mask + 1) * pool.length) / alphabetLen)
        )
        let buffer = pool
        let bufferLen = buffer.length
        let accepted = 0
        while (accepted < bufferLen) {
          fillRandom(randomBytes)
          for (let i = 0; i < randomBytes.length; i++) {
            let index = randomBytes[i] & mask
            if (index < alphabetLen) {
              buffer[accepted++] = charCodes[index]
              if (accepted === bufferLen) break
            }
          }
        }
      }
      poolOffset = 0
    }
    chunk = pool.toString(
      'latin1',
      poolOffset,
      poolOffset + Math.max(CHUNK_SIZE, size)
    )
    chunkOffset = 0
  }

  return (size = defaultSize) => {
    // `|=` convert `size` to number to prevent `valueOf` abusing
    // and pool offset pollution
    size |= 0
    if (size < 0) throw new RangeError('Wrong ID size')
    if (size === 0) return ''
    if (chunkOffset + size > chunk.length) {
      nextChunk(size)
    }
    chunkOffset += size
    return chunk.substring(chunkOffset - size, chunkOffset)
  }
}

export const nanoid = customAlphabet(urlAlphabet)
