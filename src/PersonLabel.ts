import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Avatar, avatarLabel, type AvatarPresence } from "./Avatar.ts"
import { type Style, sx, visuallyHidden } from "./Sx.ts"
import { touchArea } from "./touch.stylex.ts"
import { color, corner, font, leading, space, weight, stroke } from "./tokens.stylex.ts"

// PersonLabel: who someone is in one row: their avatar, their name and a quieter line under it
// ("Head of Product", "ada@northwind.com", "Replied 2h ago"). Both lines cut off with an ellipsis
// rather than wrap, so it fits a table cell, a sidebar or a ticket's side panel. The avatar is
// decorative: the name beside it already says who it is.
//
//   PersonLabel(h, { person: { id: "ada", name: "Ada Okafor" }, meta: "Head of Product" })
//   PersonLabel(h, { person, meta: "Assignee", href: "/people/ada", size: "sm" })

const styles = stylex.create({
	root: {
		display: "inline-grid",
		gridTemplateColumns: "auto minmax(0, 1fr)",
		alignItems: "center",
		columnGap: space.sm,
		maxInlineSize: "100%",
		minInlineSize: 0,
		color: color.fg,
		textDecoration: "none",
		verticalAlign: "middle",
	},
	lg: { columnGap: space.md },
	link: {
		position: "relative",
		// a finger gets 44px around the row
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	text: { display: "grid", minInlineSize: 0 },
	name: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		fontSize: font.sm,
		fontWeight: weight.medium,
		lineHeight: leading.label,
		// underlined while the row is a link under the pointer
		textDecorationLine: { default: "none", [stylex.when.ancestor(":hover")]: { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } },
		textUnderlineOffset: 2,
	},
	nameLg: { fontSize: font.base },
	meta: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: font.xs, lineHeight: leading.label, color: color.muted, fontVariantNumeric: "tabular-nums" },
	metaLg: { fontSize: font.sm },
})

export interface PersonLabelOptions {
	readonly person: {
		/** A stable id: it picks the avatar's color. */
		readonly id: string
		readonly name: string
		readonly image?: string | undefined
		readonly presence?: typeof AvatarPresence.Type | undefined
		readonly agent?: boolean | undefined
	}
	/** The quieter line under the name: a role, an email, when they last replied. */
	readonly meta?: string | undefined
	/** `sm` for lists and table cells, `md` (the default) for panels, `lg` for a profile header. */
	readonly size?: "sm" | "md" | "lg" | undefined
	/** Makes the whole row a link to the person. */
	readonly href?: string | undefined
	/** Names this avatar among others in the same view; needed for more than one with a picture. */
	readonly key?: string | undefined
	readonly style?: Style | undefined
}

const avatarSize = { sm: "sm", md: "md", lg: "lg" } as const

/** An avatar, a name and a meta line in one row that cuts off rather than wraps. */
export const PersonLabel = <M>(h: Html.H<M>, options: PersonLabelOptions): View.Content<M> => {
	const size = options.size ?? "md"
	const { person } = options
	const children = [
		Avatar(h, {
			...(options.key === undefined ? {} : { key: options.key }),
			id: person.id,
			name: person.name,
			...(person.image === undefined ? {} : { image: person.image }),
			...(person.presence === undefined ? {} : { presence: person.presence }),
			...(person.agent === undefined ? {} : { agent: person.agent }),
			size: avatarSize[size],
			decorative: true,
		}),
		h.span.attrs(sx(styles.text)).children(
			h.span.attrs({ dir: "auto", ...sx(styles.name, size === "lg" && styles.nameLg) }).children(person.name),
			// the avatar is hidden, so its presence is said here: "Ada Okafor, away"
			person.presence === undefined ? null : h.span.attrs(sx(visuallyHidden)).children(avatarLabel(person).slice(person.name.length)),
			options.meta === undefined ? null : h.span.attrs({ dir: "auto", ...sx(styles.meta, size === "lg" && styles.metaLg) }).children(options.meta),
		),
	]
	const root = [styles.root, size === "lg" && styles.lg, options.style]
	return options.href === undefined
		? h.span.attrs(sx(...root)).children(...children)
		: h.a.attrs({ href: options.href, ...sx(...root, styles.link, stylex.defaultMarker()) }).children(...children)
}
