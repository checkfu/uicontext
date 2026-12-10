import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Resizable } from "../../../../src/Resizable.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space, family } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { inlineSize: "100%", blockSize: 300, borderWidth: 1, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden", backgroundColor: color.panel },
	code: { margin: 0, padding: space.lg, fontFamily: family.mono, fontSize: font.sm, lineHeight: leading.prose, color: color.fg, whiteSpace: "pre" },
	terminal: { margin: 0, padding: space.lg, fontFamily: family.mono, fontSize: font.xs, lineHeight: leading.prose, color: color.muted, backgroundColor: color.raised, blockSize: "100%", boxSizing: "border-box", whiteSpace: "pre-wrap" },
})

// an editor over its terminal: drag the handle up and down, or fold the terminal away
export const EditorTerminal = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.frame)).children(
		Resizable(h, {
			label: "Editor and terminal",
			direction: "vertical",
			panels: [
				{ id: "editor", label: "Editor", defaultSize: 65, min: 30, content: h.pre.attrs(sx(styles.code)).children("export const retry = (attempt: number) =>\n  Math.min(30_000, 2 ** attempt * 250)\n") },
				{ id: "terminal", label: "Terminal", defaultSize: 35, min: 20, collapsible: true, content: h.pre.attrs(sx(styles.terminal)).children("$ bun test retry\n✓ backs off exponentially (2 ms)\n✓ caps at 30 seconds (1 ms)\n\n2 passed") },
			],
		}),
	)

export const example = { title: "Stacked", description: "`direction: \"vertical\"`: the arrow keys move the handle up and down.", order: 1, stage: "fill" }
