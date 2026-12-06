export default {
  "position": {
    "title": "Position",
    "addTrade": "Add trade",
    "addBuy": "Add buy",
    "shares": "Shares",
    "averageCost": "Average cost",
    "costBasis": "Cost basis",
    "lowestBuy": "Lowest buy",
    "highestBuy": "Highest buy",
    "summary_one": "{{count}} trade · since {{date}}",
    "summary_other": "{{count, number}} trades · since {{date}}",
    "feesIncluded": "Fees are included in the average.",
    "soldOut_one": "Sold out · {{count}} trade, last {{date}}",
    "soldOut_other": "Sold out · {{count, number}} trades, last {{date}}",
    "notHeld": "Not held.",
    "heldUnknown": "Held · amount not recorded",
    "markHeld": "Mark as held, no amount",
    "clearHeld": "Clear held mark",
    "loading": "Loading the position",
    "loadFailed": "Couldn't load your trades.",
    "marked": "{{ticker}} marked as held",
    "cleared": "Held mark cleared for {{ticker}}",
    "markFailed": "Couldn't change the held mark.",
    "hasTrades": "This stock has trades, so its position comes from them."
  },
  "section": {
    "title": "Transactions",
    "count_one": "{{count}} trade",
    "count_other": "{{count, number}} trades",
    "caption": "Trades for {{ticker}}, newest first",
    "loading": "Loading trades",
    "loadFailed": "Couldn't load your trades.",
    "emptyBody": "No trades yet. Add your first buy to track shares and average cost.",
    "limit": "A stock can hold up to {{limit, number}} trades.",
    "openingBalance": "Opening balance",
    "menuLabel": "Actions for {{type}} on {{date}}",
    "edit": "Edit",
    "delete": "Delete…",
    "rowLabel": "{{type}} {{shares}} shares at {{price}} on {{date}}"
  },
  "columns": {
    "date": "Date",
    "type": "Type",
    "shares": "Shares",
    "price": "Price",
    "fee": "Fee",
    "value": "Value",
    "note": "Note",
    "actions": "Actions"
  },
  "types": {
    "buy": "Buy",
    "sell": "Sell"
  },
  "fields": {
    "type": "Type",
    "date": "Date",
    "time": "Time",
    "shares": "Shares",
    "price": "Price per share",
    "fee": "Fee",
    "currency": "Currency",
    "note": "Note"
  },
  "dialog": {
    "addTitle": "Add trade",
    "editTitle": "Edit trade",
    "heading": "{{label}} · {{ticker}}",
    "description": "Date, shares and price are required.",
    "type": "Type",
    "date": "Date",
    "time": "Time (optional)",
    "shares": "Shares",
    "price": "Price per share",
    "fee": "Fee (optional)",
    "currency": "Currency",
    "currencyHint": "Set by this stock's first trade.",
    "note": "Note (optional)",
    "cancel": "Cancel",
    "add": "Add trade",
    "save": "Save changes",
    "backToStocks": "Back to stocks"
  },
  "preview": {
    "after": "After this trade: {{shares}} shares · average {{average}}",
    "soldOut": "After this trade: sold out"
  },
  "errors": {
    "dateFuture": "Date can't be in the future.",
    "negative": "Only {{held}} shares are held on {{date}}. A sell can't take the total below 0.",
    "negativeServer": "A sell can't take the total below 0 on {{date}}.",
    "currencyMismatch": "This stock's trades are in {{currency}}.",
    "saveFailed": "Couldn't save the trade. Try again.",
    "stockGone": "This stock no longer exists.",
    "gone": "This trade or stock no longer exists."
  },
  "delete": {
    "title": "Delete this trade?",
    "body": "{{type}} · {{shares}} shares at {{price}} on {{date}}. Your position will be recalculated.",
    "cancel": "Cancel",
    "delete": "Delete",
    "deleting": "Deleting…",
    "blocked": "A later sell on {{date}} needs these shares.",
    "failed": "Couldn't delete the trade. Try again."
  },
  "results": {
    "added_buy": "Buy added",
    "added_sell": "Sell added",
    "updated": "Trade updated",
    "deleted": "Trade deleted",
    "restored": "Trade restored",
    "restoreFailed": "Couldn't restore the trade."
  },
  "dateTime": "{{date}} · {{time}}"
} as const
