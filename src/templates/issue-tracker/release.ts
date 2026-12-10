import { Command, Component, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { ReleaseChange } from "../../domain/Release.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { ListIssues } from "./queries/ListIssues.ts"
import { ReloadIssues } from "./queries/ReloadIssues.ts"
import { ListReleases } from "./queries/Releases.ts"
import { IssueTrackerRoute } from "./routes.ts"
import { ChangeRelease } from "./writes.ts"

// The release pages, for the browser and the phone: the list with its New release form, and one
// release, whose stage, days, issues and notes change by the kit's rules (src/domain/Release.ts). A
// refusal shows as a sentence. The hosts draw them: ./pages/releases and ./native/screens/Releases.ts.

const change = (ask: ReleaseChange, done: "notes" | "attach" | "other") => ChangeRelease.make({ change: ask }).pipe(Command.match({
	onSuccess: () => ReleaseMessage.Done({ what: done }),
	onFailure: ({ reason }) => ReleaseMessage.Refused({ reason }),
}))

// ---- one release ---------------------------------------------------------------------------------

export const ReleaseMessage = UiSchema.TaggedEnum({
	PickedStage: { stage: Schema.String },
	PickedDay: { field: Schema.Literals(["start", "target"]), value: Schema.NullOr(Schema.String) },
	EditedNotes: { text: Schema.String },
	PressedSaveNotes: {},
	PressedPublish: { published: Schema.Boolean },
	EditedAttach: { text: Schema.String },
	PressedAttach: {},
	PressedDetach: { issue: Schema.String },
	/** a phone's row; the browser's are links */
	PressedOpenIssue: { issue: Schema.String },
	Done: { what: Schema.Literals(["notes", "attach", "other"]) },
	Refused: { reason: Schema.String },
	PressedRetry: {},
})

const ReleaseDefinition = Component.define({
	name: "TrackerRelease",
	props: Schema.Struct({
		id: Schema.String,
		now: Schema.String,
		/** the phone's heading, as native/LargeTitle.ts's PageProp; the browser leaves it out */
		page: Schema.optional(Schema.Struct({ title: Schema.String, scroll: Schema.String, ground: Schema.optional(Schema.Literal("grouped")), past: Schema.optional(Schema.Number) })),
	}),
	model: Schema.Struct({
		problem: Schema.NullOr(Schema.String),
		/** the notes being written; null shows what's saved */
		notes: Schema.NullOr(Schema.String),
		/** the issue key typed to add */
		attach: Schema.String,
	}),
	message: ReleaseMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: {
		releases: { query: ListReleases, args: () => ({}) },
		issues: { query: ListIssues, args: () => ({}) },
	},
})

export const ReleaseLogic = ReleaseDefinition.logic({
	init: () => ({ problem: null, notes: null, attach: "" }),
	update: ($, message) => {
		const release = $.props.id
		const current = AsyncResult.getOrElse($.queries.releases, () => undefined)?.releases.find((r) => r.id === release)
		switch (message._tag) {
			case "PickedStage": return $.evolve({ problem: null }).run(change({ _tag: "Move", release, stage: message.stage }, "other"))
			case "PickedDay": {
				if (current === undefined) return $.model
				const value = message.value ?? ""
				const [startDate, targetDate] = message.field === "start" ? [value, current.targetDate] : [current.startDate, value]
				return $.evolve({ problem: null }).run(change({ _tag: "Schedule", release, startDate, targetDate }, "other"))
			}
			case "EditedNotes": return $.evolve({ notes: message.text })
			case "PressedSaveNotes": return $.model.notes === null ? $.model : $.evolve({ problem: null }).run(change({ _tag: "SaveNotes", release, body: $.model.notes }, "notes"))
			// what's being written is what gets published
			case "PressedPublish": return $.evolve({ problem: null }).run(change({ _tag: "PublishNotes", release, published: message.published, body: message.published ? $.model.notes : null }, "notes"))
			case "EditedAttach": return $.evolve({ attach: message.text })
			case "PressedAttach": return $.model.attach.trim() === "" ? $.model : $.evolve({ problem: null }).run(change({ _tag: "Attach", release, issue: $.model.attach }, "attach"))
			case "PressedDetach": return $.evolve({ problem: null }).run(change({ _tag: "Detach", release, issue: message.issue }, "other"))
			case "PressedOpenIssue": return $.run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id: message.issue } })).pipe(Command.asNoop))
			case "Done": return message.what === "notes" ? $.evolve({ notes: null }) : message.what === "attach" ? $.evolve({ attach: "" }) : $.model
			case "Refused": return $.evolve({ problem: message.reason })
			case "PressedRetry": return $.run(ReloadIssues.make())
		}
	},
})

