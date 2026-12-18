// MT19937 with a single unsigned seed word, matching random.Random for
// HiveShift's 0..999999 seed range. Keep integer draws separate from uniform().
export class Random {
  constructor(seed) {
    const a = (this.a = new Uint32Array(624))
    a[0] = 19650218
    const mix = (v, k) => Math.imul(v ^ (v >>> 30), k)
    for (let i = 1; i < 624; i++) a[i] = mix(a[i - 1], 1812433253) + i
    let i = 1
    for (let j = 0; j < 1247; j++) {
      const first = j < 624
      a[i] = (a[i] ^ mix(a[i - 1], first ? 1664525 : 1566083941)) + (first ? seed : -i)
      if (++i === 624) {
        a[0] = a[623]
        i = 1
      }
    }
    a[0] = 0x80000000
    this.index = 624
  }
  word() {
    const a = this.a
    if (this.index === 624) {
      for (let i = 0; i < 624; i++) {
        const y = (a[i] & 0x80000000) | (a[(i + 1) % 624] & 0x7fffffff)
        a[i] = a[(i + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0)
      }
      this.index = 0
    }
    let y = a[this.index++]
    y ^= y >>> 11
    y ^= (y << 7) & 0x9d2c5680
    y ^= (y << 15) & 0xefc60000
    return (y ^ (y >>> 18)) >>> 0
  }
  fraction() {
    return ((this.word() >>> 5) * 67108864 + (this.word() >>> 6)) / 9007199254740992
  }
  choice(items) {
    const shift = Math.clz32(items.length)
    let i
    do {
      i = this.word() >>> shift
    } while (i >= items.length)
    return items[i]
  }
  // The warehouse has 1,116 starting cells, so random.sample always
  // uses rejection sampling for the supported fleet sizes (1..160).
  sample(items, count) {
    const cells = new Set()
    while (cells.size < count) cells.add(this.choice(items))
    return [...cells]
  }
}
