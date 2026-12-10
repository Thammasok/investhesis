export default {
  "stockGone": "This stock no longer exists.",
  "entryGone": "This entry or stock no longer exists.",
  "title": "CEO history",
  "current_one": "Current: {{style}} · {{count}} year",
  "current_other": "Current: {{style}} · {{count, number}} years",
  "currentNone": "Current: not set",
  "section": {
    "add": "Add year",
    "loading": "Loading CEO history",
    "loadFailed": "Couldn't load the CEO history.",
    "emptyTitle": "No CEO history yet",
    "emptyBody": "Record who led the company each year and in what style, so you can see how it changed."
  },
  "entry": {
    "showMore": "Show more",
    "showLess": "Show less",
    "edit": "Edit {{year}} CEO entry",
    "delete": "Delete {{year}} CEO entry"
  },
  "fields": {
    "year": "Year",
    "ceoName": "CEO name",
    "style": "Style",
    "note": "Note"
  },
  "dialog": {
    "addTitle": "Add CEO year",
    "editTitle": "Edit CEO year",
    "heading": "{{label}} · {{ticker}}",
    "description": "The note can be left empty.",
    "backToStocks": "Back to stocks",
    "note": "Note (optional)",
    "stylePlaceholder": "Select a style",
    "yearTaken": "{{year}} already has an entry ({{name}}). Edit it instead.",
    "yearTakenGeneric": "{{year}} already has an entry. Edit it instead.",
    "cancel": "Cancel",
    "addYear": "Add year",
    "save": "Save"
  },
  "delete": {
    "title": "Delete the {{year}} CEO entry?",
    "body": "The entry for {{name}} will be deleted.",
    "cancel": "Cancel",
    "delete": "Delete",
    "deleting": "Deleting…"
  },
  "results": {
    "saveFailed": "Couldn't save the entry. Try again.",
    "deleteFailed": "Couldn't delete the entry.",
    "restoreFailed": "Couldn't restore the entry.",
    "restoreTaken": "Couldn't restore the entry: {{year}} already has an entry ({{name}}).",
    "restoreTakenGeneric": "Couldn't restore the entry: {{year}} already has an entry.",
    "restored": "Entry restored",
    "added": "Entry added",
    "updated": "Entry updated",
    "deleted": "Entry deleted"
  }
} as const
