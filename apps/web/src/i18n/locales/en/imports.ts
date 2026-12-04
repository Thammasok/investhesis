export default {
  "title": "Import stocks",
  "dialogDescription": "Import stocks from a CSV or Excel file.",
  "page": {
    "title": "Import / export",
    "description": "Import stocks from CSV or Excel, or download all your data.",
    "importTitle": "Import",
    "importDescription": "Add many stocks at once from a CSV or Excel file.",
    "importButton": "Import stocks"
  },
  "steps": {
    "label": "Import steps",
    "file": "File",
    "review": "Review",
    "done": "Done"
  },
  "headings": {
    "file": "Choose file",
    "review": "Review",
    "done": "Done"
  },
  "busy": {
    "checking": "Checking file…",
    "importing": "Importing…"
  },
  "chooseAnother": "Choose another",
  "rows_one": "{{count, number}} row",
  "rows_other": "{{count, number}} rows",
  "counts": {
    "new": "{{n}} new",
    "duplicate": "{{n}} duplicate",
    "error": "{{n}} error"
  },
  "warnings": {
    "unknownColumn": "Unknown column \"{{name}}\" ignored",
    "duplicateColumn": "Duplicate column \"{{name}}\" ignored",
    "other": "Some columns in the file were ignored."
  },
  "newChains": {
    "all_one": "{{count}} new chain will be created: {{names}}.",
    "all_other": "{{count}} new chains will be created: {{names}}.",
    "more_other": "{{count}} new chains will be created: {{names}} and {{rest}} more."
  },
  "ignored": {
    "lead": "Lists and holdings columns are not imported:",
    "after": "Add the stocks to lists and mark holdings in the app after the import."
  },
  "errorRowsNotImported": "Error rows are not imported.",
  "importStocks_one": "Import {{count}} stock",
  "importStocks_other": "Import {{count, number}} stocks",
  "listGone": "That list no longer exists. Choose another list.",
  "templates": {
    "start": "Start from the template:",
    "csv": "CSV template",
    "xlsx": "Excel template",
    "failed": "Could not download the template. Try again."
  },
  "drop": {
    "chooseFile": "Choose file",
    "prompt": "Drop a .csv or .xlsx file here, or",
    "limits": "Up to 1 MB and 1,000 rows. Only the first sheet is read."
  },
  "table": {
    "show": "Show:",
    "showLabel": "Show",
    "filters": {
      "all": "All",
      "new": "New",
      "duplicate": "Duplicates",
      "error": "Errors"
    },
    "shown": {
      "all": "all",
      "new": "new",
      "duplicate": "duplicates",
      "error": "errors"
    },
    "empty": {
      "new": "No new rows.",
      "duplicate": "No duplicate rows.",
      "error": "No rows with errors."
    },
    "caption": "Rows in {{fileName}}, showing {{shown}}",
    "region": "Rows of the file",
    "columns": {
      "row": "Row",
      "ticker": "Ticker",
      "market": "Market",
      "name": "Name",
      "status": "Status",
      "details": "Details"
    },
    "status": {
      "new": "New",
      "duplicate": "Duplicate",
      "error": "Error"
    },
    "alreadySaved": "Already saved",
    "problem": "{{path}}: {{message}}",
    "warning": "Note: {{message}}"
  },
  "target": {
    "addToList": "Add to list",
    "chooseList": "Choose a list",
    "newList": "New list…",
    "newListName": "New list name",
    "duplicates": "Duplicates",
    "skip": "Skip",
    "skipHint": "Keep saved stocks as they are",
    "update": "Update",
    "updateHint": "Overwrite with this file's non-empty values"
  },
  "summary": {
    "finished": "Import finished into \"{{name}}\"",
    "counts": "{{created}} created · {{skipped}} skipped · {{updated}} updated · {{failed}} failed",
    "open": "Open {{name}}",
    "downloadErrors": "Download error rows (CSV)",
    "another": "Import another"
  }
} as const
