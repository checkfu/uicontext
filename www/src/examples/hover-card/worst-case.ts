import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Avatar } from "../../../../src/Avatar.ts"
import { HoverCard, hoverCardClosed, HoverCardState } from "../../../../src/HoverCard.ts"
import { sx } from "../../../../src/Sx.ts"
import { color, font, leading, space } from "../../../../src/tokens.stylex.ts"
import { bot, christopher, j, longEmail, xiuying } from "../_shared/worst-data.ts"

const styles = stylex.create({
	comment: { margin: 0, maxInlineSize: "34rem", fontSize: font.base, lineHeight: leading.prose, color: color.fg },
	card: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: space.md, rowGap: space.xs, alignItems: "center" },
	name: { fontWeight: 600, overflowWrap: "anywhere" },
	role: { fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	details: { gridColumnStart: "1", gridColumnEnd: "-1", display: "grid", gap: space.xxs, marginBlockStart: space.sm, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
})

// a long name, role and address, a one-letter name with nothing else, Chinese, an agent, and Arabic
const people: Readonly<Record<string, { readonly id: string; readonly name: string; readonly agent?: boolean; readonly role?: string; readonly details?: ReadonlyArray<string> }>> = {
	christopher: { ...christopher, role: "Principal Infrastructure Reliability Engineer · Platform Foundations", details: [longEmail, "23:59 in Pago Pago"] },
	j: { id: j.id, name: j.name },
	xiuying: { ...xiuying, role: "产品设计师 · 结账", details: ["上海 下午 4:42"] },
	relay: { id: bot.id, name: bot.name, agent: true, role: "Agent · answered 1,284 tickets this week" },
	noor: { id: "noor", name: "نور الهدى", role: "مديرة الهندسة", details: ["في اجتماع حتى الساعة ٣"] },
}

const Message = UiSchema.TaggedEnum({ ChangedPreview: { preview: HoverCardState } })

export const HoverCardWorstCase = Html.component({
	name: "HoverCardWorstCase",
	model: Schema.Struct({ preview: HoverCardState }),
	message: Message,
}).make({
	init: () => ({ preview: hoverCardClosed }),
	update: { ChangedPreview: ($, { preview }) => $.evolve({ preview }) },
	view: (h, model) =>
		HoverCard(h, {
			state: model.preview,
			onStateChange: (preview) => Message.ChangedPreview({ preview }),
			card: (id) => {
				const person = people[id] ?? { id, name: id }
				return h.div.attrs(sx(styles.card)).children(
					Avatar(h, { id: person.id, name: person.name, ...(person.agent === true ? { agent: true } : {}), size: "lg", decorative: true }),
					h.div.children(
						h.div.attrs(sx(styles.name)).children(person.name),
						person.role === undefined ? null : h.div.attrs(sx(styles.role)).children(person.role),
					),
					person.details === undefined ? null : h.div.attrs(sx(styles.details)).children(person.details.map((line) => h.span.key(line).children(line))),
				)
			},
			view: (link) =>
				h.p.attrs(sx(styles.comment)).children(
					link(h.a.attr("href", "#people/christopher"), "christopher").children(`@${christopher.name}`),
					" and ",
					link(h.a.attr("href", "#people/j"), "j").children("@J"),
					" disagree, so ",
					link(h.a.attr("href", "#people/xiuying"), "xiuying").children(`@${xiuying.name}`),
					" asked ",
					link(h.a.attr("href", "#people/relay"), "relay").children(`@${bot.name}`),
					" and ",
					h.span.attrs({ dir: "auto" }).children(link(h.a.attr("href", "#people/noor"), "noor").children("@نور الهدى")),
					" to decide.",
				),
		}),
})

export const example = { title: "Worst case", uses: "avatar" }
