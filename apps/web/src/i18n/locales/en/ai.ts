export default {
  "title": "AI providers",
  "lead": "Connect an AI provider with your own API key. AI features in Investhesis will use the active one.",
  "notice": "Requests go to the provider under your account and terms, and the provider may charge for use. Investhesis never sends share counts, prices or cost amounts to an AI provider. Your key is stored encrypted and is never shown again after you save it.",
  "noActive": "No provider is active. Choose one to use AI features.",
  "unavailable": {
    "title": "AI setup is not available on this server.",
    "body": "Ask the administrator to set it up."
  },
  "loadError": "AI settings could not be loaded.",
  "card": {
    "notConnected": "Not connected",
    "connect": "Connect",
    "model": "Model",
    "customId": "(custom id)",
    "apiKey": "API key",
    "keyEnding": "API key ending in {{hint}}",
    "status": "Status",
    "active": "Active",
    "use": "Use this provider",
    "test": "Test connection",
    "checking": "Checking…",
    "change": "Change",
    "remove": "Remove",
    "checkedAt": "checked {{when}}",
    "notChecked": "Not checked yet",
    "needsAttention": "Needs attention",
    "refusedLine": "The provider refused this key. Enter a new one."
  },
  "status": {
    "connected": "Connected",
    "model_not_found": "Model not found",
    "key_refused": "Key refused",
    "rate_limited": "Rate limited",
    "unavailable": "Provider unavailable"
  },
  "statusLine": {
    "model_not_found": "The key works, but this model was not found. A custom id may still work.",
    "rate_limited": "The provider is limiting requests. Try again later.",
    "unavailable": "Could not reach the provider. Try again later."
  },
  "dialog": {
    "connectTitle": "Connect {{provider}}",
    "changeTitle": "Change {{provider}}",
    "apiKey": "API key",
    "showKey": "Show key",
    "createKey": "Create a key for {{provider}}.",
    "keyStored": "It is stored encrypted and never shown again.",
    "keepKey": "Leave empty to keep the saved key •••• {{hint}}",
    "model": "Model",
    "otherModel": "Other model id…",
    "customModel": "Model id",
    "save": "Save and check",
    "saving": "Checking…",
    "savingNote": "Checking the key with {{provider}}…"
  },
  "validation": {
    "keyRequired": "Enter your API key",
    "keyWhitespace": "The key cannot contain spaces",
    "keyLength": "The key must be 20 to 300 characters",
    "modelRequired": "Enter a model id",
    "modelFormat": "Use 1 to 100 letters, digits or . _ : / -"
  },
  "remove": {
    "title": "Remove {{provider}}?",
    "body": "The saved key is deleted. To use {{provider}} again you will need to enter a key.",
    "active": "No provider will be active until you choose one.",
    "confirm": "Remove",
    "removing": "Removing…"
  },
  "result": {
    "line": "{{provider}}: {{status}}",
    "activated": "{{provider}} is now the active provider",
    "removed": "{{provider}} removed"
  },
  "problem": {
    "rateLimited_one": "Too many checks. Try again in {{count}} second.",
    "rateLimited_other": "Too many checks. Try again in {{count}} seconds.",
    "rateLimitedSoon": "Too many checks. Try again shortly.",
    "unavailable": "AI setup is not available on this server.",
    "unreadable": "The saved key cannot be read. Enter the key again.",
    "gone": "This connection no longer exists.",
    "failed": "Something went wrong. Try again."
  }
} as const
