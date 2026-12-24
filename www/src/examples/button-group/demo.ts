import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { SplitButton } from "../../../../src/ButtonGroup.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	root: { display: "grid", justifyItems: "center", gap: space.lg },
	row: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: space.lg },
	status: { margin: 0, color: color.muted, fontSize: font.sm },
})

const Message = UiSchema.TaggedEnum({ Published: {}, PickedPublish: { value: Schema.String } })

const said: Readonly<Record<string, string>> = { schedule: "Scheduled for Monday at 9:00.", draft: "Saved as a draft.", team: "Published to your team." }

export const PublishPost = Html.component({
	name: "PublishPost",
	model: Schema.Struct({ status: Schema.String }),
	message: Message,
}).make({
	init: () => ({ status: "Not published yet." }),
	update: {
		Published: ($) => $.evolve({ status: "Published to everyone." }),
		PickedPublish: ($, { value }) => $.evolve({ status: said[value] ?? "" }),
	},
	view: (h, { status }) =>
		h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.row)).children(
				(["primary", "neutral"] as const).map((tone) =>
					h.div.key(tone).children(SplitButton(h, {
						key: tone,
						label: "Publish",
						tone,
						onPress: Message.Published(),
						menuLabel: "More ways to publish",
						entries: [
							{ _tag: "Item", value: "team", label: "Publish to your team" },
							{ _tag: "Item", value: "schedule", label: "Schedule for Monday" },
							{ _tag: "Separator" },
							{ _tag: "Item", value: "draft", label: "Save as draft" },
						],
						onSelect: (value) => Message.PickedPublish({ value }),
					}))),
			),
			h.p.attrs({ role: "status", ...sx(styles.status) }).children(status),
		),
})

export const example = { title: "Split button", description: "The main action, and its alternatives in the menu beside it." }
