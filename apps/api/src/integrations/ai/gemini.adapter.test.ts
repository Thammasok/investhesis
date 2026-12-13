import { runAiContract } from './ai-provider.contract.ts'
import { geminiAdapter } from './gemini.adapter.ts'

runAiContract({
  name: 'gemini',
  origin: 'https://generativelanguage.googleapis.com',
  prefix: '/v1beta/models/',
  keyHeader: { name: 'x-goog-api-key', value: (k) => k },
  make: (fetchImpl, log) => geminiAdapter(fetchImpl, log),
})
