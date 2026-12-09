import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import type { AiDraftProps } from "../../AiDraft.core.ts"
import type { MenuEntry } from "../../Menu.core.ts"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { actionsOf, ASSIST_TEXT_MAX, AssistDestination, AssistDraft, AssistEntity, destinationLabels, destinationsOf, entryOf, languages, parsePick, pickValue, titleOfDraft, writingLabels } from "./domain/Assist.ts"
import { healthLabel } from "./domain/Workspace.ts"
import { IssueTrackerRoute } from "./routes.ts"
import { since } from "../shared/clock.ts"
import { AskAssist, DiscardDraft, RateDraft, ReadDraft, SettleDraft, StopDraft } from "./queries/Assist.ts"
import { GetCredits } from "./queries/Credits.ts"
import { type Credits, featureOn } from "./domain/Credits.ts"
import { AsyncResult } from "effect/reactivity"

// The AI menu on a page, for the browser and the phone: the actions the page offers, then the draft
// the AI writes, read again until it's all in, with Stop. The person edits it, picks where it goes and
// confirms; their own write makes the change. `resume` opens a draft already asked for (My AI drafts).
// The hosts draw it: ./components/AiMenu.ts and ./native/AiMenu.ts.

export const AiMenuMessage = UiSchema.TaggedEnum({
	Picked: { value: Schema.String },
	Asked: { draft: AssistDraft },
	Read: { draft: AssistDraft },
	Refused: { reason: Schema.String },
	PressedStop: {},
	Stopped: {},
	Confirmed: { destination: Schema.String, text: Schema.String, choice: Schema.NullOr(Schema.String) },
	Settled: { note: Schema.String },
	Discarded: {},
	Cleared: {},
	Closed: {},
	/** the draft was thrown away */
	Thrown: {},
	/** a phone's sheet put away while the draft stays, or brought back */
	ToggledSheet: { open: Schema.Boolean },
	/** a thumb on the draft; null takes it back */
	Rated: { rating: Schema.NullOr(Schema.Literals(["up", "down"])) },
	/** the thumb didn't save: it goes back */
	RefusedRate: { rating: Schema.NullOr(Schema.Literals(["up", "down"])), reason: Schema.String },
})
export type AiMenuMessage = typeof AiMenuMessage.Type

/** What the menu tells its page: the draft box was closed, its draft settled, discarded or let go. */
export const AiMenuEvents = UiSchema.TaggedEnum({
	/** `done`: the draft was settled or thrown away, not only put away */
	Closed: { draft: Schema.NullOr(Schema.String), done: Schema.Boolean },
})

const AiMenuDefinition = Component.define({
	name: "TrackerAiMenu",
	props: Schema.Struct({
		entity: AssistEntity,
		/** the page's own name for the thing: an issue's key, else its id */
		ref: Schema.String,
		/** what the page calls it: "ENG-12 Export invoices as CSV" */
		label: Schema.String,
		/** a draft already asked for: it opens straight into its box, with no menu */
		resume: Schema.optional(Schema.String),
		/** false where the page already names the section, as a list page's "AI" drawer does */
		heading: Schema.optional(Schema.Boolean),
		/** a view's issues, as it shows them: what the AI reads */
		issues: Schema.optional(Schema.Array(Schema.String)),
	}),
	model: Schema.Struct({
		draft: Schema.NullOr(AssistDraft),
		/** a confirm or a discard is on its way */
		settling: Schema.Boolean,
		stopping: Schema.Boolean,
		problem: Schema.NullOr(Schema.String),
		/** on a phone: the draft's sheet is put away */
		hidden: Schema.Boolean,
	}),
	message: AiMenuMessage,
	events: AiMenuEvents,
	reads: { locale: localeSource, theme: themeSource },
	// an admin can switch AI writing off: the menu goes, a draft already open stays to settle
	queries: { credits: { query: GetCredits, args: () => ({}) } },
})

/** Whether AI writing is on, as far as is known: on until the credits say otherwise. */
export const writingOn = (credits: AsyncResult.AsyncResult<Pick<Credits, "off">, unknown>) =>
	!AsyncResult.isSuccess(credits) || featureOn(credits.value, "writer")

