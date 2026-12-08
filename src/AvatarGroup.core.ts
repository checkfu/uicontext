import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatNumber } from "./domain/Format.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Who an avatar shows, and a group of them, with no view: the browser draws it in src/Avatar.ts and
// a phone in src/native/AvatarGroup.ts.

export const AvatarSize = /* @__PURE__ */ Schema.Literals(["xs", "sm", "md", "lg", "xl"])
export type AvatarSize = typeof AvatarSize.Type

export const AvatarPresence = /* @__PURE__ */ Schema.Literals(["active", "away", "dnd", "offline"])
export type AvatarPresence = typeof AvatarPresence.Type

/** Who an avatar shows. */
export const AvatarPerson = /* @__PURE__ */ Schema.Struct({
	/** A stable id. It picks the color, so one person keeps theirs everywhere. */
	id: Schema.String,
	/** The full name: the initials come from it, and it names the avatar. */
	name: Schema.String,
	/** A picture's URL, shown in place of the initials once it loads. */
	image: Schema.optional(Schema.String),
	/** Whether they're here: a dot on the avatar's corner, and a word in its name. */
	presence: Schema.optional(AvatarPresence),
	/** In a call: a headphones badge takes the presence dot's place, and "in a call" joins its name. */
	inCall: Schema.optional(Schema.Boolean),
	/** An agent: a rounded square with the agent mark. */
	agent: Schema.optional(Schema.Boolean),
})
export type AvatarPerson = typeof AvatarPerson.Type

export const presenceWords: Record<AvatarPresence, string> = { active: "online", away: "away", dnd: "do not disturb", offline: "offline" }
export const inCallWords = "in a call"

// the list stays light with a thousand members: the first ones, then a count of the rest
export const LISTED = 50

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })
/** "+3", "+1,284" reads "+1.3K" so the chip stays a chip. */
export const moreText = (n: number) => `+${n >= 10000 ? compact.format(n) : formatNumber(n)}`

/** The faces that show and how many the "+N" stands for: the first `max` tiles, the "+N" counted as one. */
export const groupFold = (people: ReadonlyArray<AvatarPerson>, max = 4) => {
	const tiles = Math.max(1, Math.floor(max))
	const folded = people.length > tiles
	const shown = folded ? people.slice(0, tiles - 1) : people
	return { folded, shown, hidden: people.length - shown.length }
}

export const AvatarGroupProps = /* @__PURE__ */ Schema.Struct({
	/** Who's in it, in the order they show. */
	people: Schema.Array(AvatarPerson),
	/** What the group is: "Reviewers", "In this doc". It names the group and heads the list. */
	label: Schema.String,
	/** How many tiles show, the "+N" counted as one; 4 by default. */
	max: Schema.optional(Schema.Number),
	/** each face's size; "sm" by default */
	size: Schema.optional(AvatarSize),
	/** The "+N" only counts, with no list to open: for a crowded row where the list lives elsewhere. */
	static: Schema.optional(Schema.Boolean),
})
export type AvatarGroupProps = typeof AvatarGroupProps.Type

export const AvatarGroupMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ToggledMore: { open: Schema.Boolean } })

const AvatarGroupDefinition = /* @__PURE__ */ Component.define({
	name: "AvatarGroup",
	props: AvatarGroupProps,
	model: Schema.Struct({ open: Schema.Boolean }),
	message: AvatarGroupMessage,
	reads: { locale: localeSource, theme: themeSource },
})

/**
 * Faces in an overlapping row, the first `max` of them, and a "+N" that opens the full list. The
 * group owns only whether that list is open. Hosts finish it with `Html.component(AvatarGroupLogic)`
 * or `Native.component(AvatarGroupLogic)`.
 */
export const AvatarGroupLogic = /* @__PURE__ */ AvatarGroupDefinition.logic({
	init: () => ({ open: false }),
	update: ($, message) => AvatarGroupMessage.match(message, { ToggledMore: ({ open }) => $.evolve({ open }) }),
})
