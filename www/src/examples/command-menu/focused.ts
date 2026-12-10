import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { type CommandItem, CommandMenu } from "../../../../src/CommandMenu.ts"
import { only } from "../../../../src/Emit.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../../src/tokens.stylex.ts"

// a payments team's list: whichever row was focused last, its commands lead the menu

const styles = stylex.create({
	stack: { display: "grid", gap: space.md, inlineSize: "min(100%, 30rem)" },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minBlockSize: density.listRow,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		cursor: "pointer",
		transitionProperty: "background-color",
		transitionDuration: { default: motion.hover, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "0s" } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	focused: { backgroundColor: color.selected },
	key: { color: color.faint, fontSize: font.meta, fontVariantNumeric: "tabular-nums" },
	title: { fontWeight: weight.medium },
	foot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, color: color.muted, fontSize: font.sm },
})

const rows = [
	{ key: "PAY-31", title: "Refund button charges twice" },
	{ key: "PAY-28", title: "Receipt emails arrive a day late" },
	{ key: "PAY-40", title: "Invoices round yen to two decimals" },
]

const everywhere: ReadonlyArray<CommandItem> = [
	{ id: "new", label: "New issue", group: "Issues", shortcut: ["C"] },
	{ id: "go-inbox", label: "Go to inbox", group: "Go to", shortcut: ["G", "I"] },
	{ id: "go-cycles", label: "Go to cycles", group: "Go to", shortcut: ["G", "C"] },
]

/** The focused row's commands, in a group named for it. */
const forRow = (row: (typeof rows)[number]): ReadonlyArray<CommandItem> => {
	const group = `${row.key} ${row.title}`
	return [
		{ id: `${row.key}:status`, label: "Change status…", group, shortcut: ["S"] },
		{ id: `${row.key}:status:started`, label: "In progress", parent: `${row.key}:status` },
		{ id: `${row.key}:status:done`, label: "Done", parent: `${row.key}:status` },
		{ id: `${row.key}:assign`, label: "Assign to me", group, shortcut: ["I"] },
		{ id: `${row.key}:link`, label: "Copy link", group, keywords: ["url", "share"] },
	]
}

const Message = UiSchema.TaggedEnum({ FocusedRow: { key: Schema.String }, RequestedCommand: { id: Schema.String } })

export const FocusedCommands = Html.component({
	name: "FocusedCommands",
	model: Schema.Struct({ focused: Schema.String, ran: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ focused: "PAY-31", ran: null }),
	update: {
		FocusedRow: ($, { key }) => (key === $.model.focused ? $.model : $.evolve({ focused: key })),
		RequestedCommand: ($, { id }) => $.evolve({ ran: id }),
	},
	view: (h, model) => {
		const row = rows.find((r) => r.key === model.focused) ?? rows[0]!
		const focus = forRow(row)
		return h.div.attrs(sx(styles.stack)).children(
			h.ul.attrs({ "aria-label": "Payments issues", ...sx(styles.list) }).children(
				rows.map((r) =>
					h.li.key(r.key).children(
						h.button
							.attrs({ type: "button", ...sx(styles.row, r.key === model.focused && styles.focused) })
							.on("focus", Message.FocusedRow({ key: r.key }))
							.on("pointerenter", ({ pointerType }) => (pointerType === "mouse" ? Message.FocusedRow({ key: r.key }) : undefined))
							.children(h.span.attrs(sx(styles.key)).children(r.key), h.span.attrs(sx(styles.title)).children(r.title)),
					)),
			),
			h.div.attrs(sx(styles.foot)).children(
				h.span.children(model.ran === null ? "Point at a row, then open Commands." : `Ran ${model.ran}`),
				CommandMenu(h, {
					props: {
						agentId: "command-menu:focused",
						commands: [...everywhere, ...focus],
						focusGroup: focus[0]!.group,
						trigger: "Commands",
					},
					onEmit: only({ RequestedCommand: ({ id }) => Message.RequestedCommand({ id }) }),
				}),
			),
		)
	},
})

export const example = {
	title: "Commands for what's focused",
	description: "Put the focused row's commands in one group and name it as `focusGroup`: the menu leads with them, even while searching.",
	order: 3,
}
