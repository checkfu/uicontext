import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { CodeLines } from "./Code.ts"
import { CopyIcon } from "./Copy.ts"
import { highlight, highlightShell } from "./Highlight.ts"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import { color } from "../../src/tokens.stylex.ts"
import { pill } from "./controls.ts"

// A code block for the docs: highlighted, numbered when it's a whole file, a copy button in its
// corner, and folded behind "Expand" when it's long.

const styles = stylex.create({
	block: { position: "relative", minWidth: 0, backgroundColor: color.raised },
	framed: { borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: "0.75rem", overflow: "hidden" },
	// the copy button keeps the code's background, so a line scrolling under it doesn't run into it
	copy: { position: "absolute", top: "0.5rem", right: "0.5rem", zIndex: 1, borderRadius: "0.5rem", backgroundColor: color.raised },
	code: { paddingRight: "3rem" },
	folded: { maxHeight: "22rem", overflow: "hidden" },
	fold: {
		position: "absolute",
		top: "auto",
		right: 0,
		bottom: 0,
		left: 0,
		display: "grid",
		placeItems: "end center",
		height: "8rem",
		paddingBottom: "1.25rem",
		backgroundImage: `linear-gradient(to bottom, transparent, ${color.raised} 72%)`,
	},
	unfold: { display: "flex", justifyContent: "center", paddingTop: "0.25rem", paddingBottom: "1rem" },
})

const Message = UiSchema.TaggedEnum({ ClickedExpand: {}, ClickedCollapse: {} })

export const CodeBlock = Html.component({
	name: "CodeBlock",
	props: Schema.Struct({
		source: Schema.String,
		/** what the block is, for its accessible name and copy button: "sizes.ts" */
		label: Schema.String,
		/** "ts" by default; "sh" for commands */
		lang: Schema.optional(Schema.String),
		/** line numbers, for whole files */
		numbered: Schema.optional(Schema.Boolean),
		/** lines shown before the rest folds behind "Expand": 20 by default, 0 never folds */
		fold: Schema.optional(Schema.Number),
		/** a border of its own, for a block that stands alone on the page */
		framed: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ expanded: Schema.Boolean }),
	message: Message,
	restore: false,
}).make({
	init: () => ({ expanded: false }),
	update: {
		ClickedExpand: ($) => $.evolve({ expanded: true }),
		ClickedCollapse: ($) => $.evolve({ expanded: false }),
	},
	view: (h, { expanded }) => {
		const { source, label, lang = "ts", numbered = false, fold = 20, framed = false } = h.props
		const lines = lang === "sh" ? highlightShell(source) : highlight(source)
		const long = fold > 0 && lines.length > fold + 4
		const folded = long && !expanded
		return h.div.attrs(sx(styles.block, framed && styles.framed)).children(
			h.div.attrs(sx(styles.copy)).children(CopyIcon(h, { key: source, props: { value: source, label: `Copy ${label}` } })),
			CodeLines(h, { lines, lang, numbers: numbered, label, style: [styles.code, folded && styles.folded] }),
			folded
				? h.div.attrs({ "data-copy-skip": "", ...sx(styles.fold) }).children(
					h.button.attrs({ type: "button", "aria-label": `Expand ${label}`, ...sx(pill.root) }).on("click", Message.ClickedExpand()).children("Expand"),
				)
				: long
				? h.div.attrs({ "data-copy-skip": "", ...sx(styles.unfold) }).children(
					h.button.attrs({ type: "button", "aria-label": `Collapse ${label}`, ...sx(pill.root) }).on("click", Message.ClickedCollapse()).children("Collapse"),
				)
				: null,
		)
	},
})
