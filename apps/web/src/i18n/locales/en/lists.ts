export default {
  "title": "Lists",
  "count_one": "{{count, number}} list",
  "count_other": "{{count, number}} lists",
  "newList": "New list",
  "empty": {
    "title": "No lists yet",
    "body": "Lists group stocks, e.g. \"Core holdings\"."
  },
  "table": {
    "caption": "Your lists, sorted by name ascending",
    "name": "Name",
    "stocks": "Stocks",
    "actions": "Actions",
    "actionsFor": "Actions for {{name}}",
    "rename": "Rename…",
    "delete": "Delete…"
  },
  "detail": {
    "rename": "Rename",
    "delete": "Delete",
    "moreActions": "More actions",
    "importInto": "Import into it",
    "empty": "This list is empty.",
    "or": "or",
    "tableCaption": "Stocks in {{name}}",
    "remove": "Remove {{ticker}} from {{name}}"
  },
  "nameDialog": {
    "newTitle": "New list",
    "renameTitle": "Rename list",
    "name": "Name",
    "create": "Create",
    "creating": "Creating…",
    "save": "Save",
    "saving": "Saving…"
  },
  "deleteDialog": {
    "title": "Delete {{name}}?",
    "noStocks": "It has no stocks.",
    "staysSaved_one": "Its {{count}} stock stays saved.",
    "staysSaved_other": "Its {{count, number}} stocks stay saved.",
    "delete": "Delete",
    "deleting": "Deleting…"
  },
  "picker": {
    "addStock": "Add stock",
    "noSavedStocks": "You have no saved stocks yet.",
    "addAStock": "Add a stock",
    "allIn": "All saved stocks are in this list",
    "search": "Search ticker or name",
    "noMatch": "No stocks match."
  },
  "check": {
    "nameRequired": "Enter a name for the list.",
    "nameLength": "Use 1 to {{max}} characters."
  },
  "results": {
    "deleted": "{{name}} deleted",
    "created": "List created",
    "renamed": "List renamed",
    "gone": "This list no longer exists. The page was refreshed.",
    "createFailed": "Couldn't create the list. Try again.",
    "renameFailed": "Couldn't rename the list. Try again.",
    "deleteFailed": "Couldn't delete {{name}}. Try again.",
    "undoFailed": "Couldn't undo. Add {{ticker}} to the list again.",
    "alreadyIn": "{{ticker}} is already in {{name}}. The page was refreshed.",
    "notFound": "{{ticker}} or {{name}} no longer exists. The page was refreshed.",
    "addFailed": "Couldn't add {{ticker}} to {{name}}. Try again.",
    "alreadyRemoved": "{{ticker}} is already removed from {{name}}. The page was refreshed.",
    "removeFailed": "Couldn't remove {{ticker}} from {{name}}. Try again.",
    "removed": "Removed {{ticker}} from {{name}}",
    "added": "Added {{ticker}} to {{name}}"
  }
} as const
