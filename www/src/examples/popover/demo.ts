import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { buttonStyle } from "../../../../src/Button.ts"
import { CopyButton } from "../../../../src/CopyButton.ts"
import { Popover, PopoverTrigger } from "../../../../src/Popover.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, family } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	content: { display: "grid", gap: space.sm, padding: space.md, inlineSize: 300, maxInlineSize: "100%", boxSizing: "border-box" },
	title: { margin: 0, fontSize: font.base, fontWeight: 600 },
	text: { margin: 0, fontSize: font.sm, color: color.muted },
	row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md },
	link: { minInlineSize: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: family.mono, fontSize: font.xs },
})

const Message = UiSchema.TaggedEnum({ ToggledShare: { open: Schema.Boolean } })

export const SharePopover = Html.component({
	name: "SharePopover",
	model: Schema.Struct({ open: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ open: false }),
	update: { ToggledShare: ($, { open }) => $.evolve({ open }) },
	view: (h, { open }) =>
		h.div.children(
			PopoverTrigger(h, { target: "share-report", style: buttonStyle() }).children("Share…"),
			Popover(h, {
				id: "share-report",
				open,
				label: "Share this report",
				onOpenChange: (open) => Message.ToggledShare({ open }),
				children: [
					h.div.attrs(sx(styles.content)).children(
						h.p.attrs(sx(styles.title)).children("Share this report"),
						h.p.attrs(sx(styles.text)).children("Anyone in the workspace with the link can view it."),
						h.div.attrs(sx(styles.row)).children(
							h.span.attrs(sx(styles.link)).children("northpeak.app/r/weekly-ops"),
							CopyButton(h, { props: { value: "https://northpeak.app/r/weekly-ops", label: "Copy link", accessibleName: "Copy the report link" } }),
						),
					),
				],
			}),
		),
})

export const example = { title: "Share a link", uses: "copy-button" }
