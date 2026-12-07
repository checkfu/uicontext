import { UiSchema } from "effect/ui"
import type { View } from "effect/ui"
import { Html } from "effect/ui/html"
import { Avatar as KitAvatar } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatNumber, initials } from "./domain/Format.ts"
import { AgentMark } from "./Glyph.ts"
import { Popover } from "./Popover.ts"
import { type Style, sx } from "./Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { anchorName } from "./Anchor.ts"
import { avatarVars } from "./avatar.stylex.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { avatarLabels } from "./locale/en/avatar.ts"

const { t } = labels(avatarLabels)

// Avatar: a person's picture, or their initials on a color fixed by their id, with an optional
// presence dot. A picture that fails to load falls back to the initials. AvatarGroup stacks several
// and folds the rest into "+3", which opens the whole list.
//
//   Avatar(h, { id: "ada", name: "Ada Lovelace", image: "/ada.jpg", presence: "active" })
//   AvatarGroup(h, { label: "Reviewers", people: reviewers, max: 4 })
//
// The initials come from `initials` in domain/Format.ts: whole graphemes, first and last names,
// suffixes skipped, so "Christopher Montgomery III" is CM and "王秀英" is 王.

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
	/** An agent: a rounded square with the agent mark. */
	agent: Schema.optional(Schema.Boolean),
})
export type AvatarPerson = typeof AvatarPerson.Type

const presenceWords: Record<AvatarPresence, string> = { active: "online", away: "away", dnd: "do not disturb", offline: "offline" }

