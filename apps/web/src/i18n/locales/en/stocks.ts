export default {
  "favorite": {
    "name": "Favorite {{ticker}}",
    "removed": "{{ticker}} removed from favorites",
    "saveFailed": "Couldn't save the star for {{ticker}}."
  },
  "title": "Stocks",
  "count_one": "{{count, number}} stock",
  "count_other": "{{count, number}} stocks",
  "actions": {
    "import": "Import",
    "add": "Add stock",
    "importFromFile": "Import from file"
  },
  "empty": {
    "title": "No stocks yet",
    "body": "Add your first stock, or import a CSV or Excel file."
  },
  "fields": {
    "market": "Market",
    "ticker": "Ticker",
    "exchange": "Exchange",
    "name": "Company name",
    "indexMembership": "Index membership",
    "gicsSector": "Sector",
    "setIndustryGroup": "SET industry group",
    "economicCycle": "Economic cycle",
    "size": "Size",
    "style": "Style",
    "volatility": "Volatility",
    "lynchType": "Peter Lynch type",
    "lifeCycle": "Life cycle",
    "moat": "Moat",
    "chains": "Value chains",
    "customers": "Customers",
    "revenueTypes": "Revenue types",
    "themes": "Themes",
    "holdingShares": "Shares",
    "holdingAverageCost": "Average cost"
  },
  "table": {
    "caption": "Saved stocks",
    "sortedBy": "{{caption}}, sorted by {{column}} {{direction}}",
    "ascending": "ascending",
    "descending": "descending",
    "sortBy": "Sort by {{column}}",
    "noLists": "no lists",
    "columns": {
      "ticker": "Ticker",
      "name": "Name",
      "market": "Market",
      "exchange": "Exchange",
      "sector": "Sector",
      "favorite": "Favorite",
      "held": "Held",
      "size": "Size",
      "style": "Style",
      "lists": "Lists",
      "actions": "Actions"
    }
  },
  "chainsField": {
    "title": "Value chains",
    "description": "The chains this stock works in, and where.",
    "edit": "Edit chains",
    "chain": "Chain",
    "position": "Position",
    "choose": "Choose a chain",
    "chooseError": "Choose a chain.",
    "rowLabel": "Chain, row {{n}}",
    "rowName": "row {{n}}",
    "legend": "Value chain {{n}}",
    "positionIn": "Position in {{chain}}",
    "remove": "Remove {{chain}}",
    "removeRow": "Remove row {{n}}",
    "add": "Add chain",
    "limit": "A stock can be in up to {{max}} chains.",
    "empty": "Not in any chain.",
    "new": "New",
    "create": "Create “{{text}}”",
    "dialog": {
      "title": "Add chain",
      "description": "Choose a chain or type a new name, then set where the stock sits in it.",
      "chosen": "Chosen: {{name}}",
      "none": "No chain chosen yet.",
      "confirm": "Add"
    },
    "search": "Search or type a new chain",
    "noMatch": "No chains match."
  },
  "detail": {
    "edit": "Edit",
    "moreActions": "More actions",
    "delete": "Delete"
  },
  "classification": {
    "title": "Classification",
    "notSet": "not set",
    "default": "Default",
    "defaultHint": "Set from the sector. Pick a value to override.",
    "lynchType": "Lynch type"
  },
  "form": {
    "identity": "Identity",
    "classification": "Classification",
    "holding": "Holding",
    "lists": "Lists",
    "addToLists": "Add to lists",
    "lockedNote": "To change market or ticker, delete this stock and add it again.",
    "currency": "Currency",
    "currencyFromMarket": "Set from market",
    "selectExchange": "Select exchange",
    "chooseMarketFirst": "Choose a market first",
    "chooseMarketIndexes": "Choose a market to see its indexes.",
    "default": "Default",
    "held": "I hold this stock",
    "shares": "Shares (optional)",
    "averageCost": "Average cost per share (optional)",
    "costCurrency": "Cost currency",
    "amountHint": "Leave shares or cost empty if you don't want to track the amount.",
    "noLists": "No lists yet — you can create one on the <lists>Lists page</lists>.",
    "saving": "Saving…",
    "saveChanges": "Save changes",
    "saveStock": "Save stock",
    "noChanges": "No changes to save",
    "problem": "{{field}} {{message}}",
    "request": "Request",
    "exists": "{{ticker}} ({{market}}) is already saved.",
    "openStock": "Open {{ticker}}",
    "missing": "This stock no longer exists. It may have been deleted.",
    "goToStocks": "Go to stocks",
    "listGone": "One of the selected lists no longer exists. Reload the page and try again.",
    "network": "Couldn't reach the server. Check your connection and try again.",
    "saveFailed": "Couldn't save the stock. Try again."
  },
  "themes": {
    "add": "Add theme",
    "remove": "Remove theme {{tag}}",
    "placeholder": "Type and press Enter",
    "max": "{{max}} themes max"
  },
  "new": {
    "title": "Add stock",
    "description": "Identity, the ten lenses and the lists for a new stock."
  },
  "edit": {
    "title": "Edit {{ticker}}",
    "description": "Change the lenses; market and ticker stay fixed."
  },
  "listsCard": {
    "title": "Lists",
    "removeFrom": "Remove from {{name}}",
    "notIn": "Not in any list.",
    "add": "Add to list",
    "none": "You have no lists yet.",
    "create": "Create a list",
    "inEvery": "In every list",
    "find": "Find a list",
    "noMatch": "No lists match.",
    "removed": "Removed from {{name}}",
    "added": "Added to {{name}}"
  },
  "holdingCard": {
    "title": "Holding",
    "markAsHeld": "Mark as held",
    "amountNotEntered": "Amount not entered.",
    "addFigures": "Add shares and cost to include it in value weights.",
    "rows": {
      "shares": "Shares",
      "averageCost": "Average cost",
      "cost": "Cost"
    },
    "saved": "Holding saved",
    "marked": "{{ticker}} marked as held",
    "stopped": "{{ticker}} no longer held",
    "restoreFailed": "Couldn't restore the holding. Mark it as held again."
  },
  "holdingDialog": {
    "title": "Holding · {{ticker}}",
    "shares": "Shares (optional)",
    "averageCost": "Average cost per share (optional)",
    "costCurrency": "Cost currency",
    "stop": "Stop holding",
    "save": "Save"
  },
  "delete": {
    "title": "Delete {{ticker}}?",
    "fromLists_one": "It will be removed from {{count}} list.",
    "fromLists_other": "It will be removed from {{count}} lists.",
    "thesesUnknown": "Any thesis entries for this stock are deleted too.",
    "theses_one": "This also deletes its {{count}} thesis entry.",
    "theses_other": "This also deletes its {{count}} thesis entries.",
    "relations_one": "This also deletes its {{count}} relation.",
    "relations_other": "This also deletes its {{count}} relations.",
    "cantUndo": "This can't be undone.",
    "deleting": "Deleting…"
  },
  "results": {
    "deleted": "{{ticker}} deleted",
    "deleteFailed": "Couldn't delete {{ticker}}. Try again.",
    "undoFailed": "Couldn't undo. Add the stock to the list again.",
    "alreadyIn": "Already in {{name}}. The page was refreshed.",
    "listGone": "{{name}} no longer exists.",
    "addFailed": "Couldn't add to {{name}}. Try again.",
    "alreadyRemoved": "Already removed from {{name}}. The page was refreshed.",
    "removeFailed": "Couldn't remove from {{name}}. Try again.",
    "stockGone": "This stock no longer exists.",
    "holdingFailed": "Couldn't save the holding. Try again.",
    "added": "{{ticker}} added",
    "updated": "{{ticker}} updated"
  }
} as const
