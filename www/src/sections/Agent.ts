import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { AgentRegistry } from "../../../src/agent/Agent.ts"
import { Button } from "../../../src/Button.ts"
import { AgentCard, AgentEditor } from "../../../src/AgentEditor.ts"
import { sx, liveRegion } from "../../../src/Sx.ts"
import { color, corner, font, space, family } from "../../../src/tokens.stylex.ts"
import { Section } from "../Section.ts"
import { formatCount } from "../../../src/domain/Format.ts"

// Agent Settings: agents as cards in a gallery, and one agent's settings. The section owns the values, as an
// app would: every change the editor asks for is applied here and comes back through props.

const Message = UiSchema.TaggedEnum({
	Starred: { id: Schema.String, on: Schema.Boolean },
	Asked: { id: Schema.String },
	Saved: {
		name: Schema.optional(Schema.String),
		description: Schema.optional(Schema.String),
		instructions: Schema.optional(Schema.String),
	},
	PickedModel: { model: Schema.String },
	ToggledTool: { tool: Schema.String, on: Schema.Boolean },
	Picked: { choice: Schema.String, value: Schema.String },
	AddedSource: {},
	RemovedSource: { source: Schema.String },
	Published: {},
	Deleted: {},
	ClickedReadAsAgent: {},
	CompletedReadAsAgent: { seen: Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String, actions: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.String })) })) },
	ClickedActAsAgent: {},
	CompletedActAsAgent: { outcome: Schema.String },
})

const Seen = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	actions: Schema.Array(Schema.Struct({ name: Schema.String, description: Schema.String })),
})

const CARDS = "gallery-agent-card-"

// What a browser agent reads from the page's tools: the cards' ids, labels and the actions open now
const ReadAsAgent = Command.make("AgentSection.ReadAsAgent", {}, () =>
	Effect.gen(function* () {
		const registry = yield* AgentRegistry
		const seen = registry
			.list()
			.filter((entry) => entry.id.startsWith(CARDS))
			.map((entry) => ({
				id: entry.id,
				label: entry.label(),
				actions: entry.actions().map((a) => ({ name: a.name, description: a.description })),
			}))
		return Message.CompletedReadAsAgent({ seen })
	}),
)

// One step an agent takes through the same contract: ask for access to Month-end close
const ActAsAgent = Command.make("AgentSection.ActAsAgent", {}, () =>
	Effect.gen(function* () {
		const registry = yield* AgentRegistry
		const entry = registry.get(`${CARDS}finance`)
		if (entry === undefined) return Message.CompletedActAsAgent({ outcome: "The card isn't on the page." })
		return yield* entry.act("ClickedRequestAccess", {}, undefined).pipe(
			Effect.match({
				onSuccess: () => Message.CompletedActAsAgent({ outcome: "The agent asked for access to Month-end close." }),
				onFailure: (error) => Message.CompletedActAsAgent({ outcome: error.message }),
			}),
		)
	}),
)

const styles = stylex.create({
	cards: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))", gap: space.md },
	agent: {
		display: "flex",
		flexDirection: "column",
		gap: space.md,
		padding: space.lg,
		borderRadius: corner.card,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
	},
	agentHead: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	agentTitle: { margin: 0, marginInlineEnd: "auto", fontSize: font.base, fontWeight: 600, color: color.fg },
	muted: { margin: 0, fontSize: font.sm, color: color.muted },
	seen: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	entry: { display: "flex", flexDirection: "column", gap: space.xxs, fontSize: font.sm, color: color.fg },
	id: { fontFamily: family.mono, fontSize: font.xs, color: color.muted },
	action: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "baseline", color: color.muted },
	code: { fontFamily: family.mono, fontSize: font.xs, color: color.fg },
})

const sources = [
	{ id: "playbook", label: "Sales playbook", detail: "Page · 12 subpages", href: "#playbook" },
	{ id: "accounts", label: "Accounts", detail: "Database" },
	{ id: "pricing", label: "Pricing FAQ", detail: "Page" },
]

