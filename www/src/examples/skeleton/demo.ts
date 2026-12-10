import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../../../../src/Avatar.ts"
import { Skeleton, SkeletonGroup } from "../../../../src/Skeleton.ts"
import { Switch } from "../../../../src/Switch.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, leading, space } from "../../../../src/tokens.stylex.ts"

const styles = stylex.create({
	stack: { display: "grid", gap: space.xl, inlineSize: "min(100%, 30rem)" },
	list: {
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	// the row is the same box loaded or not: the skeleton fills the slots the content will take
	row: {
		display: "grid",
		gridTemplateColumns: "auto minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.lg,
		paddingInline: space.xl,
		paddingBlock: space.lg,
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	text: { display: "grid", minInlineSize: 0 },
	name: { fontSize: font.base, lineHeight: leading.body, fontWeight: 500, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	email: { fontSize: font.sm, lineHeight: leading.label, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	role: { fontSize: font.sm, lineHeight: leading.label, color: color.muted },
	// sizes taken from the real content: a name, an email, a role
	nameBar: { inlineSize: "45%" },
	emailBar: { inlineSize: "70%" },
	roleBar: { inlineSize: 48 },
	avatar: { inlineSize: 32, blockSize: 32 },
})

const people = [
	{ id: "ada", name: "Ada Lovelace", email: "ada@northwind.example", role: "Owner" },
	{ id: "ben", name: "Ben Okafor", email: "ben@northwind.example", role: "Admin" },
	{ id: "mira", name: "Mira Patel", email: "mira@northwind.example", role: "Member" },
]

const Message = UiSchema.TaggedEnum({ ToggledLoading: { loading: Schema.Boolean } })

export const MembersLoading = Html.component({
	name: "MembersLoading",
	model: Schema.Struct({ loading: Schema.Boolean }),
	message: Message,
}).make({
	init: () => ({ loading: true }),
	update: { ToggledLoading: ($, { loading }) => $.evolve({ loading }) },
	view: (h, { loading }) =>
		h.div.attrs(sx(styles.stack)).children(
			Switch(h, { checked: loading, label: "Loading", onToggle: (on) => Message.ToggledLoading({ loading: on }) }),
			loading
				? SkeletonGroup(h, { label: "Loading members", delay: false }).children(
						h.ul.attrs(sx(styles.list)).children(
							people.map((p) =>
								h.li.key(p.id).attrs(sx(styles.row)).children(
									Skeleton(h, { shape: "circle", style: styles.avatar }),
									h.div.attrs(sx(styles.text)).children(
										Skeleton(h, { text: "base", style: styles.nameBar }),
										Skeleton(h, { text: "sm", style: styles.emailBar }),
									),
									Skeleton(h, { text: "sm", style: styles.roleBar }),
								)),
						),
					)
				: h.ul.attrs(sx(styles.list)).children(
						people.map((p) =>
							h.li.key(p.id).attrs(sx(styles.row)).children(
								Avatar(h, { key: p.id, id: p.id, name: p.name, size: "md" }),
								h.div.attrs(sx(styles.text)).children(h.span.attrs(sx(styles.name)).children(p.name), h.span.attrs(sx(styles.email)).children(p.email)),
								h.span.attrs(sx(styles.role)).children(p.role),
							)),
					),
		),
})

export const example = {
	title: "Match the real layout",
	description: "Build the skeleton from the row it stands in for: the same grid and gaps, a text line at each font size, a circle for the avatar. Flip the switch: nothing moves.",
	uses: "avatar switch",
}
