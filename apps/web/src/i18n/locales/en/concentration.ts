export default {
  "title": "Concentration",
  "description": "How your stocks are spread across each lens.",
  "inScope": " in scope",
  "settings": "Settings",
  "seeConcentration": "See concentration",
  "empty": {
    "title": "Nothing to group yet",
    "body": "Add stocks to see how they are spread across each lens.",
    "add": "Add stock",
    "import": "Import",
    "listEmpty": "{{name}} has no stocks yet.",
    "openList": "Open {{name}}",
    "noneHeld": "No stock is marked as held yet.",
    "markHoldings": "Mark holdings on a stock's page.",
    "noneFavorite": "No stock is starred yet.",
    "markFavorites": "Press the star beside a stock on the Stocks page."
  },
  "controls": {
    "groupBy": "Group by",
    "measure": "Measure",
    "count": "Count",
    "value": "Value at cost",
    "needsRate": "USD holdings in this scope need an exchange rate. Save a rate to see value at cost.",
    "setRate": "Set rate",
    "noAmounts": "No held stock in this scope has shares and cost."
  },
  "summary": {
    "byValue": "value at cost",
    "byCount": "the stocks",
    "none": "No group at {{threshold}}% or more of {{by}}",
    "flagged_one": "{{count}} group at {{threshold}}% or more of {{by}}",
    "flagged_other": "{{count}} groups at {{threshold}}% or more of {{by}}",
    "flaggedItem": "{{label}} — {{share}}%",
    "noRate": "No exchange rate saved",
    "rate": "1 USD = {{rate}} THB",
    "rateSaved": "1 USD = {{rate}} THB, saved {{date}}",
    "line": "Threshold {{threshold}}% · {{rate}}",
    "zeroCost": "Every valued stock has a cost of 0, so there are no shares."
  },
  "notes": {
    "portfolioScope": "Figures are for {{name}} only.",
    "badLens": "That grouping isn't available. Showing {{lens}}.",
    "badMeasure": "That measure isn't available. Showing Count.",
    "notInValue": "Not in the value:",
    "noAmount_one": "{{count}} held stock without shares or cost",
    "noAmount_other": "{{count}} held stocks without shares or cost",
    "needsRate_one": "{{count}} USD holding needs a rate",
    "needsRate_other": "{{count}} USD holdings need a rate",
    "setRate": "Set rate",
    "notHeld": "{{stocks}} not held",
    "multiValue": "A stock with several {{noun}} counts in each of them, so the shares add up to more than 100%.",
    "advice": "These groupings and costs are your own classifications, not advice."
  },
  "multiNoun": {
    "valueChain": "value chains",
    "valueChainPosition": "chain positions",
    "customers": "customers",
    "revenueTypes": "revenue types",
    "themes": "themes",
    "indexMembership": "index memberships"
  },
  "table": {
    "caption": "Stocks grouped by {{lens}}, {{measure}}, {{scope}}",
    "byValue": "by value at cost",
    "byCount": "by number of stocks",
    "group": "Group",
    "valueThb": "Value (THB)",
    "stocks": "Stocks",
    "share": "Share",
    "flag": "Flag",
    "showStocks": "Show stocks in {{group}}",
    "over": "Over {{threshold}}%"
  },
  "dialog": {
    "title": "Concentration settings",
    "threshold": "Warning threshold",
    "thresholdHelp": "Flag any group at this share or more (1–100).",
    "rateLabel": "1 USD =",
    "rateAria": "Exchange rate, THB per 1 USD",
    "rateHelp": "Used to add USD costs to THB values.",
    "rateHelpSaved": "Used to add USD costs to THB values. Saved {{date}}.",
    "noRateHelp": "No rate saved. USD holdings are left out of value weights until you add one.",
    "clearRate": "Clear rate",
    "cancel": "Cancel",
    "save": "Save",
    "thresholdError": "Warning threshold must be a whole number from 1 to 100.",
    "rateError": "Exchange rate must be greater than 0, with up to 12 digits before the point and up to 6 decimal places."
  },
  "results": {
    "saved": "Settings saved",
    "unknownAction": "Unknown action.",
    "invalid": "Some values aren't valid.",
    "saveFailed": "Couldn't save the settings. Try again."
  }
} as const
