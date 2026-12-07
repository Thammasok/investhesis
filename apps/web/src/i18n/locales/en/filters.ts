export default {
  "yesNo": { "yes": "Yes", "no": "No" },
  "notHeldAnywhere": "Not held in any portfolio",
  "labels": {
    "held": "Held",
    "favorite": "Favorite",
    "exchange": "Exchange",
    "portfolio": "Portfolio"
  },
  "toolbar": {
    "searchLabel": "Search stocks",
    "searchPlaceholder": "Search ticker, name or theme",
    "clearSearch": "Clear search",
    "searchBadge": "Search: {{text}}",
    "removeSearch": "Remove search: {{text}}",
    "removeFilter": "Remove filter {{text}}",
    "clearAll": "Clear all",
    "activeFilter": "{{label}}: {{values}}",
    "result": "{{total}}{{suffix}}",
    "resultFiltered": "{{shown}} of {{total}}{{suffix}}"
  },
  "sheet": {
    "filters": "Filters",
    "active": "active",
    "clearAll": "Clear all",
    "show": "Show {{total}}",
    "findIn": "Find in {{label}}",
    "find": "Find",
    "noMatch": "No match",
    "option": "{{text}}, {{stocks}}"
  },
  "noFavorites": {
    "title": "No favorites yet",
    "body": "Press the star beside a stock to add it.",
    "clear": "Clear filters"
  },
  "noMatches": {
    "title": "No stocks match",
    "body": "Try a different search or fewer filters.",
    "clearAll": "Clear all"
  },
  "scope": {
    "label": "Scope",
    "all": "All stocks ({{count}})",
    "held": "Held stocks ({{count}})",
    "favorites": "Favorites ({{count}})",
    "portfolios": "Portfolios",
    "portfolio": "{{name}} ({{count}})",
    "lists": "Lists",
    "list": "{{name}} ({{count}})",
    "nameAll": "all stocks",
    "nameHeld": "held stocks",
    "nameFavorites": "favorite stocks",
    "nameList": "list {{name}}",
    "namePortfolio": "portfolio {{name}}"
  },
  "notes": {
    "emptyValue": "An empty {{label}} value isn't valid, so it was left out.",
    "badValue": "\"{{raw}}\" isn't a {{label}} value, so that filter was left out.",
    "searchTwice": "The search was given more than once, so it was left out.",
    "sortTwice": "The sort column was given more than once, so the default order is used.",
    "badSort": "\"{{raw}}\" isn't a column you can sort by, so the default order is used.",
    "dirTwice": "The sort direction was given more than once, so ascending is used.",
    "badDir": "\"{{raw}}\" isn't a sort direction, so ascending is used.",
    "scopeGone": "That list no longer exists. Showing all stocks.",
    "portfolioGone": "\"{{raw}}\" isn't one of your portfolios, so that filter was left out.",
    "chainGone": "\"{{raw}}\" isn't one of your chains, so that filter was left out.",
    "barePosition": "\"{{raw}}\" names a position without a chain, so that filter was left out. Pick a chain and position instead."
  }
} as const
