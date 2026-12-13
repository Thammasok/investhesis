import { runAiContract } from './ai-provider.contract.ts'
import { openaiAdapter } from './openai.adapter.ts'

runAiContract({
  name: 'openai',
  origin: 'https://api.openai.com',
  prefix: '/v1/models/',
  keyHeader: { name: 'authorization', value: (k) => `Bearer ${k}` },
  make: (fetchImpl, log) => openaiAdapter(fetchImpl, log),
})
