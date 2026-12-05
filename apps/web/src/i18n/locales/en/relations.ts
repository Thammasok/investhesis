export default {
  "title": "Relations",
  "count_one": "{{count}} relation",
  "count_other": "{{count, number}} relations",
  "section": {
    "add": "Add relation",
    "loading": "Loading relations",
    "loadFailed": "Relations could not be loaded.",
    "emptyBody": "No suppliers, customers or competitors recorded for {{ticker}} yet.",
    "showAll": "Show all {{count}}",
    "showFewer": "Show fewer"
  },
  "group": {
    "suppliers": "Suppliers",
    "tier2": "Tier-2 suppliers",
    "customers": "Customers",
    "competitors": "Competitors"
  },
  "segment": {
    "hyperscaler": "Hyperscaler",
    "cloud": "Cloud",
    "neocloud": "Neocloud",
    "enterprise": "Enterprise",
    "consumer": "Consumer",
    "government": "Government",
    "oem_channel": "OEM / channel",
    "other": "Other",
    "notSet": "Not set"
  },
  "criticality": {
    "very_high": "Very high",
    "high": "High",
    "medium": "Medium",
    "low": "Low",
    "notSet": "Not set"
  },
  "badge": {
    "outside": "Outside",
    "held": "Held"
  },
  "role": {
    "supplier": "supplier",
    "customer": "customer",
    "competitor": "competitor",
    "tier2": "tier-2 supplier"
  },
  "entry": {
    "via": "via {{names}}",
    "more": "More",
    "less": "Less",
    "menu": "Actions for {{name}} as a {{role}}",
    "market": "{{market}} · {{ticker}}"
  },
  "menu": {
    "edit": "Edit relation",
    "delete": "Delete relation",
    "editLink": "Edit link",
    "deleteLink": "Delete link",
    "editCompany": "Edit company",
    "link": "Link to saved stock…",
    "addSupplierOf": "Add supplier of {{name}}"
  },
  "dialog": {
    "addTitle": "Add relation",
    "editTitle": "Edit relation",
    "addSupplierTitle": "Add supplier of {{name}}",
    "description": "Fields marked optional can be left empty.",
    "kind": "Relation",
    "supplier": "Supplier of {{ticker}}",
    "customer": "Customer of {{ticker}}",
    "competitor": "Competitor of {{ticker}}",
    "company": "Company",
    "companyPlaceholder": "Search stocks or type a name",
    "companyRequired": "Choose a company or stock.",
    "roleNamed": "What {{name}} supplies (optional)",
    "roleGeneric": "What it supplies (optional)",
    "criticality": "Criticality",
    "segment": "Segment",
    "note": "Note (optional)",
    "ticker": "Ticker (optional)",
    "newHint": "Saved as an outside company: it is not priced or classified.",
    "newBadge": "New",
    "sentenceSupplies": "{{from}} supplies {{to}}",
    "sentenceCompetes": "{{a}} competes with {{b}}",
    "cancel": "Cancel",
    "add": "Add",
    "save": "Save",
    "exists": "This relation is already recorded.",
    "editIt": "Edit it",
    "gone": "This stock or company no longer exists.",
    "limit": "A limit of relations or companies is reached.",
    "failed": "Couldn't save the relation. Try again."
  },
  "combobox": {
    "savedStocks": "Saved stocks",
    "outside": "Outside companies",
    "addOutside": "Add outside company \"{{text}}\"",
    "loading": "Loading…",
    "loadFailed": "Couldn't load stocks and companies.",
    "empty": "No match."
  },
  "company": {
    "editTitle": "Edit company",
    "name": "Name",
    "ticker": "Ticker (optional)",
    "note": "Note (optional)",
    "used_one": "Used in {{count}} relation.",
    "used_other": "Used in {{count, number}} relations.",
    "nameTaken": "Another outside company has this name.",
    "gone": "This company no longer exists.",
    "failed": "Couldn't save the company. Try again."
  },
  "link": {
    "title": "Link {{name}} to a saved stock",
    "stock": "Saved stock",
    "pick": "Choose a stock",
    "counting": "Counting what will move…",
    "figures": "{{moved}} relations move to {{ticker}}, {{merged}} merged with one {{ticker}} already has, {{dropped}} dropped. The outside company {{name}} is then deleted. This can't be undone.",
    "cancel": "Cancel",
    "confirm": "Link and move",
    "failed": "Couldn't link the company. Try again.",
    "gone": "This stock or company no longer exists."
  },
  "results": {
    "added": "Added {{name}} as a {{role}}",
    "updated": "Relation updated",
    "deleted": "Removed {{name}} as a {{role}}",
    "sweptToo": "{{names}} was removed too, as it had no other link.",
    "restored": "Relation restored",
    "restoreFailed": "Couldn't restore the relation.",
    "deleteFailed": "Couldn't delete the relation.",
    "companySaved": "Company updated",
    "linked": "{{name}} is now linked to {{ticker}}"
  }
} as const