// ---- the list, with New release ------------------------------------------------------------------

export const ReleasesMessage = UiSchema.TaggedEnum({
	PressedNew: { open: Schema.Boolean },
	EditedName: { text: Schema.String },
	EditedVersion: { text: Schema.String },
	PickedPipeline: { pipeline: Schema.String },
	PickedDay: { field: Schema.Literals(["start", "target"]), value: Schema.NullOr(Schema.String) },
	PressedCreate: {},
	Created: { id: Schema.String },
	Refused: { reason: Schema.String },
	PressedRetry: {},
	PressedRelease: { id: Schema.String },
})

const Draft = Schema.Struct({ name: Schema.String, version: Schema.String, pipeline: Schema.NullOr(Schema.String), startDate: Schema.String, targetDate: Schema.String })
const blank = { name: "", version: "", pipeline: null, startDate: "", targetDate: "" }

const ReleasesDefinition = Component.define({
	name: "TrackerReleases",
	props: Schema.Struct({
		now: Schema.String,
		/** the phone's large title, as native/LargeTitle.ts's PageProp; the browser leaves it out */
		page: Schema.optional(Schema.Struct({ title: Schema.String, scroll: Schema.String, ground: Schema.optional(Schema.Literal("grouped")), past: Schema.optional(Schema.Number) })),
	}),
	model: Schema.Struct({ creating: Schema.Boolean, draft: Draft, problem: Schema.NullOr(Schema.String), busy: Schema.Boolean }),
	message: ReleasesMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { releases: { query: ListReleases, args: () => ({}) } },
})

const open = (id: string) => Router.push(IssueTrackerRoute, IssueTrackerRoute.Release({ params: { id } })).pipe(Command.asNoop)

export const ReleasesLogic = ReleasesDefinition.logic({
	init: () => ({ creating: false, draft: blank, problem: null, busy: false }),
	update: ($, message) => {
		switch (message._tag) {
			case "PressedNew": return $.evolve({ creating: message.open, draft: blank, problem: null })
			case "EditedName": return $.evolve({ draft: (d) => ({ ...d, name: message.text }) })
			case "EditedVersion": return $.evolve({ draft: (d) => ({ ...d, version: message.text }) })
			case "PickedPipeline": return $.evolve({ draft: (d) => ({ ...d, pipeline: message.pipeline }) })
			case "PickedDay": return $.evolve({ draft: (d) => (message.field === "start" ? { ...d, startDate: message.value ?? "" } : { ...d, targetDate: message.value ?? "" }) })
			case "PressedCreate": {
				if ($.model.busy) return $.model
				const { draft } = $.model
				const pipeline = draft.pipeline ?? AsyncResult.getOrElse($.queries.releases, () => undefined)?.pipelines[0]?.id ?? ""
				return $.evolve({ busy: true, problem: null }).run(ChangeRelease.make({ change: { _tag: "Create", id: "", name: draft.name, version: draft.version, pipeline, startDate: draft.startDate, targetDate: draft.targetDate } }).pipe(Command.match({
					onSuccess: (id) => ReleasesMessage.Created({ id }),
					onFailure: ({ reason }) => ReleasesMessage.Refused({ reason }),
				})))
			}
			case "Created": return $.evolve({ busy: false, creating: false, draft: blank }).run(open(message.id))
			case "Refused": return $.evolve({ busy: false, problem: message.reason })
			case "PressedRetry": return $.run(ReloadIssues.make())
			case "PressedRelease": return $.run(open(message.id))
		}
	},
})

// ---- the release an issue ships in, on the issue's page ------------------------------------------

export const ShipsInMessage = UiSchema.TaggedEnum({ PressedRelease: { id: Schema.String } })

const ShipsInDefinition = Component.define({
	name: "TrackerShipsIn",
	props: Schema.Struct({ issue: Schema.String, now: Schema.String }),
	model: Schema.Struct({}),
	message: ShipsInMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: { releases: { query: ListReleases, args: () => ({}) } },
})

export const ShipsInLogic = ShipsInDefinition.logic({
	init: () => ({}),
	update: ($, message) => $.run(open(message.id)),
})
