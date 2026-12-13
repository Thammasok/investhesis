import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export class SecretBoxError extends Error {
  constructor() {
    super('secret box failure')
    this.name = 'SecretBoxError'
  }
}

export type Sealed = Readonly<{ ciphertext: Buffer; nonce: Buffer; version: 1 }>

const TAG = 16
const NONCE = 12

/** AAD binding a stored key to its owner and provider. */
export const aiKeyAad = (userId: string, provider: string) => `ai-key:v1:${userId}:${provider}`

export function seal(secret: Buffer, plaintext: string, aad: string): Sealed {
  try {
    const nonce = randomBytes(NONCE)
    const cipher = createCipheriv('aes-256-gcm', secret, nonce)
    cipher.setAAD(Buffer.from(aad, 'utf8'))
    const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
    return { ciphertext: Buffer.concat([body, cipher.getAuthTag()]), nonce, version: 1 }
  } catch {
    throw new SecretBoxError()
  }
}

export function open(secret: Buffer, box: { ciphertext: Buffer; nonce: Buffer }, aad: string): string {
  try {
    if (box.nonce.length !== NONCE || box.ciphertext.length < TAG) throw new Error()
    const split = box.ciphertext.length - TAG
    const decipher = createDecipheriv('aes-256-gcm', secret, box.nonce)
    decipher.setAAD(Buffer.from(aad, 'utf8'))
    decipher.setAuthTag(box.ciphertext.subarray(split))
    return Buffer.concat([decipher.update(box.ciphertext.subarray(0, split)), decipher.final()]).toString('utf8')
  } catch {
    throw new SecretBoxError()
  }
}
