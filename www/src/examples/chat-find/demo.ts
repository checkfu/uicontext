import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { FIND_ATTR, FindBar, FindHighlights, findMatches, newestMatch, stepMatch } from "../../../../src/ChatFind.ts"
import { buttonStyle } from "../../../../src/Button.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, corner, font, space, stroke } from "../../../../src/tokens.stylex.ts"

export const example = {
	title: "Find in a chat",
	description: "Type to mark every match; the newest comes into view. Enter goes to the previous one, Shift+Enter to the next, Escape closes.",
}

const parts = [
	{ id: "m1", text: "Page the invoices table, 25 at a time, and keep sorting working." },
	{ id: "m2", text: "I'll slice the sorted rows into pages of 25 and add the Pagination control under the table." },
	{ id: "m3", text: "Sorting now resets to page 1. Should paging remember the sort when you come back?" },
	{ id: "m4", text: "Yes: keep the page and the sort in the address, so a link opens the same rows." },
	{ id: "m5", text: "Done. The page and sort live in the address; the tests cover sorting on page 3." },
]

const Message = UiSchema.TaggedEnum({ Edited: { query: Schema.String }, Stepped: { by: Schema.Literals([1, -1]) }, Closed: {}, Opened: {} })

const styles = stylex.create({
	frame: { display: "grid", inlineSize: "min(100%, 34rem)", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, overflow: "hidden", backgroundColor: color.app },
	chat: { display: "grid", gap: space.md, padding: space.lg, blockSize: 260, overflowY: "auto", overscrollBehavior: "contain", fontSize: font.sm },
	open: { justifySelf: "end", margin: space.sm },
})

export const ChatFindDemo = Html.component({
	name: "ChatFindDemo",
	model: Schema.Struct({ open: Schema.Boolean, query: Schema.String, index: Schema.Number, token: Schema.Number }),
	message: Message,
}).make({
	init: () => ({ open: true, query: "sort", index: newestMatch(findMatches(parts, "sort").length), token: 0 }),
	update: {
		Edited: ($, { query }) => $.evolve({ query, index: newestMatch(findMatches(parts, query).length), token: (n) => n + 1 }),
		Stepped: ($, { by }) => $.evolve({ index: stepMatch($.model.index, by, findMatches(parts, $.model.query).length), token: (n) => n + 1 }),
		Closed: ($) => $.evolve({ open: false, query: "" }),
		Opened: ($) => $.evolve({ open: true }),
	},
	view: (h, model) => {
		const matches = findMatches(parts, model.query)
		const shown = matches[model.index]
		return h.div.attrs(sx(styles.frame)).children(
			model.open
				? FindBar(h, { query: model.query, index: model.index, total: matches.length, edited: (query) => Message.Edited({ query }), stepped: (by) => Message.Stepped({ by }), closed: () => Message.Closed() })
				: h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "outline", style: styles.open })) }).on("click", Message.Opened()).children("Find"),
			h.div.attrs(sx(styles.chat)).onMount(FindHighlights({ query: model.open ? model.query : "", part: shown?.part ?? "", nth: shown?.nth ?? 0, token: model.token })).children(
				parts.map((p) => h.div.key(p.id).attrs({ [FIND_ATTR]: p.id }).children(p.text)),
			),
		)
	},
})
