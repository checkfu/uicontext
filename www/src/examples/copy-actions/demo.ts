import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { CopyActions } from "../../../../src/CopyActions.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space, weight } from "../../../../src/tokens.stylex.ts"

// a support ticket's header: its title, then the link, number and customer's email to copy

const styles = stylex.create({
	header: { display: "grid", gap: space.xs, inlineSize: "min(100%, 34rem)" },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.sm },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold },
	meta: { margin: 0, color: color.muted, fontSize: font.sm },
})

const ticket = { id: "T-4821", title: "Refund stuck in pending for three days", url: "https://help.lumen.example/tickets/T-4821", email: "mara.okafor@fernhill.example" }

const Message = UiSchema.TaggedEnum({ Copied: { value: Schema.String }, CopyFailed: {} })

export const TicketHeader = Html.component({
	name: "TicketHeader",
	model: Schema.Struct({ last: Schema.NullOr(Schema.String), failed: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ last: null, failed: false }),
	update: { Copied: ($, { value }) => $.evolve({ last: value, failed: false }), CopyFailed: ($) => $.evolve({ failed: true }) },
	view: (h, model) =>
		h.header.attrs(sx(styles.header)).children(
			h.div.attrs(sx(styles.row)).children(
				h.h3.attrs(sx(styles.title)).children(ticket.title),
				CopyActions(h, {
					props: {
						label: "Copy",
						items: [
							{ id: "link", label: "Copy link", value: ticket.url, icon: "link", keys: { key: ",", mod: true, shift: true } },
							{ id: "number", label: "Copy ticket number", value: ticket.id, icon: "tag", keys: { key: ".", mod: true } },
							{ id: "email", label: "Copy customer email", value: ticket.email, icon: "mail" },
						],
					},
					onEmit: { Copied: ({ value }) => Message.Copied({ value }), CopyFailed: () => Message.CopyFailed() },
				}),
			),
			h.p.attrs(sx(styles.meta)).children(model.failed ? "Couldn’t reach the clipboard; select the text instead." : model.last === null ? `${ticket.id} · ${ticket.email}` : `On the clipboard: ${model.last}`),
		),
})

export const example = { title: "Ticket header", description: "Link, number and email, each a button; ⌘⇧, and ⌘. copy the first two from anywhere on the page." }
