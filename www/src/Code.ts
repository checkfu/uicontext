import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../src/Sx.ts"
import type { Style } from "../../src/Sx.ts"
import { color, leading } from "../../src/tokens.stylex.ts"
import type { Line } from "./Highlight.ts"
import { syntax } from "./site.stylex.ts"

const styles = stylex.create({
	pre: {
		margin: 0,
		paddingTop: "1rem",
		paddingBottom: "1rem",
		paddingLeft: 0,
		paddingRight: 0,
		overflow: "auto",
		overscrollBehaviorX: "contain",
		backgroundColor: color.raised,
		color: color.fg,
		fontSize: "0.8125rem",
		lineHeight: leading.prose,
		tabSize: 2,
		counterReset: "line",
		scrollbarWidth: "thin",
		scrollbarColor: `${color.line} transparent`,
		outlineOffset: { default: null, ":focus-visible": "-2px" },
	},
	code: { display: "block", minWidth: "fit-content" },
	line: { display: "block", minHeight: "1.7em", paddingInline: "1.25rem", whiteSpace: "pre" },
	numbered: {
		paddingInlineStart: 0,
		"::before": {
			counterIncrement: "line",
			content: "counter(line)",
			display: "inline-block",
			width: "3.25rem",
			paddingInlineEnd: "1.25rem",
			color: color.faint,
			textAlign: "right",
			userSelect: "none",
		},
	},
})

const tokens = stylex.create({
	keyword: { color: syntax.keyword },
	string: { color: syntax.string },
	number: { color: syntax.number },
	type: { color: syntax.type },
	function: { color: syntax.function },
	property: { color: syntax.property },
	comment: { color: syntax.comment, fontStyle: "italic" },
	punctuation: { color: syntax.punctuation },
})

/** Highlighted lines in a `<pre>`, numbered by CSS; `style` places the block in its frame. */
export const CodeLines = <M>(
	h: Html.H<M>,
	options: { readonly lines: ReadonlyArray<Line>; readonly lang: string; readonly numbers?: boolean; readonly label?: string; readonly style?: Style },
): View.Content<M> =>
	h.pre
		.attrs({
			"data-lang": options.lang,
			tabindex: "0",
			"aria-label": options.label,
			translate: "no",
			...sx(styles.pre, options.style),
		})
		.children(
			h.code.attrs(sx(styles.code)).children(
				options.lines.map((line) =>
					h.span.attrs(sx(styles.line, options.numbers !== false && styles.numbered)).children(
						line.map((token) => (token.kind === "plain" ? token.text : h.span.attrs(sx(tokens[token.kind])).children(token.text))),
					),
				),
			),
		)
