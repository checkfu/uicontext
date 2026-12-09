import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { AiInput } from "../../domain/AiInput.ts"
import { Thumb } from "../../domain/Thumb.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { IssueRefused, IssuesTag } from "./domain/Issue.ts"
import { Proposal, PROPOSAL_TITLE_MAX } from "./domain/Proposals.ts"
import { Issues } from "./services/Issues.ts"
import { Proposals } from "./services/Proposals.ts"

// Create with AI, in the New issue form on the browser and the phone: the person writes or pastes what
// they have and attaches pictures, PDFs or a voice note; the AI proposes issues; each can be retitled
// or left out, and Create files the ones kept into the team's triage with the files they came from.
// The hosts draw it: ./components/CreateWithAi.ts and ./native/CreateWithAi.ts.

/** Asks the AI for proposals. */
export class Propose extends Command.Service<Propose>()("issue-tracker/Propose", {
	args: { text: Schema.String, inputs: Schema.Array(AiInput), team: Schema.String },
	success: Schema.Array(Proposal),
	error: IssueRefused,
}) {
	static readonly layer = this.toLayer(Proposals.useSync((proposals) => (ask) => proposals.propose(ask)))
}

const Filed = Schema.Struct({ id: Schema.String, key: Schema.NullOr(Schema.String), reason: Schema.NullOr(Schema.String) })

/** The person's thumb on a proposal; null takes it back. */
export class RateProposal extends Command.Service<RateProposal>()("issue-tracker/RateProposal", {
	args: { proposal: Schema.String, rating: Schema.NullOr(Thumb) },
	error: IssueRefused,
}) {
	static readonly layer = this.toLayer(Proposals.useSync((proposals) => ({ proposal, rating }) => proposals.rate(proposal, rating)))
}

/** Files the kept proposals into the team's triage, one by one, as the person's own issues. */
export class FileProposals extends Command.Service<FileProposals>()("issue-tracker/FileProposals", {
	args: {
		team: Schema.String,
		items: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, description: Schema.String, estimate: Schema.NullOr(Schema.String), files: Schema.Array(AiInput) })),
	},
	success: Schema.Array(Filed),
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ team, items }) =>
		Effect.forEach(items, (item) =>
			issues.create({
				title: item.title,
				values: { team, status: "triage", source: "Created with AI", estimate: item.estimate },
				description: item.description,
				files: item.files.map(({ id, name, type, size, uri, seconds }) => ({ id, name, type, size, uri, ...(seconds === undefined ? {} : { seconds }) })),
			}).pipe(Effect.match({
				onSuccess: (issue) => ({ id: item.id, key: issue.id, reason: null }),
				onFailure: (e) => ({ id: item.id, key: null, reason: e.reason }),
			})))))
}

export const CreateWithAiMessage = UiSchema.TaggedEnum({
	EditedText: { text: Schema.String },
	Attached: { inputs: Schema.Array(AiInput) },
	Detached: { id: Schema.String },
	PressedPropose: {},
	Proposed: { proposals: Schema.Array(Proposal) },
	Refused: { reason: Schema.String },
	EditedTitle: { id: Schema.String, title: Schema.String },
	Ticked: { id: Schema.String, on: Schema.Boolean },
	/** a proposal's points, null for none */
	PickedEstimate: { id: Schema.String, estimate: Schema.NullOr(Schema.String) },
	/** a thumb on a proposal; null takes it back */
	Rated: { id: Schema.String, rating: Schema.NullOr(Thumb) },
	/** the thumb didn't save: it goes back */
	RefusedRate: { id: Schema.String, rating: Schema.NullOr(Thumb), reason: Schema.String },
	PressedCreate: {},
	Filed: { results: Schema.Array(Filed) },
	/** a filed issue's link: the form steps aside for it */
	PressedFiled: { key: Schema.String },
})
export type CreateWithAiMessage = typeof CreateWithAiMessage.Type

export const CreateWithAiEvents = UiSchema.TaggedEnum({
	/** these were filed into triage, by key */
	Created: { keys: Schema.Array(Schema.String) },
	/** a filed issue was opened */
	Opened: { key: Schema.String },
})

const CreateWithAiDefinition = Component.define({
	name: "TrackerCreateWithAi",
	props: Schema.Struct({ team: Schema.String }),
	model: Schema.Struct({
		text: Schema.String,
		inputs: Schema.Array(AiInput),
		busy: Schema.Literals(["idle", "proposing", "creating"]),
		proposals: Schema.Array(Proposal),
		/** proposals left out */
		left: Schema.Array(Schema.String),
		/** a proposal's title as the person changed it */
		titles: Schema.Record(Schema.String, Schema.String),
		/** a proposal's points as the person changed them */
		estimates: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
		/** the person's thumbs, by proposal */
		ratings: Schema.Record(Schema.String, Thumb),
		/** filed ones, proposal id to issue key */
		filed: Schema.Record(Schema.String, Schema.String),
		problem: Schema.NullOr(Schema.String),
	}),
	message: CreateWithAiMessage,
	events: CreateWithAiEvents,
	reads: { locale: localeSource, theme: themeSource },
})

