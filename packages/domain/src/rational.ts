/** Exact fractions on BigInt, reduced by gcd. Internal to the domain: not exported from index.ts. */

export interface Rational {
  readonly n: bigint
  readonly d: bigint
}

const gcd = (a: bigint, b: bigint): bigint => {
  let x = a < 0n ? -a : a
  let y = b < 0n ? -b : b
  while (y !== 0n) [x, y] = [y, x % y]
  return x
}

export function rat(n: bigint, d: bigint = 1n): Rational {
  if (d === 0n) throw new RangeError('zero denominator')
  const sign = d < 0n ? -1n : 1n
  const g = gcd(n, d) || 1n
  return { n: (sign * n) / g, d: (sign * d) / g }
}

export const ZERO: Rational = { n: 0n, d: 1n }
export const add = (a: Rational, b: Rational): Rational => rat(a.n * b.d + b.n * a.d, a.d * b.d)
export const sub = (a: Rational, b: Rational): Rational => rat(a.n * b.d - b.n * a.d, a.d * b.d)
export const mul = (a: Rational, b: Rational): Rational => rat(a.n * b.n, a.d * b.d)
export const div = (a: Rational, b: Rational): Rational => rat(a.n * b.d, a.d * b.n)
export const isZero = (a: Rational): boolean => a.n === 0n

/** A non-negative fraction as a decimal string with exactly `scale` places, rounded half up. */
export function roundHalfUp(a: Rational, scale: number): string {
  if (a.n < 0n) throw new RangeError('negative value')
  const unit = 10n ** BigInt(scale)
  const scaled = (2n * a.n * unit + a.d) / (2n * a.d)
  const whole = (scaled / unit).toString()
  return scale === 0 ? whole : `${whole}.${(scaled % unit).toString().padStart(scale, '0')}`
}