const styles = stylex.create({
	face: { position: "relative", display: "inline-flex", flexShrink: 0, verticalAlign: "middle" },
	avatar: {
		boxSizing: "border-box",
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		justifyContent: "center",
		overflow: "hidden",
		borderRadius: corner.pill,
		fontFamily: family.sans,
		fontWeight: weight.semibold,
		letterSpacing: "0.01em",
		lineHeight: 1,
		whiteSpace: "nowrap",
		userSelect: "none",
		// a hairline inside the edge, so a light picture doesn't melt into a light page
		boxShadow: "inset 0 0 0 1px light-dark(rgb(24 24 27 / 0.08), rgb(255 255 255 / 0.08))",
	},
	xs: { inlineSize: 20, blockSize: 20, fontSize: 9 },
	sm: { inlineSize: 24, blockSize: 24, fontSize: 10 },
	md: { inlineSize: 32, blockSize: 32, fontSize: 12 },
	lg: { inlineSize: 40, blockSize: 40, fontSize: 15 },
	xl: { inlineSize: 64, blockSize: 64, fontSize: 24 },
	agent: { backgroundColor: color.raised, color: color.fg, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}` },
	agentXs: { borderRadius: corner.tag },
	agentSm: { borderRadius: `calc(${corner.control} - 1px)` },
	agentMd: { borderRadius: corner.control },
	agentLg: { borderRadius: `calc(${corner.control} + 3px)` },
	agentXl: { borderRadius: `calc(${corner.card} + 4px)` },
	image: { display: "block", inlineSize: "100%", blockSize: "100%", objectFit: "cover" },
	// a pale tint with ink of the same hue: a page of people stays calm and still tells them apart
	h0: { backgroundColor: "light-dark(hsl(215 70% 93%), hsl(215 30% 22%))", color: "light-dark(hsl(215 45% 30%), hsl(215 70% 82%))" },
	h1: { backgroundColor: "light-dark(hsl(255 70% 93%), hsl(255 30% 22%))", color: "light-dark(hsl(255 45% 30%), hsl(255 70% 82%))" },
	h2: { backgroundColor: "light-dark(hsl(330 70% 93%), hsl(330 30% 22%))", color: "light-dark(hsl(330 45% 30%), hsl(330 70% 82%))" },
	h3: { backgroundColor: "light-dark(hsl(15 70% 93%), hsl(15 30% 22%))", color: "light-dark(hsl(15 45% 30%), hsl(15 70% 82%))" },
	h4: { backgroundColor: "light-dark(hsl(38 70% 93%), hsl(38 30% 22%))", color: "light-dark(hsl(38 45% 30%), hsl(38 70% 82%))" },
	h5: { backgroundColor: "light-dark(hsl(150 70% 93%), hsl(150 30% 22%))", color: "light-dark(hsl(150 45% 30%), hsl(150 70% 82%))" },
	h6: { backgroundColor: "light-dark(hsl(185 70% 93%), hsl(185 30% 22%))", color: "light-dark(hsl(185 45% 30%), hsl(185 70% 82%))" },
	h7: { backgroundColor: "light-dark(hsl(280 70% 93%), hsl(280 30% 22%))", color: "light-dark(hsl(280 45% 30%), hsl(280 70% 82%))" },
	// the dot sits on the corner with a ring of the surface around it, so it reads on any picture
	dot: {
		position: "absolute",
		insetInlineEnd: 0,
		insetBlockEnd: 0,
		boxSizing: "content-box",
		borderRadius: corner.pill,
		boxShadow: `0 0 0 2px ${avatarVars.ring}`,
	},
	dotXs: { inlineSize: 6, blockSize: 6 },
	dotSm: { inlineSize: 7, blockSize: 7 },
	dotMd: { inlineSize: 9, blockSize: 9 },
	dotLg: { inlineSize: 11, blockSize: 11 },
	dotXl: { inlineSize: 14, blockSize: 14, insetInlineEnd: 2, insetBlockEnd: 2 },
	active: { backgroundColor: color.success },
	away: { backgroundColor: color.panel, boxShadow: `inset 0 0 0 2px ${color.caution}, 0 0 0 2px ${avatarVars.ring}` },
	dnd: { backgroundColor: color.danger },
	offline: { backgroundColor: color.panel, boxShadow: `inset 0 0 0 2px ${color.faint}, 0 0 0 2px ${avatarVars.ring}` },
})

const hues = [styles.h0, styles.h1, styles.h2, styles.h3, styles.h4, styles.h5, styles.h6, styles.h7] as const
const agentRadius = { xs: styles.agentXs, sm: styles.agentSm, md: styles.agentMd, lg: styles.agentLg, xl: styles.agentXl } as const
const dotSize = { xs: styles.dotXs, sm: styles.dotSm, md: styles.dotMd, lg: styles.dotLg, xl: styles.dotXl } as const
const markSize = { xs: 13, sm: 16, md: 20, lg: 26, xl: 40 } as const

/** The color an id picks: the same person is the same color in every list. */
export const avatarHue = (id: string): number => {
	let hash = 0
	for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
	return hash % hues.length
}

/** What a screen reader hears for an avatar: "Ada Lovelace, away". */
export const avatarLabel = (person: Pick<AvatarPerson, "name" | "presence">): string =>
	person.presence === undefined ? person.name : `${person.name}, ${presenceWords[person.presence]}`

export interface AvatarOptions extends AvatarPerson {
	/** Names this avatar among others in the same view; needed for more than one with a picture. */
	readonly key?: string
	/** 20, 24, 32, 40 or 64px; `sm` by default. */
	readonly size?: AvatarSize
	/** Leave the avatar out of the accessibility tree, when its name is already written beside it. */
	readonly decorative?: boolean
	/** StyleX styles applied after the avatar's own. */
	readonly style?: Style
}

const fallbackOf = <M>(h: Html.H<M>, options: AvatarOptions, size: AvatarSize) =>
	options.agent === true ? AgentMark(h, markSize[size]) : initials(options.name)

/** A picture or initials, with a presence dot when `presence` is set. */
export const Avatar = <M>(h: Html.H<M>, options: AvatarOptions): View.Content<M> => {
	const size = options.size ?? "sm"
	const agent = options.agent === true
	const tile = [styles.avatar, styles[size], agent ? [styles.agent, agentRadius[size]] : hues[avatarHue(options.id)], options.presence === undefined && options.style]
	const named = options.decorative === true
		? { "aria-hidden": "true" as const }
		: { role: "img" as const, "aria-label": avatarLabel(options), title: options.name }
	const face =
		options.image === undefined
			? h.span.attrs({ ...named, ...sx(...tile) }).children(fallbackOf(h, options, size))
			: KitAvatar(h, {
					...(options.key === undefined ? {} : { key: options.key }),
					// a cached picture shows at once; a slow one shows the initials after a beat, not a flash of them
					props: { src: options.image, fallbackDelay: 250 },
					view: (avatar) =>
						avatar.root(h.span).attrs({ ...named, ...sx(...tile) }).children(
							avatar.image(h.img.attrs({ alt: "", draggable: "false", ...sx(styles.image) })),
							avatar.fallback(h.span)?.children(fallbackOf(h, options, size)),
						),
				})
	if (options.presence === undefined) return face
	return h.span.attrs(sx(styles.face, options.style)).children(
		face,
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, dotSize[size], styles[options.presence]) }),
	)
}

// -- AvatarGroup ------------------------------------------------------------------------------------

const groupStyles = stylex.create({
	group: { display: "inline-flex", alignItems: "center", minInlineSize: 0, verticalAlign: "middle" },
	// each face overlaps the one before it, cut out by a ring of the surface behind the group
	item: {
		display: "inline-flex",
		flexShrink: 0,
		borderRadius: corner.pill,
		boxShadow: `0 0 0 2px ${avatarVars.ring}`,
	},
	overlapXs: { marginInlineStart: { default: -5, ":first-child": 0 } },
	overlapSm: { marginInlineStart: { default: -6, ":first-child": 0 } },
	overlapMd: { marginInlineStart: { default: -8, ":first-child": 0 } },
	overlapLg: { marginInlineStart: { default: -10, ":first-child": 0 } },
	overlapXl: { marginInlineStart: { default: -14, ":first-child": 0 } },
	more: {
		boxSizing: "border-box",
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: color.selected, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		color: color.fg,
		boxShadow: `0 0 0 2px ${avatarVars.ring}`,
		fontFamily: family.sans,
		fontWeight: weight.semibold,
		fontVariantNumeric: "tabular-nums",
		letterSpacing: "-0.01em",
		cursor: "pointer",
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		transform: { default: null, ":active": `scale(${motion.press})` },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: 2,
		// a finger gets a bigger target than the face it sits beside
		"::after": { content: '""', position: "absolute", inset: -6 },
		position: "relative",
	},
	moreStatic: { cursor: "default", backgroundColor: color.selected },
	boxXs: { minInlineSize: 20, blockSize: 20, fontSize: 9 },
	boxSm: { minInlineSize: 24, blockSize: 24, fontSize: 10 },
	boxMd: { minInlineSize: 32, blockSize: 32, fontSize: font.xs },
	boxLg: { minInlineSize: 40, blockSize: 40, fontSize: font.sm },
	boxXl: { minInlineSize: 64, blockSize: 64, fontSize: font.lg },
	list: { margin: 0, padding: space.xs, listStyle: "none", minInlineSize: 220, maxBlockSize: 320, overflowY: "auto", overscrollBehavior: "contain" },
	heading: { margin: 0, paddingInline: space.md, paddingBlock: space.sm, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted },
	row: { display: "flex", alignItems: "center", gap: space.md, minBlockSize: { default: `calc(${density.row} - 4px)`, "@media (pointer: coarse)": density.row }, paddingInline: space.md, borderRadius: `calc(${corner.control} - 2px)` },
	name: { minInlineSize: 0, flexGrow: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.base, color: color.fg },
	status: { flexShrink: 0, fontSize: font.sm, color: color.muted },
	rest: { paddingInline: space.md, paddingBlock: space.sm, fontSize: font.sm, color: color.muted },
})

const overlap = { xs: groupStyles.overlapXs, sm: groupStyles.overlapSm, md: groupStyles.overlapMd, lg: groupStyles.overlapLg, xl: groupStyles.overlapXl } as const
const box = { xs: groupStyles.boxXs, sm: groupStyles.boxSm, md: groupStyles.boxMd, lg: groupStyles.boxLg, xl: groupStyles.boxXl } as const

// the list stays light with a thousand members: the first ones, then a count of the rest
const LISTED = 50

const withoutPresence = ({ presence: _, ...person }: AvatarPerson): AvatarPerson => person

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })
/** "+3", "+1,284" reads "+1.3K" so the chip stays a chip. */
const moreText = (n: number) => `+${n >= 10000 ? compact.format(n) : formatNumber(n)}`

const AvatarGroupMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ToggledMore: { open: Schema.Boolean } })

/**
 * Faces in an overlapping row, the first `max` of them, and a "+N" that opens the full list. The
 * group owns only whether that list is open.
 */
export const AvatarGroup = /* @__PURE__ */ Html.component({
	name: "AvatarGroup",
	props: Schema.Struct({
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
	}),
	model: Schema.Struct({ open: Schema.Boolean }),
	message: AvatarGroupMessage,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: false }),
	update: { ToggledMore: ($, { open }) => $.evolve({ open }) },
	view: (h, { open }) => {
		const { people, label, size = "sm", static: noList } = h.props
		const max = Math.max(1, Math.floor(h.props.max ?? 4))
		const folded = people.length > max
		const shown = folded ? people.slice(0, max - 1) : people
		const hidden = people.length - shown.length
		const popover = h.id("more")
		const named = `${label}: ${countLabel(h, people.length, "person")}`
		return h.div.attrs({ role: "group", "aria-label": named, ...sx(groupStyles.group) }).children(
			shown.map((person) =>
				// no presence dots in the stack: the next face would cover them; the list says who's here
				h.span.key(person.id).attrs(sx(groupStyles.item, overlap[size])).children(Avatar(h, { ...withoutPresence(person), key: person.id, size })),
			),
			folded
				? noList === true
					? h.span.attrs({ role: "img", "aria-label": t(h, "avatar.formatnumberMore", { formatNumber: formatNumber(hidden) }), ...sx(groupStyles.more, groupStyles.moreStatic, box[size], overlap[size]) }).children(moreText(hidden))
					: h.button
							.attrs({
								type: "button",
								popovertarget: popover,
								"aria-expanded": open ? "true" : "false",
								"aria-label": t(h, "avatar.moretextShowAllFormatcount", { moreText: moreText(hidden), formatCount: countLabel(h, people.length, "person") }),
								...sx(groupStyles.more, box[size], overlap[size], anchorName(popover)),
							})
							.children(moreText(hidden))
				: null,
			folded && noList !== true
				? Popover(h, {
						id: popover,
						open,
						label,
						placement: "bottom-start",
						onOpenChange: (next) => AvatarGroupMessage.ToggledMore({ open: next }),
						children: [
							h.p.attrs(sx(groupStyles.heading)).children(named),
							h.ul.attrs(sx(groupStyles.list)).children(
								people.slice(0, LISTED).map((person) =>
									h.li.key(person.id).attrs(sx(groupStyles.row)).children(
										Avatar(h, { ...person, key: `list-${person.id}`, size: "sm", decorative: true }),
										h.span.attrs({ dir: "auto", ...sx(groupStyles.name) }).children(person.name),
										person.presence === undefined ? null : h.span.attrs(sx(groupStyles.status)).children(presenceWords[person.presence]),
									)),
								people.length > LISTED ? h.li.attrs(sx(groupStyles.rest)).children(t(h, "avatar.andFormatnumberMore", { formatNumber: formatNumber(people.length - LISTED) })) : null,
							),
						],
					})
				: null,
		)
	},
})