/** The menu shows while writing is on, or while it holds a draft. */
export const menuShown = (props: { readonly resume?: string | undefined }, model: { readonly draft: AssistDraft | null }, credits: Parameters<typeof writingOn>[0]) =>
	props.resume !== undefined || model.draft !== null || writingOn(credits)

const read = (id: string) => ReadDraft.make({ id }).pipe(Command.match({
	onSuccess: (draft) => AiMenuMessage.Read({ draft }),
	onFailure: (e) => AiMenuMessage.Refused({ reason: e._tag === "IssueRefused" ? e.reason : "Couldn’t reach the AI. Try again." }),
}))
const refused = Command.match({ onSuccess: () => AiMenuMessage.Cleared(), onFailure: ({ reason }: { readonly reason: string }) => AiMenuMessage.Refused({ reason }) })

const finished = (status: AssistDraft["status"] | undefined) => status === "applied" || status === "discarded" || status === "failed"

/** The menu with no view; the browser and the phone finish it with their own. */
export const AiMenuLogic = AiMenuDefinition.logic({
	init: ($) => {
		const model = { draft: null, settling: false, stopping: false, problem: null, hidden: false }
		return $.props.resume === undefined ? model : $.set(model).run(read($.props.resume))
	},
	update: ($, message) => {
		switch (message._tag) {
			case "Picked": {
				const pick = parsePick($.props.entity, message.value)
				if (pick === null || $.model.draft?.status === "writing" || $.model.settling) return $.model
				return $.evolve({ draft: null, problem: null, stopping: false, hidden: false }).run(AskAssist.make({ entity: $.props.entity, ref: $.props.ref, label: $.props.label, ...pick, ...($.props.issues === undefined ? {} : { issues: [...$.props.issues] }) }).pipe(Command.match({
					onSuccess: (draft) => AiMenuMessage.Asked({ draft }),
					onFailure: ({ reason }) => AiMenuMessage.Refused({ reason }),
				})))
			}
			case "Asked": return $.evolve({ draft: message.draft }).run(read(message.draft.id))
			case "Read": {
				// a look at a draft the person has since left changes nothing
				const open = $.model.draft?.id ?? $.props.resume
				if (open !== message.draft.id || ($.model.draft === null && $.model.problem !== null)) return $.model
				const next = $.evolve({ draft: message.draft, stopping: message.draft.status === "writing" && $.model.stopping })
				return message.draft.status === "writing" ? next.run(read(message.draft.id)) : next
			}
			case "Refused": return $.evolve({ settling: false, stopping: false, problem: message.reason })
			case "PressedStop": {
				const draft = $.model.draft
				return draft === null || draft.status !== "writing" || $.model.stopping ? $.model : $.evolve({ stopping: true }).run(StopDraft.make({ id: draft.id }).pipe(refused))
			}
			case "Stopped": return $.model
			case "Confirmed": {
				const draft = $.model.draft
				const destination = AssistDestination.literals.find((d) => d === message.destination)
				if (draft === null || draft.status !== "draft" || $.model.settling || destination === undefined) return $.model
				return $.evolve({ settling: true, problem: null }).run(SettleDraft.make({ id: draft.id, destination, text: message.text, health: message.choice }).pipe(Command.match({
					onSuccess: (note) => AiMenuMessage.Settled({ note }),
					onFailure: ({ reason }) => AiMenuMessage.Refused({ reason }),
				})))
			}
			case "Settled": {
				const draft = $.model.draft
				return draft === null ? $.model : $.evolve({ settling: false, draft: { ...draft, status: "applied", note: message.note } })
			}
			case "Discarded": {
				const draft = $.model.draft
				return draft === null || $.model.settling ? $.model : $.evolve({ settling: true, problem: null }).run(DiscardDraft.make({ id: draft.id }).pipe(Command.match({
					onSuccess: () => AiMenuMessage.Thrown(),
					onFailure: ({ reason }) => AiMenuMessage.Refused({ reason }),
				})))
			}
			case "Rated": {
				const draft = $.model.draft
				if (draft === null) return $.model
				const was = draft.rating ?? null
				// the thumb shows at once; a refusal puts the old one back
				return $.evolve({ draft: { ...draft, rating: message.rating } }).run(RateDraft.make({ id: draft.id, rating: message.rating }).pipe(Command.match({
					onSuccess: () => AiMenuMessage.Cleared(),
					onFailure: ({ reason }) => AiMenuMessage.RefusedRate({ rating: was, reason }),
				})))
			}
			case "RefusedRate": {
				const draft = $.model.draft
				if (draft === null) return $.model
				return $.evolve({ problem: message.reason, draft: { ...draft, rating: message.rating } })
			}
			case "Cleared": return $.model
			case "Closed": case "Thrown": return $.evolve({ draft: null, settling: false, stopping: false, problem: null, hidden: false })
				.emit(AiMenuEvents.Closed({ draft: $.model.draft?.id ?? null, done: message._tag === "Thrown" || finished($.model.draft?.status) }))
			// a draft that's done with closes with its sheet; one still to settle waits behind a row
			case "ToggledSheet": {
				const status = $.model.draft?.status
				// a draft reopened from My AI drafts goes back to its list when put away
				if (!message.open && ($.props.resume !== undefined || finished(status))) return $.evolve({ draft: null, problem: null, hidden: false }).emit(AiMenuEvents.Closed({ draft: $.model.draft?.id ?? null, done: finished(status) }))
				return $.evolve({ hidden: !message.open })
			}
		}
	},
})

