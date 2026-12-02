import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { UsageLimit, UsageMeter } from "../../../src/kit/Usage.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"

// Usage against a limit: meters under, near, at and over the limit and with no limit; a limit an
// admin can change; and the same limit for someone who can only ask for more.

const Message = UiSchema.TaggedEnum({
	SetLimit: { limit: Schema.Number },
	ClearedLimit: {},
	Requested: {},
})

const styles = stylex.create({
	grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: space.xl },
})

export const UsageSection = Html.component({
	name: "UsageSection",
	model: Schema.Struct({ limit: Schema.NullOr(Schema.Number), requested: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ limit: 2000, requested: false }),
	update: {
		SetLimit: ($, { limit }) => $.evolve({ limit }),
		ClearedLimit: ($) => $.evolve({ limit: null }),
		Requested: ($) => $.evolve({ requested: true }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Usage meter and limit editor",
			children: [
				h.div.attrs(sx(styles.grid)).children(
					UsageMeter(h, {
						label: "Tasks",
						used: 640,
						limit: 2000,
						unit: "tasks",
						period: "this month",
						resets: "Resets Dec 1",
					}),
					UsageMeter(h, {
						label: "Credits",
						scope: "#design",
						used: 1700,
						limit: 2000,
						unit: "credits",
						held: 120,
						atLimit: "Agents in this channel pause until an admin raises the limit.",
					}),
					UsageMeter(h, {
						label: "Seats",
						used: 10,
						limit: 10,
						unit: "seats",
						atLimit: "New members join as guests until a seat frees up.",
					}),
					UsageMeter(h, {
						label: "Monthly spend",
						used: 540,
						limit: 500,
						unit: "USD",
						period: "this month",
						atLimit: "Running sessions finish. New ones wait until the 1st.",
					}),
					UsageMeter(h, { label: "Searches", used: 12840, limit: null, unit: "searches", period: "this month" }),
				),
				h.div.attrs(sx(styles.grid)).children(
					UsageLimit(h, {
						key: "admin",
						props: {
							agentId: "gallery-usage-admin",
							label: "Workspace spend",
							used: 1640,
							limit: model.limit,
							unit: "USD",
							period: "this month",
							atLimit: "New sessions wait until the 1st. Work already running finishes.",
							can: ["edit", "clear"],
							min: 100,
							max: 50000,
							step: 50,
						},
						onEmit: {
							RequestedLimit: ({ limit }) => Message.SetLimit({ limit }),
							RequestedClearLimit: () => Message.ClearedLimit(),
							RequestedMore: () => undefined,
						},
					}),
					UsageLimit(h, {
						key: "member",
						props: {
							agentId: "gallery-usage-member",
							label: "Your credits",
							used: 480,
							limit: 500,
							unit: "credits",
							period: "this week",
							resets: "Resets Monday",
							can: [],
							request: { label: "Ask an admin for more", sent: model.requested },
						},
						onEmit: {
							RequestedLimit: () => undefined,
							RequestedClearLimit: () => undefined,
							RequestedMore: () => Message.Requested(),
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
