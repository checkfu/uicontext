import { Command, Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { localeSource } from "../../locale/key.ts"
import { themeSource } from "../../theme/key.ts"
import { type Credits, featureOn } from "./domain/Credits.ts"
import { shiftWeek, weekOf } from "./domain/Digest.ts"
import { teams } from "./domain/Workspace.ts"
import { GetCredits } from "./queries/Credits.ts"
import { GetDigest, WriteDigest } from "./queries/Digest.ts"
import { GetWorkspace } from "./queries/GetWorkspace.ts"

// The weekly digest's behavior, the same in the browser (pages/digest/DigestPage.ts) and on a phone
// (native/screens/Digest.ts): a team, a week (this one, or any before it), the digest written for
// them, and Write digest or Write again.

export const DigestMessage = UiSchema.TaggedEnum({
	PickedTeam: { team: Schema.String },
	/** -1 the week before, 1 the week after; 0 back to this week */
	Shifted: { weeks: Schema.Int },
	PressedWrite: {},
	Wrote: {},
	Failed: { reason: Schema.String },
})
export type DigestMessage = typeof DigestMessage.Type

const DigestDefinition = Component.define({
	name: "TrackerDigest",
	props: Schema.Struct({
		/** the team to open on: the first one when left out */
		team: Schema.optional(Schema.String),
		now: Schema.String,
		/** the phone's large title, as native/LargeTitle.ts's PageProp; the browser leaves it out */
		page: Schema.optional(Schema.Struct({ title: Schema.String, scroll: Schema.String, ground: Schema.optional(Schema.Literal("grouped")), past: Schema.optional(Schema.Number) })),
	}),
	model: Schema.Struct({
		team: Schema.String,
		/** the Monday shown, YYYY-MM-DD */
		week: Schema.String,
		writing: Schema.Boolean,
		error: Schema.NullOr(Schema.String),
	}),
	message: DigestMessage,
	reads: { locale: localeSource, theme: themeSource },
	queries: {
		digest: { query: GetDigest, args: ({ model }) => ({ team: model.team, week: model.week }) },
		workspace: { query: GetWorkspace, args: () => ({}) },
		credits: { query: GetCredits, args: () => ({}) },
	},
})

/** AI writing is on: off, the page says so instead of offering to write. */
export const writingOn = (credits: AsyncResult.AsyncResult<Pick<Credits, "off">, unknown>) =>
	!AsyncResult.isSuccess(credits) || featureOn(credits.value, "writer")

/** The week shown is this one: there's no week after it to go to. */
export const thisWeek = (week: string, now: string) => week >= weekOf(now)

export const DigestLogic = DigestDefinition.logic({
	init: ($) => ({ team: $.props.team ?? teams[0].id, week: weekOf($.props.now), writing: false, error: null }),
	update: ($, message) => {
		switch (message._tag) {
			case "PickedTeam": return $.evolve({ team: message.team, error: null })
			case "Shifted": {
				const week = message.weeks === 0 ? weekOf($.props.now) : shiftWeek($.model.week, message.weeks)
				return week > weekOf($.props.now) ? $.model : $.evolve({ week, error: null })
			}
			case "PressedWrite":
				return $.model.writing ? $.model : $.evolve({ writing: true, error: null }).run(
					WriteDigest.make({ team: $.model.team, week: $.model.week }).pipe(Command.match({
						onSuccess: () => DigestMessage.Wrote(),
						onFailure: ({ reason }) => DigestMessage.Failed({ reason }),
					})),
				)
			case "Wrote": return $.evolve({ writing: false })
			case "Failed": return $.evolve({ writing: false, error: message.reason })
		}
	},
})
