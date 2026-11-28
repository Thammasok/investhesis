export default {
  "menu": {
    "export": "Export",
    "none": "No stocks to export",
    "downloadCsv": "Download CSV",
    "stocks_one": "({{count}} stock)",
    "stocks_other": "({{count, number}} stocks)",
    "copyTable": "Copy as table",
    "rows_one": "({{count}} row)",
    "rows_other": "({{count, number}} rows)",
    "backUp": "Back up all data…",
    "copied_one": "Copied {{count}} row",
    "copied_other": "Copied {{count, number}} rows",
    "copyRefused": "Couldn't copy: your browser blocked the clipboard. Use Download CSV instead."
  },
  "backup": {
    "title": "Export",
    "description": "Download everything: each stock with its lenses and holding, your lists, and your concentration settings.",
    "downloadJson": "Download JSON",
    "downloadCsv": "Download CSV",
    "preparing": "Preparing…",
    "failed": "Couldn't download the backup. Check your connection and try again.",
    "formats": "JSON is the complete backup. CSV has one row per stock with its lists and holding, and can be imported again here.",
    "private": "These files include your shares and costs. Keep them private.",
    "onlySome": "To export only some stocks, filter the Stocks page and use Export there."
  }
} as const
