export default {
  "stockGone": "This stock no longer exists.",
  "entryGone": "This entry or stock no longer exists.",
  "title": "Thesis",
  "count_one": "{{count}} entry",
  "count_other": "{{count, number}} entries",
  "section": {
    "add": "Add entry",
    "loading": "Loading thesis entries",
    "loadFailed": "Couldn't load the thesis entries.",
    "advice": "Your own reasoning, not advice.",
    "emptyTitle": "No thesis yet",
    "emptyBody": "Write down why you hold or watch this stock, so you can check it later.",
    "addFirst": "Add first entry"
  },
  "entry": {
    "edited": "Edited {{date}}",
    "showMore": "Show more",
    "showLess": "Show less",
    "targetPrice": "Target price",
    "invalidation": "Invalidation",
    "edit": "Edit",
    "delete": "Delete",
    "name": "{{type}} entry of {{date}}",
    "editLabel": "Edit {{name}}",
    "deleteLabel": "Delete {{name}}"
  },
  "fields": {
    "type": "Type",
    "date": "Date",
    "dateServer": "The date",
    "note": "Thesis",
    "targetPrice": "Target price",
    "invalidation": "Invalidation conditions"
  },
  "dialog": {
    "addTitle": "Add thesis entry",
    "editTitle": "Edit thesis entry",
    "heading": "{{label}} · {{ticker}}",
    "description": "Fields marked optional can be left empty.",
    "backToStocks": "Back to stocks",
    "targetPrice": "Target price (optional)",
    "invalidation": "Invalidation conditions (optional)",
    "invalidationPlaceholder": "What would prove this thesis wrong?",
    "cancel": "Cancel",
    "addEntry": "Add entry",
    "save": "Save",
    "dateFuture": "The date can't be in the future."
  },
  "delete": {
    "title": "Delete this entry?",
    "body": "The {{type}} entry of {{date}} will be deleted.",
    "cancel": "Cancel",
    "delete": "Delete",
    "deleting": "Deleting…"
  },
  "results": {
    "saveFailed": "Couldn't save the entry. Try again.",
    "deleteFailed": "Couldn't delete the entry.",
    "restoreFailed": "Couldn't restore the entry.",
    "restored": "Entry restored",
    "added": "Entry added",
    "updated": "Entry updated",
    "deleted": "Entry deleted"
  }
} as const
