import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { AccessRequest } from "../../../../src/AccessRequest.ts"
import { Button } from "../../../../src/Button.ts"
import { sx } from "../../../../src/Sx.ts"
import { space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	frame: { display: "flex", flexDirection: "column", alignItems: "center", gap: space.lg, inlineSize: "100%", paddingBlock: space.xl },
})

const roles = [
	{ value: "view", label: "Can view" },
	{ value: "comment", label: "Can comment" },
	{ value: "edit", label: "Can edit" },
]

const Message = UiSchema.TaggedEnum({
	Asked: { role: Schema.String },
	Sent: { role: Schema.String },
	Declined: {},
})

// stands in for the server: the request takes a moment to land
const Send = Command.make("Example.SendAccessRequest", { args: { role: Schema.String } }, ({ role }) =>
	Effect.sleep("600 millis").pipe(Effect.as(Message.Sent({ role }))))

export const LockedPage = Html.component({
	name: "LockedPage",
	model: Schema.Struct({ status: Schema.Literals(["none", "asked", "declined"]), asked: Schema.String, pending: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ status: "none" as const, asked: "", pending: false }),
	update: {
		Asked: ($, { role }) => $.evolve({ pending: true }).run(Send.make({ role })),
		Sent: ($, { role }) => $.evolve({ pending: false, status: "asked", asked: role }),
		Declined: ($) => $.evolve({ status: "declined" }),
	},
	view: (h, { status, asked, pending }) =>
		h.div.attrs(sx(styles.frame)).children(
			AccessRequest(h, {
				props: { roles, defaultRole: "edit", status, asked, pending },
				onEmit: { RequestedAccess: ({ role }) => Message.Asked({ role }) },
			}),
			status === "asked" && Button(h, { size: "sm", emphasis: "ghost" }).on("click", Message.Declined()).children("Decline it, as the owner would"),
		),
})

export const example = { title: "A page you can't open" }
