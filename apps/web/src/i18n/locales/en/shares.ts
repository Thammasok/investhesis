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
  "dateTime": "{{date}} · {{time}}"
} as const
