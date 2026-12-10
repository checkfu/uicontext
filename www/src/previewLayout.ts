import * as stylex from "@stylexjs/stylex"
import { leading } from "../../src/tokens.stylex.ts"

// Layouts for a preview's live content: a centered row, a column, a wider column; and a tinted pill.

export const preview = stylex.create({
	row: { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "0.6rem" },
	stack: { display: "grid", gap: "0.9rem", minWidth: 0, width: "min(100%, 28rem)" },
	wide: { minWidth: 0, width: "min(100%, 36rem)" },
	gallery: { position: "relative", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: "1rem", minInlineSize: 0, overflowX: "auto", overscrollBehaviorX: "contain" },
	pill: { paddingTop: "0.125rem", paddingBottom: "0.125rem", paddingInline: "0.5rem", borderRadius: 999, fontSize: "0.75rem", fontWeight: 500, lineHeight: leading.body },
})
