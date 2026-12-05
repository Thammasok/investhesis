/** A research block in the owner's NVIDIA format: 7 suppliers, 1 tier-2, 8 customers, 3 channel, 3 competitors, 4 edges. */
export const NVIDIA_PASTE = JSON.stringify(
  {
    focal: { name: 'NVIDIA', ticker: 'NVDA' },
    suppliers: [
      { name: 'TSMC', ticker: 'TSM / 2330.TW', role: 'Wafers + CoWoS packaging', criticality: 'very_high' },
      { name: 'SK Hynix', ticker: '000660.KS', role: 'HBM memory', criticality: 'very_high' },
      { name: 'Micron', ticker: 'MU', role: 'HBM memory', criticality: 'high' },
      { name: 'Samsung Electronics', ticker: '005930.KS', role: 'HBM memory', criticality: 'high' },
      { name: 'Fabrinet', ticker: 'FN', role: 'Optical assembly', criticality: 'medium' },
      { name: 'Wistron', ticker: '3231.TW', role: 'Server boards', criticality: 'medium' },
      { name: 'Foxconn', ticker: '2317.TW', role: 'Server assembly', criticality: 'low' },
    ],
    tier2_suppliers: [
      { name: 'ASML', ticker: 'ASML', relation: 'ขายเครื่อง EUV ให้ TSMC/Samsung (กระทบ NVDA ทางอ้อม)' },
    ],
    customers: [
      { name: 'Microsoft', ticker: 'MSFT', type: 'hyperscaler', note: 'Azure GPU clusters' },
      { name: 'Meta', ticker: 'META', type: 'hyperscaler' },
      { name: 'Amazon', ticker: 'AMZN', type: 'hyperscaler' },
      { name: 'Alphabet', ticker: 'GOOGL', type: 'hyperscaler' },
      { name: 'Oracle', ticker: 'ORCL', type: 'cloud' },
      { name: 'CoreWeave', ticker: 'CRWV', type: 'neocloud', note: 'Large share of revenue' },
      { name: 'Tesla', ticker: 'TSLA', type: 'enterprise' },
      { name: 'Sovereign AI', type: 'government', note: 'Country-level programmes' },
    ],
    channel_partners_server_oem: [
      { name: 'Super Micro Computer', ticker: 'SMCI' },
      { name: 'Dell Technologies', ticker: 'DELL' },
      { name: 'Hewlett Packard Enterprise', ticker: 'HPE' },
    ],
    competitors_or_substitutes: [
      { name: 'AMD', ticker: 'AMD', relation: 'MI300 accelerators' },
      { name: 'Broadcom', ticker: 'AVGO', relation: 'Custom ASICs for hyperscalers' },
      { name: 'Intel', ticker: 'INTC', relation: 'Gaudi accelerators' },
    ],
    edges_to_watch: [
      'TSMC CoWoS capacity → how many GPUs NVDA can ship',
      'HBM supply from SK Hynix and Micron',
      'Hyperscaler capex guidance',
      'Export controls on China sales',
    ],
  },
  null,
  2,
)
