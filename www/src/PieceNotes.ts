import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { keysOf, spokenKeys } from "../../src/Kbd.ts"
import { pieceOf } from "./pieces/all.ts"
import { prose, spans } from "./prose.ts"
import { sx, visuallyHidden } from "../../src/Sx.ts"
import { keys, scrollRegion, table } from "./table.ts"

// A component page's Keyboard and accessibility section, from the piece's record: a table of the
// keys it answers, then what screen reader and agent users meet.

const placeholder: Readonly<Record<string, readonly [string, string]>> = {
	letters: ["A–Z", "a letter"],
	digits: ["0–9", "a digit"],
}

const Combo = <M>(h: Html.H<M>, combo: string) => {
	const special = placeholder[combo]
	if (special !== undefined) return h.kbd.attrs(sx(keys.combo, keys.cap)).children(h.span.attrs({ "aria-hidden": "true" }).children(special[0]), h.span.attrs(sx(visuallyHidden)).children(special[1]))
	// written as on Windows and Linux; the note under the table gives the Mac's keys
	const caps = keysOf(combo, { mac: false })
	const cap = (text: string) => h.kbd.attrs({ "aria-hidden": "true", ...sx(keys.cap) }).children(text)
	return h.kbd.attrs({ dir: "ltr", ...sx(keys.combo) }).children(
		...caps.flatMap((key, i) => (i === 0 ? [cap(key.cap)] : [h.span.attrs({ "aria-hidden": "true" }).children("+"), cap(key.cap)])),
		h.span.attrs(sx(visuallyHidden)).children(spokenKeys(combo, { mac: false })),
	)
}

export const PieceNotes = Html.component({
	name: "PieceNotes",
	props: Schema.Struct({ slug: Schema.String }),
	model: Schema.Struct({}),
	message: Schema.Never,
}).make({
	init: () => ({}),
	update: ({ model }) => model,
	view: (h) => {
		const piece = pieceOf(h.props.slug)
		const rows = piece?.keyboard ?? []
		const notes = piece?.accessibility ?? []
		const mod = rows.some((row) => row.keys.some((k) => /(^|\+)(mod|alt)\+/u.test(k)))
		return h.div.children(
			rows.length > 0 && h.div.attrs({ id: "keyboard" }).children(
				h.div.attrs(scrollRegion("Keyboard")).children(
					h.table.attrs(sx(table.root, table.keyboard)).children(
						h.thead.attrs(sx(table.head)).children(h.tr.children(h.th.attrs({ scope: "col", ...sx(table.th) }).children("Keys"), h.th.attrs({ scope: "col", ...sx(table.th) }).children("Does"))),
						h.tbody.children(rows.map((row) =>
							h.tr.key(`${row.keys.join(" ")}:${row.does}`).attrs(sx(table.row)).children(
								h.td.attrs(sx(table.td, table.keys)).children(...row.keys.flatMap((combo, i) => (i === 0 ? [Combo(h, combo)] : [" ", Combo(h, combo)]))),
								h.td.attrs(sx(table.td)).children(row.does),
							))),
					),
				),
				mod && h.p.attrs(sx(keys.note)).children("On a Mac, Ctrl is ⌘ and Alt is ⌥. Left and Right trade places in right-to-left text."),
			),
			notes.length > 0 && h.ul.attrs(sx(prose.list)).children(notes.map((note) => h.li.key(note).attrs(sx(prose.listItem)).children(spans(h, note)))),
		)
	},
})
