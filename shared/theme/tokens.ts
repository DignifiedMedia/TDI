/** Shared brand tokens. Replace placeholder navy/gold values here after brand approval. */
export const theme = { colors: { navy: "#101B35", gold: "#C8A45D", white: "#FFFFFF", ash: "#F1F2F4", black: "#111318", muted: "#747B89", border: "#E2E5EA" }, radius: { sm: 8, md: 14, lg: 22, pill: 999 }, spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } } as const;
export type Theme = typeof theme;
