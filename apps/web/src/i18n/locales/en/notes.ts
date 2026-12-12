export default {
  "title": "Notes",
  "countWord_one": "note",
  "countWord_other": "notes",
  "section": {
    "add": "Add note",
    "addFirst": "Add the first note",
    "emptyTitle": "No notes yet",
    "emptyBody": "Keep research, call notes and ideas about {{ticker}} here.",
    "loading": "Loading notes",
    "loadFailed": "Notes could not be loaded.",
    "viewAll": "View all in Notes"
  },
  "row": {
    "name": "{{title}}, {{date}}",
    "namePinned": "{{title}}, pinned, {{date}}",
    "pinned": "pinned",
    "edited": "Edited {{date}}"
  },
  "sheet": {
    "newTitle": "New note",
    "created": "Created {{date}}",
    "edited": "Edited {{date}}",
    "edit": "Edit",
    "pin": "Pin",
    "unpin": "Unpin",
    "openInNotes": "Open in Notes",
    "more": "More actions for {{title}}",
    "delete": "Delete note",
    "loadingBody": "Loading the note",
    "missing": "This note no longer exists.",
    "close": "Close",
    "loadFailed": "The note could not be loaded.",
    "emptyBody": "No text in this note.",
    "newWindow": "(opens in a new tab)"
  },
  "form": {
    "title": "Title",
    "body": "Note",
    "counter": "{{count}} / {{max}}",
    "save": "Save note",
    "saving": "Saving",
    "cancel": "Cancel",
    "problems": {
      "titleRequired": "Enter a title",
      "titleLength": "The title must be 1-120 characters on one line.",
      "bodyTooLong": "The note is too long: at most 50,000 characters of text.",
      "bodyTooLarge": "The note is too large: at most 200 KB with its formatting.",
      "bodyInvalid": "The note's formatting is not valid."
    }
  },
  "delete": {
    "title": "Delete \"{{title}}\"?",
    "body": "The note is deleted. You can undo for a few seconds.",
    "cancel": "Cancel",
    "delete": "Delete note",
    "deleting": "Deleting"
  },
  "discard": {
    "title": "Discard your changes?",
    "body": "Your edits to this note are not saved.",
    "keep": "Keep editing",
    "discard": "Discard"
  },
  "results": {
    "saved": "Note saved",
    "pinned": "Note pinned",
    "unpinned": "Note unpinned",
    "deleted": "Note deleted",
    "restored": "Note restored",
    "saveFailed": "Couldn't save the note. Try again.",
    "pinFailed": "Couldn't change the pin.",
    "deleteFailed": "Couldn't delete the note.",
    "restoreFailed": "Couldn't restore the note.",
    "gone": "This note or stock no longer exists.",
    "limitStock_one": "This stock already has {{count}} note.",
    "limitStock_other": "This stock already has {{count}} notes.",
    "limitInvestor_one": "You already have {{count}} note, the most allowed.",
    "limitInvestor_other": "You already have {{count}} notes, the most allowed."
  },
  "editor": {
    "toolbar": "Formatting",
    "placeholder": "Write your note…",
    "loading": "Loading the editor",
    "loadFailed": "The editor could not be loaded.",
    "tryAgain": "Try again",
    "tooltip": "{{name}} ({{shortcut}})",
    "buttons": {
      "heading2": "Heading 2",
      "heading3": "Heading 3",
      "bold": "Bold",
      "italic": "Italic",
      "strike": "Strikethrough",
      "bulletList": "Bulleted list",
      "orderedList": "Numbered list",
      "blockquote": "Quote",
      "code": "Inline code",
      "codeBlock": "Code block",
      "link": "Link",
      "rule": "Horizontal rule",
      "undo": "Undo",
      "redo": "Redo"
    },
    "link": {
      "address": "Address",
      "hint": "Use an http, https or mailto address.",
      "invalid": "Only http, https and mailto addresses can be linked.",
      "save": "Save link",
      "remove": "Remove link"
    }
  }
} as const
