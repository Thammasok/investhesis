export default {
  "title": "Value chains",
  "description": "Your stocks along each chain, from upstream to downstream.",
  "seeConcentration": "See concentration",
  "section": {
    "stocks": "Stocks",
    "rename": "Rename",
    "alsoSpelled": "Also spelled: {{names}}"
  },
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
    "advice": "These chains and costs are your own classifications, not advice."
  },
  "empty": {
    "noStocksTitle": "No value chains yet",
    "noStocksBody": "Add stocks, then give each a value chain and a position.",
    "add": "Add stock",
    "import": "Import",
    "noChainsTitle": "No value chains in this view",
    "noChainsBody": "Give a stock a value chain name and a position (Upstream, Midstream, Downstream) on its edit page.",
    "showNoChain_one": "Show the {{count}} stock with no chain",
    "showNoChain_other": "Show the {{count}} stocks with no chain"
  },
  "dialog": {
    "title": "Rename chain",
    "description": "Changes the name on {{stocks}}, including any outside this view.",
    "name": "Chain name",
    "cancel": "Cancel",
    "rename": "Rename",
    "mergeTitle": "Merge into \"{{name}}\"?",
    "mergeBody": "\"{{from}}\" ({{fromStocks}}) and \"{{other}}\" ({{otherStocks}}) will become one chain named \"{{to}}\". This can't be split again automatically.",
    "back": "Back",
    "merge": "Merge {{stocks}}",
    "goneHidden": "This chain was changed elsewhere.",
    "goneTitle": "This chain no longer exists.",
    "goneBody": "It may have been renamed elsewhere.",
    "close": "Close",
    "nameError": "Enter a name of 1 to 60 characters."
  },
  "results": {
    "renamed": "Renamed to {{name}} · {{stocks}} changed",
    "merged": "Merged into {{name}} · {{stocks}}",
    "failed": "Couldn't rename the chain. Try again.",
    "unknownAction": "Unknown action."
  }
} as const
