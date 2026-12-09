import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../../../../src/Button.ts"
import { browserClipboardLayer } from "../../../../src/BrowserClipboard.ts"
import { CopyText } from "../../../../src/Clipboard.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, family, font, space } from "../../../../src/tokens.stylex.ts"

// Copy from a control of your own, such as a menu item, with `CopyText`. It writes to the Clipboard
// above: the browser's here, the phone's on Native, or a test's from `clipboardLayer`.

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md },
	sha: { fontFamily: family.mono, fontSize: font.sm },
	status: { color: color.muted, fontSize: font.sm },
})

const Message = UiSchema.TaggedEnum({ PressedCopy: {}, Copied: { ok: Schema.Boolean } })

const sha = "4c2c8157e0a1"

export const CopySha = Html.component({
	name: "CopySha",
	model: Schema.Struct({ status: Schema.String }),
	message: Message,
}).make({
	init: () => ({ status: "" }),
	update: {
		PressedCopy: ($) => $.run(CopyText.make({ text: sha }).pipe(Command.map((ok) => Message.Copied({ ok })))),
		Copied: ($, { ok }) => $.evolve({ status: ok ? "Copied" : "Couldn't copy. Select the text instead." }),
	},
	view: (h, { status }) =>
		h.div.attrs(sx(styles.row)).children(
			h.code.attrs(sx(styles.sha)).children(sha),
			Button(h, { emphasis: "ghost", size: "sm" }).on("click", Message.PressedCopy()).children("Copy commit"),
			h.span.attrs({ role: "status", ...sx(styles.status) }).children(status),
		),
}).pipe(Component.provide(browserClipboardLayer))

export const example = {
	title: "Copy from your own control",
	description: "CopyText writes to the clipboard and says whether it took, for a menu item or any button that isn't a CopyButton.",
	order: 1,
}
