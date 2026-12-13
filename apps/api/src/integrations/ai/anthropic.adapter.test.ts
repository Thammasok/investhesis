import { runAiContract } from './ai-provider.contract.ts'
import { ANTHROPIC_VERSION, anthropicAdapter } from './anthropic.adapter.ts'

runAiContract({
  name: 'anthropic',
  origin: 'https://api.anthropic.com',
  prefix: '/v1/models/',
  keyHeader: { name: 'x-api-key', value: (k) => k },
  fixedHeaders: { 'anthropic-version': ANTHROPIC_VERSION },
  make: (fetchImpl, log) => anthropicAdapter(fetchImpl, log),
})