/** A proposal's title as it'll be filed. */
export const titleOf = (model: { readonly titles: Readonly<Record<string, string>> }, proposal: Proposal) => model.titles[proposal.id] ?? proposal.title

/** A proposal's points as they'll be filed: the person's pick, else the AI's guess. */
export const estimateOf = (model: { readonly estimates: Readonly<Record<string, string | null>> }, proposal: Proposal) =>
	proposal.id in model.estimates ? (model.estimates[proposal.id] ?? null) : proposal.estimate

/** The proposals still to file, and the ones of those ticked. */
export const standing = (model: { readonly proposals: ReadonlyArray<Proposal>; readonly left: ReadonlyArray<string>; readonly filed: Readonly<Record<string, string>> }) => {
	const open = model.proposals.filter((p) => model.filed[p.id] === undefined)
	return { open, chosen: open.filter((p) => !model.left.includes(p.id)) }
}

export const CreateWithAiLogic = CreateWithAiDefinition.logic({
	init: () => ({ text: "", inputs: [], busy: "idle", proposals: [], left: [], titles: {}, estimates: {}, ratings: {}, filed: {}, problem: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "EditedText": return $.evolve({ text: message.text })
			case "Attached": return $.evolve({ inputs: (held) => [...held, ...message.inputs] })
			case "Detached": return $.evolve({ inputs: (held) => held.filter((i) => i.id !== message.id) })
			case "PressedPropose": {
				if ($.model.busy !== "idle") return $.model
				if ($.model.text.trim() === "" && $.model.inputs.length === 0) return $.evolve({ problem: "Write something or attach a file for the AI to read." })
				return $.evolve({ busy: "proposing", problem: null }).run(Propose.make({ text: $.model.text, inputs: [...$.model.inputs], team: $.props.team }).pipe(Command.match({
					onSuccess: (proposals) => CreateWithAiMessage.Proposed({ proposals }),
					onFailure: ({ reason }) => CreateWithAiMessage.Refused({ reason }),
				})))
			}
			// a new run replaces what's still unfiled; what was filed stays listed
			case "Proposed": return $.evolve({ busy: "idle", proposals: [...$.model.proposals.filter((p) => $.model.filed[p.id] !== undefined), ...message.proposals], left: [], titles: {}, estimates: {} })
			case "Refused": return $.evolve({ busy: "idle", problem: message.reason })
			case "EditedTitle": return $.evolve({ titles: (all) => ({ ...all, [message.id]: message.title.slice(0, PROPOSAL_TITLE_MAX) }) })
			case "Ticked": return $.evolve({ left: (all) => (message.on ? all.filter((id) => id !== message.id) : [...all.filter((id) => id !== message.id), message.id]) })
			case "PickedEstimate": return $.evolve({ estimates: (all) => ({ ...all, [message.id]: message.estimate }) })
			case "Rated": {
				const was = $.model.ratings[message.id] ?? null
				const set = (rating: Thumb | null) => (all: Readonly<Record<string, Thumb>>) => {
					const rest = Object.fromEntries(Object.entries(all).filter(([id]) => id !== message.id))
					return rating === null ? rest : { ...rest, [message.id]: rating }
				}
				// the thumb shows at once; a refusal puts the old one back
				return $.evolve({ ratings: set(message.rating) }).run(RateProposal.make({ proposal: message.id, rating: message.rating }).pipe(Command.match({
					onSuccess: () => Component.noop,
					onFailure: ({ reason }) => CreateWithAiMessage.RefusedRate({ id: message.id, rating: was, reason }),
				})))
			}
			case "RefusedRate": {
				const rest = Object.fromEntries(Object.entries($.model.ratings).filter(([id]) => id !== message.id))
				return $.evolve({ problem: message.reason, ratings: message.rating === null ? rest : { ...rest, [message.id]: message.rating } })
			}
			case "PressedCreate": {
				const { chosen } = standing($.model)
				if ($.model.busy !== "idle" || chosen.length === 0) return $.model
				const blank = chosen.find((p) => titleOf($.model, p).trim() === "")
				if (blank !== undefined) return $.evolve({ problem: "Give each issue a title, or leave it out." })
				return $.evolve({ busy: "creating", problem: null }).run(FileProposals.make({
					team: $.props.team,
					items: chosen.map((p) => ({ id: p.id, title: titleOf($.model, p).trim(), description: p.description, estimate: estimateOf($.model, p), files: $.model.inputs.filter((i) => p.inputs.includes(i.id)) })),
				}).pipe(Command.map((results) => CreateWithAiMessage.Filed({ results }))))
			}
			case "Filed": {
				const done = message.results.flatMap((r) => (r.key === null ? [] : [[r.id, r.key] as const]))
				const failed = message.results.find((r) => r.key === null)
				const next = $.evolve({ busy: "idle", filed: (all) => ({ ...all, ...Object.fromEntries(done) }), problem: failed?.reason ?? null })
				return done.length === 0 ? next : next.emit(CreateWithAiEvents.Created({ keys: done.map(([, key]) => key) }))
			}
			case "PressedFiled": return $.emit(CreateWithAiEvents.Opened({ key: message.key }))
		}
	},
})
