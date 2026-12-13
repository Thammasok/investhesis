// The one module `/settings/ai` loads lazily (one import keeps the entry's preload map small).
export { AiSettingsPage as Component } from './components/ai-settings-page'
export { createAiAction, createAiLoader } from './ai-data'
