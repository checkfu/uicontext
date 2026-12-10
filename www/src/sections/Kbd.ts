import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Kbd } from "../../../src/Kbd.ts"
import { sx } from "../../../src/Sx.ts"
import { color, corner, font, leading, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

const styles = stylex.create({
	list: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto",
		alignItems: "center",
		maxInlineSize: 420,
		margin: 0,
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
	},
	term: { paddingBlock: space.sm, fontSize: font.base, color: color.fg },
	keys: { margin: 0, display: "flex", justifyContent: "flex-end", gap: space.xs, alignItems: "center" },
	then: { fontSize: font.xs, color: color.faint },
	sentence: { margin: 0, fontSize: font.base, color: color.muted, lineHeight: leading.prose },
})

const shortcuts = [
	{ label: "Open the command menu", keys: "mod+k" },
	{ label: "Create an issue", keys: "c" },
	{ label: "Search", keys: "/" },
	{ label: "Toggle the sidebar", keys: "mod+." },
	{ label: "Send a message", keys: "mod+enter" },
	{ label: "Move between rows", keys: ["up", "down"] },
] as const

export const KbdSection = Html.component({ name: "KbdSection", model: Schema.Struct({}), message: Schema.Never }).make({
	init: () => ({}),
	update: ($) => $.model,
	view: (h) =>
		Section(h, {
			title: "Kbd",
			children: [
				h.dl.attrs(sx(styles.list)).children(
					...shortcuts.flatMap((shortcut) => [
						h.dt.key(`${shortcut.label}-term`).attrs(sx(styles.term)).children(shortcut.label),
						h.dd.key(`${shortcut.label}-keys`).attrs(sx(styles.keys)).children(
							typeof shortcut.keys === "string"
								? Kbd(h, shortcut.keys)
								: shortcut.keys.map((key) => Kbd(h, key)),
						),
					]),
					h.dt.key("sequence-term").attrs(sx(styles.term)).children("Go to settings"),
					h.dd.key("sequence-keys").attrs(sx(styles.keys)).children(
						Kbd(h, "g"),
						h.span.attrs(sx(styles.then)).children("then"),
						Kbd(h, "s"),
					),
				),
				h.div.attrs(sx(gallery.row)).children(
					Kbd(h, "⌘⇧P"),
					Kbd(h, "mod+shift+p", { mac: false }),
					Kbd(h, "esc"),
					Kbd(h, "mod+k", { size: "sm" }),
					Kbd(h, ["alt", "left"]),
				),
				h.p.attrs(sx(styles.sentence)).children("Press ", Kbd(h, "mod+k", { size: "sm" }), " to search, or ", Kbd(h, "?", { size: "sm" }), " to see every shortcut."),
			],
		}),
})
