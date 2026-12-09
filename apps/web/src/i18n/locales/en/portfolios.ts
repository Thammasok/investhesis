export default {
  "title": "Portfolios",
  "newPortfolio": "New portfolio",
  "limit": "You can have up to {{max}} portfolios.",
  "count_one": "{{count}} portfolio",
  "count_other": "{{count}} portfolios",
  "total": "Total at cost {{amount}} · {{portfolios}}",
  "totalNone": "{{portfolios}}",
  "empty": {
    "title": "No portfolios yet",
    "body": "A portfolio groups your trades, for example by broker.",
    "hint": "\"Main\" is created with your first trade if you skip this."
  },
  "card": {
    "held_one": "{{count}} held stock",
    "held_other": "{{count}} held stocks",
    "trades_one": "{{count}} trade",
    "trades_other": "{{count}} trades",
    "counts": "{{held}} · {{trades}}",
    "countsSoldOut": "{{held}} · {{trades}} (sold out)",
    "converted": "≈ {{amount}} at ฿{{rate}}/USD",
    "usd": "USD",
    "thb": "THB",
    "view": "View"
  },
  "noRate": {
    "note": "USD not converted: no USD/THB rate.",
    "link": "Set it in Concentration settings."
  },
  "menu": {
    "actionsFor": "Actions for {{name}}",
    "edit": "Edit…",
    "move": "Move all transactions…",
    "delete": "Delete…",
    "reasonHasTrades": "Move its trades out first (Move all transactions…).",
    "reasonLast": "You need at least one portfolio.",
    "reasonOnlyOne": "Create another portfolio first.",
    "reasonNoTrades": "No trades to move."
  },
  "dialog": {
    "newTitle": "New portfolio",
    "editTitle": "Edit portfolio",
    "name": "Name",
    "description": "Description (optional)",
    "counter": "{{count}}/{{max}}",
    "create": "Create",
    "creating": "Creating…",
    "save": "Save",
    "saving": "Saving…",
    "exists": "\"{{name}}\" already exists.",
    "open": "Open {{name}}"
  },
  "currency": {
    "label": "Currency",
    "hint": "Trades in this portfolio use this currency.",
    "locked": "Locked because this portfolio has trades.",
    "notSetHint": "Set the currency new trades in this portfolio will use. Existing trades keep theirs.",
    "required": "Choose a currency.",
    "lockedRace": "This portfolio now has trades, so its currency can't change.",
    "notSet": "Currency not set",
    "select": "Select a Currency",
    "set": "Set currency"
  },
  "move": {
    "title": "Move all transactions from {{name}}",
    "summary": "{{trades}} move to:",
    "summaryHeld": "{{trades}} across {{stocks}} move to:",
    "target": "Move to",
    "choose": "Choose a portfolio",
    "note": "Shares and average cost are worked out again in the target portfolio. {{name}} will be empty.",
    "move": "Move",
    "moving": "Moving…"
  },
  "delete": {
    "title": "Delete \"{{name}}\"?",
    "body": "The portfolio has no trades. You can undo this.",
    "delete": "Delete",
    "deleting": "Deleting…"
  },
  "results": {
    "created": "Created {{name}}",
    "saved": "Saved {{name}}",
    "noChanges": "No changes to save",
    "deleted": "Deleted {{name}}",
    "undo": "Undo",
    "restored": "Restored {{name}}",
    "moved": "Moved {{trades}} to {{name}}",
    "gone": "This portfolio no longer exists.",
    "limit": "You can have up to {{max}} portfolios.",
    "hasTrades": "This portfolio has trades. Move them out first.",
    "last": "You need at least one portfolio.",
    "nameTaken": "A portfolio with this name exists, so it was not restored.",
    "createFailed": "The portfolio could not be created. Try again.",
    "saveFailed": "The portfolio could not be saved. Try again.",
    "deleteFailed": "The portfolio could not be deleted. Try again.",
    "restoreFailed": "The portfolio could not be restored. Try again.",
    "moveFailed": "The trades could not be moved. Try again.",
    "unknownAction": "That action is not available."
  },
  "ring": {
    "title": "Weights",
    "description": "At cost, in THB",
    "summary_one": "Weights of {{count}} stock at cost. Largest: {{ticker}} {{weight}} %.",
    "summary_other": "Weights of {{count}} stocks at cost. Largest: {{ticker}} {{weight}} %.",
    "centreStocks_one": "{{count}} stock",
    "centreStocks_other": "{{count}} stocks",
    "other_one": "Other ({{count}} stock)",
    "other_other": "Other ({{count}} stocks)",
    "otherShort": "Other",
    "otherName_one": "Other, {{count}} stock, {{weight}} %",
    "otherName_other": "Other, {{count}} stocks, {{weight}} %",
    "otherMembers": "Stocks in Other",
    "stockName": "{{ticker}}, {{name}}, {{weight}} %",
    "announce": "{{ticker}} · {{weight}} % · {{cost}}",
    "leftOut": "Left out (no USD/THB rate): {{tickers}}",
    "noWeights": "No weights: these USD stocks need a USD/THB rate: {{tickers}}",
    "nothingHeld": "Nothing held in this portfolio",
    "nothingHeldBody": "Its trades are listed alongside.",
    "loadFailed": "The chart could not load.",
    "retry": "Try again",
    "loading": "Loading the chart"
  },
  "trades": {
    "title": "Trades",
    "count_one": "{{count}} trade",
    "count_other": "{{count}} trades",
    "caption": "Trades of {{name}}",
    "loading": "Loading trades",
    "loadFailed": "The trades could not be loaded.",
    "empty": "No trades in this portfolio yet.",
    "sortBy": "Sort by {{column}}",
    "columns": {
      "date": "Date",
      "stock": "Stock",
      "name": "Name",
      "type": "Type",
      "shares": "Shares",
      "price": "Price",
      "fee": "Fee",
      "value": "Value",
      "note": "Note"
    }
  },
  "detail": {
    "summary": "{{held}} · Cost {{cost}}",
    "summaryConverted": "{{held}} · Cost {{cost}} · ≈ {{converted}}",
    "edit": "Edit",
    "caption": "Stocks held in {{name}}",
    "noWeight": "no weight",
    "noRateNote": "USD rows have no weight: no USD/THB rate.",
    "empty": {
      "title": "Nothing held in {{name}}",
      "body": "Add a trade from a stock's page and pick this portfolio."
    },
    "columns": {
      "ticker": "Ticker",
      "name": "Name",
      "market": "Market",
      "shares": "Shares",
      "averageCost": "Avg cost",
      "costBasis": "Cost basis",
      "weight": "Weight"
    },
    "sortBy": "Sort by {{column}}"
  }
} as const
