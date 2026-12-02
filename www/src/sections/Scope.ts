import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ScopeSetting, ScopeTree } from "../../../src/kit/Scope.ts"
import { sx } from "../../../src/Sx.ts"
import { color, radius, space } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"

// Settings that inherit: a channel's settings under its team and organization, with the tree of
// scopes beside them. One setting is inherited, one is set here, and one is enforced from the top.

const Message = UiSchema.TaggedEnum({
	SetParticipation: { value: Schema.NullOr(Schema.String) },
	SetModel: { value: Schema.NullOr(Schema.String) },
})

const styles = stylex.create({
	layout: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(150px, 220px) minmax(0, 560px)", "@container (max-width: 34rem)": "minmax(0, 1fr)" },
		gap: space.xl,
		alignItems: "start",
	},
	tree: {
		padding: space.md,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
	settings: {
		display: "flex",
		flexDirection: "column",
		gap: space.xl,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
	},
})

const org = { id: "org", label: "Organization", href: "#scope-org" }
const team = { id: "eng", label: "Engineering", href: "#scope-eng" }

export const ScopeSection = Html.component({
	name: "ScopeSection",
	model: Schema.Struct({ participation: Schema.NullOr(Schema.String), model: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ participation: null, model: "fast" }),
	update: {
		SetParticipation: ($, { value }) => $.evolve({ participation: value }),
		SetModel: ($, { value }) => $.evolve({ model: value }),
	},
	view: (h, model) => {
		const here = (value: string | null) =>
			value === null ? { id: "design", label: "#design" } : { id: "design", label: "#design", value }
		const overrides = (model.participation === null ? 0 : 1) + (model.model === null ? 0 : 1)
		return Section(h, {
			title: "Scope tree",
			children: [
				h.div.attrs(sx(styles.layout)).children(
					h.div.attrs(sx(styles.tree)).children(
						ScopeTree(h, {
							label: "Scopes",
							current: "design",
							nodes: [
								{
									id: "org",
									label: "Organization",
									href: "#scope-org",
									children: [
										{
											id: "eng",
											label: "Engineering",
											href: "#scope-eng",
											overrides: 2,
											children: [
												{ id: "design", label: "#design", href: "#scope-design", overrides },
												{ id: "incidents", label: "#incidents", href: "#scope-incidents", overrides: 3 },
											],
										},
										{ id: "sales", label: "Sales", href: "#scope-sales" },
									],
								},
							],
						}),
					),
					h.div.attrs(sx(styles.settings)).children(
						ScopeSetting(h, {
							key: "participation",
							props: {
								agentId: "gallery-scope-participation",
								label: "How it takes part",
								description: "Guests' messages are never picked up unless they mention it.",
								options: [
									{
										value: "mention",
										label: "Only when mentioned",
										description: "“@assistant can you summarize this?”",
									},
									{
										value: "auto",
										label: "Respond automatically",
										description: "Answers questions it can help with, in a thread.",
									},
									{ value: "awake", label: "Always awake", lockedReason: "Needs the Business plan" },
								],
								levels: [{ ...org, value: "mention" }, { ...team, value: "auto" }, here(model.participation)],
								can: ["edit"],
							},
							onEmit: {
								RequestedInherit: () => Message.SetParticipation({ value: null }),
								RequestedValue: ({ value }) => Message.SetParticipation({ value }),
							},
						}),
						ScopeSetting(h, {
							key: "model",
							props: {
								agentId: "gallery-scope-model",
								label: "Model",
								options: [
									{ value: "fast", label: "Fast" },
									{ value: "balanced", label: "Balanced" },
									{ value: "deep", label: "Most capable" },
								],
								levels: [{ ...org, value: "balanced" }, team, here(model.model)],
								control: "select",
								can: ["edit"],
							},
							onEmit: {
								RequestedInherit: () => Message.SetModel({ value: null }),
								RequestedValue: ({ value }) => Message.SetModel({ value }),
							},
						}),
						ScopeSetting(h, {
							key: "web",
							props: {
								agentId: "gallery-scope-web",
								label: "Web search",
								options: [
									{ value: "on", label: "On" },
									{ value: "off", label: "Off" },
								],
								levels: [
									{ ...org, value: "off", enforced: true },
									team,
									{ id: "design", label: "#design", value: "on" },
								],
								can: ["edit"],
							},
						}),
					),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
