import * as stylex from "@stylexjs/stylex"

// Layouts for a preview's live content: a centered row and a column.

export const preview = stylex.create({
	row: { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "0.6rem" },
	stack: { display: "grid", gap: "0.9rem", minWidth: 0, width: "min(100%, 28rem)" },
})
