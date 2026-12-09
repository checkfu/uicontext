import { Command, Component, UiSchema } from "effect/ui"
import { Effect, Schema } from "effect"
import { AiInput } from "../../domain/AiInput.ts"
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

/** Files the kept proposals into the team's triage, one by one, as the person's own issues. */
export class FileProposals extends Command.Service<FileProposals>()("issue-tracker/FileProposals", {
	args: {
		team: Schema.String,
		items: Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, description: Schema.String, files: Schema.Array(AiInput) })),
	},
	success: Schema.Array(Filed),
	invalidates: () => [IssuesTag],
}) {
	static readonly layer = this.toLayer(Issues.useSync((issues) => ({ team, items }) =>
		Effect.forEach(items, (item) =>
			issues.create({
				title: item.title,
				values: { team, status: "triage", source: "Created with AI" },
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

/** The proposals still to file, and the ones of those ticked. */
export const standing = (model: { readonly proposals: ReadonlyArray<Proposal>; readonly left: ReadonlyArray<string>; readonly filed: Readonly<Record<string, string>> }) => {
	const open = model.proposals.filter((p) => model.filed[p.id] === undefined)
	return { open, chosen: open.filter((p) => !model.left.includes(p.id)) }
}

export const CreateWithAiLogic = CreateWithAiDefinition.logic({
	init: () => ({ text: "", inputs: [], busy: "idle", proposals: [], left: [], titles: {}, filed: {}, problem: null }),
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
			case "Proposed": return $.evolve({ busy: "idle", proposals: [...$.model.proposals.filter((p) => $.model.filed[p.id] !== undefined), ...message.proposals], left: [], titles: {} })
			case "Refused": return $.evolve({ busy: "idle", problem: message.reason })
			case "EditedTitle": return $.evolve({ titles: (all) => ({ ...all, [message.id]: message.title.slice(0, PROPOSAL_TITLE_MAX) }) })
			case "Ticked": return $.evolve({ left: (all) => (message.on ? all.filter((id) => id !== message.id) : [...all.filter((id) => id !== message.id), message.id]) })
			case "PressedCreate": {
				const { chosen } = standing($.model)
				if ($.model.busy !== "idle" || chosen.length === 0) return $.model
				const blank = chosen.find((p) => titleOf($.model, p).trim() === "")
				if (blank !== undefined) return $.evolve({ problem: "Give each issue a title, or leave it out." })
				return $.evolve({ busy: "creating", problem: null }).run(FileProposals.make({
					team: $.props.team,
					items: chosen.map((p) => ({ id: p.id, title: titleOf($.model, p).trim(), description: p.description, files: $.model.inputs.filter((i) => p.inputs.includes(i.id)) })),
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
