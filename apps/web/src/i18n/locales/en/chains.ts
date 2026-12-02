export default {
  "title": "Value chains",
  "description": "Your stocks along each chain, from upstream to downstream.",
  "seeConcentration": "See concentration",
  "section": {
    "stocks": "Stocks",
    "noStocksYet": "No stocks yet",
    "needStocks": "Add stocks to your account first.",
    "more": "More",
    "less": "Less"
  },
  "menu": {
    "actionsFor": "Actions for {{name}}",
    "edit": "Edit chain",
    "moveUp": "Move up",
    "moveDown": "Move down",
    "delete": "Delete chain…"
  },
  "newChain": "New chain",
  "limit": "You have 200 chains, the most allowed.",
  "announce": "{{name}} moved to {{position}} of {{total}}",
  "lane": {
    "Upstream": "Upstream",
    "Midstream": "Midstream",
    "Downstream": "Downstream",
    "Integrated": "Integrated (spans every stage)",
    "NoPosition": "No position",
    "noStocks": "No stocks"
  },
  "entry": {
    "held": "Held",
    "setPosition": "Set position",
    "setPositionOf": "Set position of {{ticker}}"
  },
  "area": {
    "Upstream": "Upstream",
    "Midstream": "Midstream",
    "Downstream": "Downstream",
    "Integrated": "Integrated",
    "NoPosition": "No position"
  },
  "add": {
    "button": "Add stocks",
    "areaButton": "Add stocks to {{area}}",
    "title": "Add stocks to \"{{name}}\"",
    "description": "Pick the stocks to add and the position they take.",
    "position": "Position",
    "search": "Search ticker or name",
    "list": "Stocks to add",
    "selected_one": "{{count}} selected",
    "selected_other": "{{count}} selected",
    "tooMany": "Select up to {{max}} stocks",
    "addNone": "Add stocks",
    "add_one": "Add {{count}} stock",
    "add_other": "Add {{count}} stocks",
    "adding": "Adding…",
    "noMatch": "No stock matches \"{{query}}\".",
    "allIn": "Every saved stock is already in this chain.",
    "noSaved": "Add stocks to your account first.",
    "limit_one": "{{tickers}} is already in {{max}} chains, the most allowed. Unselect it to add the others.",
    "limit_other": "{{tickers}} are already in {{max}} chains, the most allowed. Unselect them to add the others.",
    "failed": "Couldn't add the stocks. Try again."
  },
  "stockMenu": {
    "actionsFor": "Actions for {{ticker}}",
    "moveTo": "Move to",
    "remove": "Remove from chain"
  },
  "view": {
    "label": "View",
    "lanes": "Lanes",
    "graph": "Graph"
  },
  "list": {
    "label": "Chains"
  },
  "graph": {
    "loading": "Loading the graph",
    "loadFailed": "The graph could not load. Check your connection and try again, or use the Lanes view.",
    "tryAgain": "Try again",
    "showLanes": "Show lanes",
    "label": "Graph of {{title}}",
    "description": "Stages from upstream to downstream. Each stock is a link to its page. The Lanes view shows the same stocks as a list.",
    "inStage": ", {{stage}}",
    "controls": "Graph controls",
    "zoomIn": "Zoom in",
    "zoomOut": "Zoom out",
    "fitView": "Fit to view"
  },
  "counts": {
    "noneHeld": "none held",
    "held": "{{count}} held"
  },
  "leftOut": {
    "amountOnly_one": "{{count}} held stock has no shares or cost and is left out of the value.",
    "amountOnly_other": "{{count}} held stocks have no shares or cost and are left out of the value.",
    "rateOnly_one": "{{count}} USD holding needs a rate and is left out of the value.",
    "rateOnly_other": "{{count}} USD holdings need a rate and are left out of the value.",
    "amountPart_one": "{{count}} held stock has no shares or cost",
    "amountPart_other": "{{count}} held stocks have no shares or cost",
    "ratePart_one": "{{count}} needs a rate",
    "ratePart_other": "{{count}} need a rate",
    "both": "{{amount}}, {{rate}}, and they are left out of the value."
  },
  "notes": {
    "noChain_one": "{{stocks}} in view has no value chain.",
    "noChain_other": "{{stocks}} in view have no value chain.",
    "showThem": "Show them",
    "notInView": "The chosen chain is not in this view. Showing {{title}}.",
    "phone": "The graph needs a wider screen. Showing lanes.",
    "unknownView": "Unknown view \"{{view}}\", showing lanes.",
    "rate": "USD holdings are left out of values until you save a rate.",
    "setRate": "Set rate on Concentration",
    "advice": "These chains and costs are your own classifications, not advice.",
    "hiddenEmpty_one": "{{count}} chain has no stocks in this view.",
    "hiddenEmpty_other": "{{count}} chains have no stocks in this view."
  },
  "empty": {
    "noStocksTitle": "No value chains yet",
    "noStocksBody": "Add stocks, then give each a value chain and a position.",
    "add": "Add stock",
    "import": "Import",
    "noChainsTitle": "No value chains yet",
    "noChainsBody": "A chain groups your stocks by where they work: upstream, midstream or downstream.",
    "showNoChain_one": "Show the {{count}} stock with no chain",
    "showNoChain_other": "Show the {{count}} stocks with no chain"
  },
  "dialog": {
    "createTitle": "New chain",
    "editTitle": "Edit chain",
    "renameHint": "Renaming changes it on {{stocks}}, including any outside this view.",
    "name": "Name",
    "descriptionLabel": "Description (optional)",
    "counter": "{{count}} / {{max}}",
    "create": "Create",
    "save": "Save",
    "cancel": "Cancel",
    "mergeTitle": "Merge into \"{{name}}\"?",
    "mergeBody": "\"{{from}}\" ({{fromStocks}}) and \"{{other}}\" ({{otherStocks}}) will become one chain named \"{{to}}\".",
    "mergeOverlap_one": "{{count}} stock is in both; it keeps its position in \"{{other}}\".",
    "mergeOverlap_other": "{{count}} stocks are in both; they keep their position in \"{{other}}\".",
    "mergeKeptDescription": "The description of \"{{from}}\" is kept.",
    "mergeNoSplit": "This can't be split again automatically.",
    "back": "Back",
    "merge": "Merge {{stocks}}",
    "exists": "A chain named \"{{name}}\" already exists.",
    "openIt": "Open it",
    "limit": "You have 200 chains, the most allowed. Delete one to create another.",
    "goneHidden": "This chain was changed elsewhere.",
    "goneTitle": "This chain no longer exists.",
    "goneBody": "It may have been deleted or merged elsewhere.",
    "close": "Close",
    "nameError": "Enter a name of 1 to 60 characters."
  },
  "deleteDialog": {
    "title": "Delete \"{{name}}\"?",
    "body_one": "{{count}} stock will leave this chain. It stays saved; only this chain is removed from it.",
    "body_other": "{{count}} stocks will leave this chain. They stay saved; only this chain is removed from them.",
    "bodyEmpty": "This chain has no stocks.",
    "delete": "Delete chain",
    "deleting": "Deleting…"
  },
  "results": {
    "created": "Created {{name}}",
    "saved": "Saved {{name}}",
    "merged": "Merged into {{name}} · {{stocks}}",
    "deleted": "Deleted {{name}}",
    "deletedStocks_one": "Deleted {{name}} · {{count}} stock left it",
    "deletedStocks_other": "Deleted {{name}} · {{count}} stocks left it",
    "addedStocks_one": "Added {{count}} stock to {{name}}",
    "addedStocks_other": "Added {{count}} stocks to {{name}}",
    "alreadyIn": "Those stocks are already in {{name}}",
    "removedStock": "Removed {{ticker}} from {{name}}",
    "stockMoved": "{{ticker}} moved to {{area}}",
    "moveStockFailed": "Couldn't move {{ticker}}. Try again.",
    "removeStockFailed": "Couldn't remove {{ticker}}. Try again.",
    "undoFailed": "Couldn't undo. Try again.",
    "undo": "Undo",
    "restored": "Restored {{name}}",
    "restoredSkipped_one": "Restored {{name}} · {{count}} stock no longer exists",
    "restoredSkipped_other": "Restored {{name}} · {{count}} stocks no longer exist",
    "restoreNameTaken": "Couldn't restore {{name}}: another chain now has that name.",
    "restoreFailed": "Couldn't restore {{name}}. Try again.",
    "moveFailed": "Couldn't move {{name}}. Try again.",
    "deleteFailed": "Couldn't delete the chain. Try again.",
    "failed": "Couldn't save the chain. Try again.",
    "unknownAction": "Unknown action."
  }
} as const
