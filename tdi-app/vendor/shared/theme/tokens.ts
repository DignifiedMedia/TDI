/** Shared Dignified brand tokens. */
export const theme = { colors: { navy: "#17243D", gold: "#C6A15B", white: "#FFFFFF", ash: "#E9EAED", black: "#171717", muted: "#747B89", border: "#E2E5E9", canvas: "#F7F7F5", success: "#287A56", danger: "#B54747" }, radius: { sm: 8, md: 14, lg: 22, pill: 999 }, spacing: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } } as const;
export type Theme = typeof theme;