export const AgentSection = Html.component({
	name: "AgentSection",
	props: Schema.Struct({ example: Schema.String }),
	model: Schema.Struct({
		primary: Schema.String,
		asked: Schema.Boolean,
		name: Schema.String,
		description: Schema.String,
		instructions: Schema.String,
		model: Schema.String,
		tools: Schema.Array(Schema.String),
		access: Schema.String,
		fallback: Schema.String,
		knowledge: Schema.Array(Schema.String),
		changed: Schema.Boolean,
		deleted: Schema.Boolean,
		seen: Schema.NullOr(Schema.Array(Seen)),
		agentNote: Schema.NullOr(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({
		primary: "research",
		asked: false,
		name: "Lead researcher",
		description: "Looks up each new lead and fills in the company",
		instructions:
			"When a lead arrives, find their company on the web and add its size, industry and website to {Company}.\nIf you can't find it, say so; don't guess.",
		model: "balanced",
		tools: ["web", "update"],
		access: "team",
		fallback: "say",
		knowledge: ["playbook", "accounts"],
		changed: true,
		deleted: false,
		seen: null,
		agentNote: null,
	}),
	update: {
		Starred: ($, { id, on }) => $.evolve({ primary: on ? id : "" }),
		Asked: ($) => $.evolve({ asked: true }),
		Saved: ($, s) =>
			$.evolve({
				name: s.name ?? $.model.name,
				description: s.description ?? $.model.description,
				instructions: s.instructions ?? $.model.instructions,
				changed: true,
			}),
		PickedModel: ($, { model }) => $.evolve({ model, changed: true }),
		ToggledTool: ($, { tool, on }) =>
			$.evolve({ tools: (t) => (on ? [...t, tool] : t.filter((x) => x !== tool)), changed: true }),
		Picked: ($, { choice, value }) =>
			$.evolve(choice === "access" ? { access: value, changed: true } : { fallback: value, changed: true }),
		AddedSource: ($) =>
			$.evolve({
				knowledge: (k) => [...k, ...sources.flatMap((s) => (k.includes(s.id) ? [] : [s.id])).slice(0, 1)],
				changed: true,
			}),
		RemovedSource: ($, { source }) => $.evolve({ knowledge: (k) => k.filter((x) => x !== source), changed: true }),
		Published: ($) => $.evolve({ changed: false }),
		Deleted: ($) => $.evolve({ deleted: true }),
		ClickedReadAsAgent: ($) => $.run(ReadAsAgent.make()),
		CompletedReadAsAgent: ($, { seen }) => $.evolve({ seen }),
		ClickedActAsAgent: ($) => $.run(ActAsAgent.make()),
		CompletedActAsAgent: ($, { outcome }) => $.evolve({ agentNote: outcome }).run(ReadAsAgent.make()),
	},
	view: (h, model) =>
		Section(h, {
			title: h.props.example === "agent-settings" ? "Edit an agent" : "Agent tools",
			children: [
				h.props.example !== "agent-settings" &&
					h.div.attrs(sx(styles.cards)).children(
						AgentCard(h, {
							key: "research",
							props: {
								id: "research",
								name: model.name,
								description: model.description,
								status: { tone: "success", label: "Active" },
								owner: "Ada Lovelace",
								facts: [formatCount(model.tools.length, "tool"), "Last run 2 hr ago"],
								href: "#agent-research",
								primary: { on: model.primary === "research" },
								agentId: "gallery-agent-card-research",
							},
							onEmit: {
								RequestedPrimary: ({ id, on }) => Message.Starred({ id, on }),
								RequestedAccess: ({ id }) => Message.Asked({ id }),
							},
						}),
						AgentCard(h, {
							key: "triage",
							props: {
								id: "triage",
								name: "Support triage",
								description: "Sorts new tickets by urgency and routes them to the right team",
								picture: { emoji: "🛟" },
								status: { tone: "warning", label: "Needs you" },
								owner: "Shared with Support",
								facts: ["Last run 5 min ago"],
								href: "#agent-triage",
								primary: { on: false, disabled: "A team agent can't be your primary agent." },
								agentId: "gallery-agent-card-triage",
							},
							onEmit: {
								RequestedPrimary: ({ id, on }) => Message.Starred({ id, on }),
								RequestedAccess: ({ id }) => Message.Asked({ id }),
							},
						}),
						AgentCard(h, {
							key: "finance",
							props: {
								id: "finance",
								name: "Month-end close",
								description: "Reconciles invoices against the ledger",
								status: { tone: "neutral", label: "Draft" },
								owner: "Grace Hopper",
								access: model.asked ? "requested" : "request",
								agentId: "gallery-agent-card-finance",
							},
							onEmit: {
								RequestedPrimary: ({ id, on }) => Message.Starred({ id, on }),
								RequestedAccess: ({ id }) => Message.Asked({ id }),
							},
						}),
					),
				h.props.example !== "agent-settings" &&
					h.section.attrs({ "aria-label": "What an agent sees", ...sx(styles.agent) }).children(
						h.div.attrs(sx(styles.agentHead)).children(
							h.h3.attrs(sx(styles.agentTitle)).children("What an agent sees"),
							Button(h, { size: "sm" }).on("click", Message.ClickedReadAsAgent()).children("Read the page"),
							Button(h, { size: "sm" })
								.disabled(model.asked)
								.on("click", Message.ClickedActAsAgent())
								.children("Ask for access as an agent"),
						),
						model.seen === null
							? h.p.attrs(sx(styles.muted)).children(
								"Each card publishes its state and the actions open right now. Read the page to see them as a browser agent does.",
							)
							: h.ul.attrs(sx(styles.seen)).children(
								model.seen.map((entry) =>
									h.li.key(entry.id).attrs(sx(styles.entry)).children(
										h.span.children(h.strong.children(entry.label), " ", h.span.attrs(sx(styles.id)).children(entry.id)),
										entry.actions.length === 0
											? h.span.attrs(sx(styles.action)).children("Nothing to do here right now")
											: entry.actions.map((a) =>
												h.span.key(a.name).attrs(sx(styles.action)).children(h.code.attrs(sx(styles.code)).children(a.name), a.description),
											),
									),
								),
							),
						h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.muted) }).children(model.agentNote !== null ? model.agentNote : null),
					),
				h.props.example === "agent-settings" &&
					!model.deleted &&
					AgentEditor(h, {
						props: {
							id: "research",
							agentId: "gallery-agent-editor",
							name: model.name,
							description: model.description,
							instructions: {
								value: model.instructions,
								hint: "Type what it should do in plain words. Insert a field to use the lead's data.",
								maxLength: 4000,
								tokens: [
									{ insert: "{Company}", label: "Company" },
									{ insert: "{Email}", label: "Email" },
									{ insert: "{Lead source}", label: "Lead source" },
								],
							},
							model: {
								value: model.model,
								hint: "Smarter models cost more tasks per run.",
								options: [
									{ value: "fast", label: "Fast", note: "1x tasks", description: "Quick answers for simple lookups." },
									{
										value: "balanced",
										label: "Balanced",
										description: "Good at research across several pages.",
									},
									{ value: "deep", label: "Deep reasoning", note: "5x tasks", disabled: "Restricted by your admin" },
								],
							},
							choices: [
								{
									id: "access",
									label: "Who can use it",
									value: model.access,
									options: [
										{ value: "me", label: "Only me" },
										{
											value: "team",
											label: "Sales team",
											description: "Members of Sales can run it and see its runs.",
										},
										{
											value: "workspace",
											label: "Everyone in the workspace",
											disabled: "Workspace-wide agents are turned off by an owner.",
										},
									],
								},
								{
									id: "fallback",
									label: "When it can't find an answer",
									value: model.fallback,
									options: [
										{
											value: "say",
											label: "Say it couldn't find it",
											description: "The run ends and the lead is left as it was.",
										},
										{
											value: "ask",
											label: "Ask the lead's owner",
											description: "It sends the owner a question and waits.",
										},
									],
								},
							],
							tools: {
								hint: "What it may do while it runs.",
								items: [
									{
										id: "web",
										label: "Search the web",
										description: "Read public pages.",
										on: model.tools.includes("web"),
									},
									{
										id: "update",
										label: "Update records",
										description: "Change fields on the lead it was given.",
										on: model.tools.includes("update"),
									},
									{
										id: "email",
										label: "Send email",
										on: model.tools.includes("email"),
										disabled: "Your admin turned email off for agents.",
									},
								],
							},
							knowledge: {
								hint: "Pages and databases it reads before it answers.",
								items: sources.filter((s) => model.knowledge.includes(s.id)),
								addLabel: model.knowledge.length < sources.length ? "Add page" : undefined,
							},
							version: model.changed
								? { state: "changed", label: "v3", note: "Running work keeps the version it started with." }
								: { state: "published", label: "v4", note: "Running work keeps the version it started with." },
							can: ["edit", "publish", "delete"],
							deletion: {
								consequences: "Its runs, routines and memory are deleted with it. This can't be undone.",
								confirmName: true,
								label: "Delete agent",
							},
						},
						onEmit: {
							RequestedSave: (s) => Message.Saved(s),
							RequestedModel: ({ model }) => Message.PickedModel({ model }),
							RequestedTool: ({ tool, on }) => Message.ToggledTool({ tool, on }),
							RequestedChoice: ({ choice, value }) => Message.Picked({ choice, value }),
							RequestedAddKnowledge: () => Message.AddedSource(),
							RequestedRemoveKnowledge: ({ source }) => Message.RemovedSource({ source }),
							RequestedPublish: () => Message.Published(),
							RequestedEdit: () => Message.Published(),
							RequestedDelete: () => Message.Deleted(),
						},
					}),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
