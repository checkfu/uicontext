import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Input } from "../../../../src/FormControls.ts"
import { Kbd } from "../../../../src/Kbd.ts"
import { pageKeys } from "../../../../src/PageKeys.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, space } from "../../../../src/tokens.stylex.ts"

// Keys that work from anywhere on the page. Typing in the field doesn't run them.

const styles = stylex.create({
	frame: { display: "grid", gap: space.lg, inlineSize: "min(100%, 24rem)" },
	list: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", rowGap: space.sm, margin: 0 },
	term: { fontSize: font.base, color: color.fg },
	keys: { margin: 0, display: "flex", gap: space.xs, alignItems: "center", fontSize: font.xs, color: color.faint },
	last: { margin: 0, fontSize: font.sm, color: color.muted },
})

const Place = Schema.Literals(["inbox", "sent"])
const Message = UiSchema.TaggedEnum({ PressedCompose: {}, PressedGoTo: { place: Place } })

const shortcuts = [
	{ action: "Write a message", keys: ["c"] },
	{ action: "Go to the inbox", keys: ["g", "i"] },
	{ action: "Go to sent", keys: ["g", "s"] },
]

export const MailShortcuts = Html.component({
	name: "MailShortcuts",
	model: Schema.Struct({ last: Schema.NullOr(Schema.String) }),
	message: Message,
}).make({
	init: () => ({ last: null }),
	subscriptions: () => [
		pageKeys("Mail", [
			{ key: "c", message: Message.PressedCompose() },
			{ keys: ["g", "i"], message: Message.PressedGoTo({ place: "inbox" }) },
			{ keys: ["g", "s"], message: Message.PressedGoTo({ place: "sent" }) },
		]),
	],
	update: {
		PressedCompose: ($) => $.evolve({ last: "Opened a new message" }),
		PressedGoTo: ($, { place }) => $.evolve({ last: place === "inbox" ? "Went to the inbox" : "Went to sent" }),
	},
	view: (h, { last }) =>
		h.div.attrs(sx(styles.frame)).children(
			h.dl.attrs(sx(styles.list)).children(
				shortcuts.flatMap((s) => [
					h.dt.key(`${s.action}:t`).attrs(sx(styles.term)).children(s.action),
					h.dd.key(`${s.action}:d`).attrs(sx(styles.keys)).children(
						...s.keys.flatMap((key, i) => (i === 0 ? [Kbd(h, key)] : ["then", Kbd(h, key)])),
					),
				]),
			),
			Input(h).attrs({ "aria-label": "Search mail", placeholder: "Type here: the keys stay letters" }),
			h.p.attrs({ role: "status", ...sx(styles.last) }).children(last ?? "Press a key above"),
		),
})

export const example = { title: "Keys from anywhere", uses: "kbd input" }