/** The page a draft is about. */
export const draftRoute = (draft: Pick<AssistDraft, "entity" | "ref">): IssueTrackerRoute => {
	const params = { id: draft.ref }
	switch (draft.entity) {
		case "issue": return IssueTrackerRoute.Issue({ params })
		case "project": return IssueTrackerRoute.Project({ params })
		case "initiative": return IssueTrackerRoute.Initiative({ params })
		case "document": return IssueTrackerRoute.Document({ params })
		case "customer": return IssueTrackerRoute.Customer({ params })
		case "cycle": return IssueTrackerRoute.Cycle({ params })
		case "release": return IssueTrackerRoute.Release({ params })
		case "team": return IssueTrackerRoute.Team({ params: { team: draft.ref } })
		case "view": return IssueTrackerRoute.View({ params: { view: draft.ref } })
		case "inbox": return IssueTrackerRoute.Inbox()
	}
}

/** When a draft was asked for, on its row in My AI drafts. */
export const draftStanding = (draft: Pick<AssistDraft, "at">, now: string) => `asked ${since(draft.at, now)}`

/** The menu's entries on a page: each action with what it does, Translate with its languages. */
export const menuEntries = (entity: AssistEntity): ReadonlyArray<MenuEntry> =>
	actionsOf(entity).map((action): MenuEntry => {
		if (action === "translate") {
			return { _tag: "Submenu", value: "translate", label: "Translate", entries: languages.map((l) => ({ _tag: "Item" as const, value: pickValue("translate", l.code), label: l.name })) }
		}
		const entry = entryOf(entity, action)
		return { _tag: "Item", value: action, label: entry.label, description: entry.description }
	})

/** What the kit's AI Draft shows for this page's draft. */
export const draftProps = (entity: AssistEntity, model: { readonly draft: AssistDraft; readonly settling: boolean; readonly stopping: boolean; readonly problem: string | null }): AiDraftProps => {
	const { draft } = model
	return {
		id: draft.id,
		title: titleOfDraft(draft),
		source: `From ${draft.label}`,
		status: model.settling ? "settling" : model.stopping && draft.status === "writing" ? "stopping" : draft.status === "discarded" ? "applied" : draft.status,
		text: draft.text,
		writingLabel: writingLabels[draft.action],
		destinations: destinationsOf(entity).map((d) => ({ id: d, label: destinationLabels[d] })),
		...(entity === "project" || entity === "initiative"
			? { choice: { label: "Health", with: ["update"], options: (["onTrack", "atRisk", "offTrack"] as const).map((h) => ({ id: h, label: healthLabel[h] })) } }
			: {}),
		...(draft.note === undefined ? {} : { note: draft.note }),
		problem: model.problem ?? draft.reason ?? null,
		max: ASSIST_TEXT_MAX,
		rating: draft.rating ?? null,
	}
}
