export default {
  "title": "Cash",
  "loading": "Loading cash",
  "loadFailed": "Cash couldn't be loaded.",
  "retry": "Try again",
  "caption": "Cash entries of {{name}}",
  "empty": "No cash yet. Deposit money to start buying in this portfolio.",
  "balances": "Cash balances",
  "actions": {
    "label": "Cash actions",
    "deposit": "Deposit",
    "withdraw": "Withdraw",
    "convert": "Convert",
    "dividend": "Dividend"
  },
  "kind": {
    "deposit": "Deposit",
    "withdrawal": "Withdrawal",
    "conversion": "Convert",
    "dividend": "Dividend",
    "opening": "Opening",
    "buy": "Buy",
    "sell": "Sell"
  },
  "kindName": {
    "deposit": "deposit",
    "withdrawal": "withdrawal",
    "conversion": "conversion",
    "dividend": "dividend",
    "opening": "opening cash",
    "buy": "buy",
    "sell": "sell"
  },
  "columns": {
    "date": "Date",
    "kind": "Kind",
    "details": "Details",
    "thb": "THB",
    "usd": "USD",
    "balanceThb": "THB balance",
    "balanceUsd": "USD balance",
    "actions": "Actions"
  },
  "table": {
    "noEffect": "no change",
    "tradeLink": "Edit the trade on the stock page",
    "rate": "{{paid}} @ {{rate}}"
  },
  "menu": {
    "label": "Actions for {{kind}} {{date}}",
    "edit": "Edit",
    "delete": "Delete…"
  },
  "dialog": {
    "addTitle": "Add cash entry",
    "editTitle": {
      "deposit": "Edit deposit",
      "withdrawal": "Edit withdrawal",
      "conversion": "Edit conversion",
      "dividend": "Edit dividend",
      "opening": "Edit opening cash"
    },
    "description": "Record a cash movement in {{name}}.",
    "kind": "Kind",
    "date": "Date",
    "time": "Time",
    "currency": "Currency",
    "pay": "Pay",
    "payTHB": "THB → USD",
    "payUSD": "USD → THB",
    "amount": "Amount",
    "amountPaid": "Amount paid",
    "amountReceived": "Amount received (after tax)",
    "rate": "Rate",
    "rateUnit": "THB per 1 USD",
    "receive": "You receive {{amount}}",
    "stock": "Stock",
    "stockPlaceholder": "Choose a stock",
    "stockSearch": "Search stocks",
    "stockEmpty": "No stock has been traded in this portfolio.",
    "deletedStock": "Deleted stock",
    "note": "Note",
    "noteCount": "{{count}}/{{max}}",
    "preview": "After this: THB {{thb}} · USD {{usd}}",
    "cancel": "Cancel",
    "submit": {
      "deposit": "Add deposit",
      "withdrawal": "Withdraw",
      "conversion": "Convert",
      "dividend": "Add dividend",
      "edit": "Save"
    },
    "noCurrency": "{{name}} has no currency.",
    "setCurrency": "Set currency",
    "saveFailed": "The entry could not be saved. Try again.",
    "gone": "This portfolio or entry no longer exists.",
    "limit": "A portfolio can hold up to {{limit}} cash entries.",
    "notTraded": "This stock has no trades in this portfolio."
  },
  "trade": {
    "loading": "Cash: …",
    "line": "Cash on {{date}}: {{cash}} · after: {{after}}",
    "short": "Not enough {{currency}}: {{amount}} short.",
    "add": "Add cash",
    "depositHint": "Cash added to {{name}} before this buy."
  },
  "problem": {
    "short": "Not enough {{currency}} on {{date}}: {{amount}} short.",
    "sameDay": "A same-day sell counts only if it has an earlier time."
  },
  "delete": {
    "title": {
      "deposit": "Delete this deposit?",
      "withdrawal": "Delete this withdrawal?",
      "conversion": "Delete this conversion?",
      "dividend": "Delete this dividend?",
      "opening": "Delete this opening cash?"
    },
    "body": "{{what}} on {{date}}. Balances change from the date on.",
    "refused": "Deleting it leaves {{currency}} short by {{amount}} on {{date}}.",
    "stockRefused": "Deleting {{ticker}} removes its sells, which leaves {{currency}} cash in {{name}} short by {{amount}} on {{date}}. Add cash to {{name}} first.",
    "openCash": "Open {{name}} cash",
    "cancel": "Cancel",
    "close": "Close",
    "delete": "Delete",
    "deleting": "Deleting…",
    "failed": "The entry could not be deleted. Try again."
  },
  "results": {
    "added": "Cash entry added",
    "updated": "Cash entry updated",
    "deleted": {
      "deposit": "Deposit deleted",
      "withdrawal": "Withdrawal deleted",
      "conversion": "Conversion deleted",
      "dividend": "Dividend deleted",
      "opening": "Opening cash deleted"
    },
    "restored": "Cash entry restored",
    "restoreFailed": "The entry could not be restored. Try again.",
    "restoreExists": "This entry already exists, so it was not restored."
  }
} as const
