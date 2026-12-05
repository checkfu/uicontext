import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { NotificationMatrix, type NotifyChannel, type NotifyGroup, NotifyValue } from "../../../../src/NotificationMatrix.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	wrap: { display: "grid", gap: space.md, inlineSize: "min(100%, 44rem)" },
	said: { margin: 0, minBlockSize: "1.5em", fontSize: font.xs, color: color.muted },
})

export const channels: ReadonlyArray<NotifyChannel> = [
	{ id: "inbox", name: "Inbox" },
	{ id: "email", name: "Email", cadences: ["Right away", "Hourly digest", "Daily digest"] },
	{ id: "push", name: "Mobile", cadences: ["Right away", "Only when away"] },
	{ id: "chat", name: "Chat", unavailable: "Connect a chat app in Integrations" },
]

export const groups: ReadonlyArray<NotifyGroup> = [
	{
		name: "Issues",
		events: [
			{ id: "assigned", label: "Assigned to me" },
			{ id: "mentioned", label: "Mentioned", hint: "In a comment or a description" },
			{ id: "status", label: "Status changes", hint: "On issues I created or follow" },
			{ id: "due", label: "Due soon", hint: "A day before the due date" },
		],
	},
	{
		name: "Projects",
		events: [
			{ id: "update", label: "Project updates" },
			{ id: "milestone", label: "Milestone reached" },
		],
	},
	{
		name: "Account",
		events: [
			{ id: "sign-in", label: "New sign-in", locked: { email: "Security mail always sends" } },
			{ id: "billing", label: "Billing and invoices", locked: { email: "Invoices go to every admin" } },
		],
	},
]

const Message = UiSchema.TaggedEnum({ Saved: { value: NotifyValue, cadence: Schema.Record(Schema.String, Schema.String) } })

export const Notifications = Html.component({
	name: "Notifications",
	model: Schema.Struct({ said: Schema.String }),
	message: Message,
}).make({
	init: () => ({ said: "" }),
	update: {
		Saved: ($, { value, cadence }) => {
			const email = Object.values(value).filter((c) => c.includes("email")).length
			return $.evolve({ said: `Saved: ${email} kinds of email, sent ${(cadence.email ?? "Right away").toLowerCase()}.` })
		},
	},
	view: (h, model) =>
		h.div.attrs(sx(styles.wrap)).children(
			NotificationMatrix(h, {
				key: "notifications",
				props: {
					label: "Notifications",
					channels,
					groups,
					value: { assigned: ["inbox", "email", "push"], mentioned: ["inbox", "email", "push"], status: ["inbox"], due: ["inbox", "push"], update: ["inbox", "email"], milestone: ["inbox"] },
					cadence: { email: "Right away" },
				},
				onEmit: { RequestedChange: ({ value, cadence }) => Message.Saved({ value, cadence }) },
			}),
			h.p.attrs({ "aria-live": "polite", ...sx(styles.said) }).children(model.said),
		),
})

export const example = { title: "Notifications", description: "Tick where each event goes, or a whole channel from its header. Arrows move between the boxes; Space ticks. Security mail is locked on; Chat isn't set up." }
