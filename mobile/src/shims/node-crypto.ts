// The phone's stand-in for `node:crypto` (only `randomUUID` is used by the
// shared code: agent.server.ts).
import * as Crypto from 'expo-crypto'

export function randomUUID() {
  return Crypto.randomUUID()
}
