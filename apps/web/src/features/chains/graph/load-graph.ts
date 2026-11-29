/** The one place that imports the canvas. Its own file so a test can stand in for the chunk (a failed `import()` of a mocked module is cached by Vitest). */
export const loadChainGraph = () => import('./chain-graph')
