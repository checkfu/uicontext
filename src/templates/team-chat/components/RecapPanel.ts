import { Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { CiteChip, CiteList } from "../../../Cite.ts"
import { QueryView } from "../../../QueryView.ts"
import { EmptyState } from "../../../States.ts"
import { SkeletonList } from "../../../Skeleton.ts"
import { Avatar } from "../../../Glyph.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../tokens.stylex.ts"
import { kitCitation, type Recap } from "../domain/Chat.ts"
import { GetRecap } from "../queries/GetRecap.ts"
import { ReloadChat } from "../queries/ReloadChat.ts"
import { ChatLive } from "../services/Chat.ts"
import { localeSource } from "../../../Locale.ts"

// The side panel where an agent summarizes: a channel ("Summarize"), a thread, or everything unread
// ("Catch up"). Each point names who said it and cites the message, so the reader can check it, and
// the sources are listed under the summary. It reads what's there when asked; Summarize again for a
// fresh one.

/** A message the summary cites, as the kit's citation chip shows it: numbered from 1. */
export { kitCitation }

const RecapPanelMessage = UiSchema.TaggedEnum({ ClickedRetry: {} })

const styles = stylex.create({
	panel: { display: "flex", flexDirection: "column", gap: space.lg, padding: space.lg, minWidth: 0 },
	summary: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	who: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	whoText: { display: "flex", flexDirection: "column", minWidth: 0 },
	title: { margin: 0, fontSize: font.base, fontWeight: `calc(${weight.semibold} + 50)`, overflowWrap: "anywhere" },
	scope: { margin: 0, fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums" },
	tag: {
		flexShrink: 0, marginInlineStart: "auto", paddingInline: space.xs, borderRadius: corner.tag, backgroundColor: color.selected,
		color: color.muted, fontSize: font.xs, fontWeight: weight.semibold, letterSpacing: "0.04em", textTransform: "uppercase",
	},
	group: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	heading: { margin: 0, fontSize: font.xs, fontWeight: weight.semibold, color: color.muted, textTransform: "uppercase", letterSpacing: "0.04em" },
	point: { display: "flex", gap: space.sm, alignItems: "baseline", fontSize: font.sm, lineHeight: 1.5, overflowWrap: "anywhere" },
	pointText: { flexGrow: 1, minWidth: 0 },
	sources: { display: "flex", flexDirection: "column", gap: space.sm, paddingBlockStart: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	note: { margin: 0, fontSize: font.xs, color: color.faint },
})

export const RecapPanelNoDeps = Html.component({
	name: "RecapPanel",
	props: Schema.Struct({
		/** the conversation to summarize, or null for everything unread */
		conversation: Schema.NullOr(Schema.String),
		/** a thread in it */
		parent: Schema.NullOr(Schema.String),
		/** when the reader asked: a new ask reads again */
		asked: Schema.String,
	}),
	model: Schema.Null,
	message: RecapPanelMessage,
	reads: { locale: localeSource },
	queries: { recap: { query: GetRecap, args: ({ props }) => ({ conversation: props.conversation, parent: props.parent, asked: props.asked }) } },
}).make({
	init: () => null,
	update: { ClickedRetry: ($) => $.run(ReloadChat.make()) },
	view: (h) => {
		const result = h.queries.recap
		if (AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "ConversationNotFound")) {
			return h.div.attrs(sx(styles.panel)).children(EmptyState(h, { title: "Couldn’t summarize this", hint: "The conversation may have been archived. Try again from the channel." }))
		}
		return h.div.attrs(sx(styles.panel)).children(QueryView(h, result, {
			label: "Dispatch is reading the messages",
			loading: () => SkeletonList(h, { label: "Dispatch is reading the messages", shape: "text", count: 5 }),
			copy: { Unreachable: "Couldn’t load the summary." },
			retry: RecapPanelMessage.ClickedRetry(),
			ready: (recap) => Summary(h, recap),
		}))
	},
})

const Summary = <M>(h: Html.H<M>, recap: Recap) => {
	const citations = recap.citations.map(kitCitation)
	const headings = [...new Set(recap.points.map((p) => p.heading))]
	return h.div.attrs({ "aria-live": "polite", ...sx(styles.summary) }).children(
		h.div.attrs(sx(styles.who)).children(
			Avatar(h, { id: "dispatch", name: "Dispatch", agent: true }, 28),
			h.div.attrs(sx(styles.whoText)).children(
				h.h3.attrs(sx(styles.title)).children(recap.title),
				recap.scope !== "" && h.p.attrs(sx(styles.scope)).children(recap.scope),
			),
			h.span.attrs(sx(styles.tag)).children("Agent"),
		),
		...headings.map((heading) => h.section.key(heading).attrs({ "aria-label": heading }).children(
			h.h4.attrs(sx(styles.heading)).children(heading),
			h.ul.attrs(sx(styles.group)).children(
				...recap.points.filter((p) => p.heading === heading).map((p, i) => h.li.key(`${heading}-${i}`).attrs(sx(styles.point)).children(
					h.span.attrs(sx(styles.pointText)).children(p.text),
					...p.cites.flatMap((n) => {
						const c = citations[n - 1]
						return c === undefined ? [] : [CiteChip(h, c)]
					}),
				)),
			),
		)),
		citations.length > 0 && h.div.attrs(sx(styles.sources)).children(
			h.h4.attrs(sx(styles.heading)).children("Sources"),
			CiteList(h, { citations }),
		),
		h.p.attrs(sx(styles.note)).children("Summaries can miss things. Open a source to check."),
	)
}

export const RecapPanel = RecapPanelNoDeps.pipe(Component.provide(GetRecap.layer.pipe(Layer.provide(ChatLive))))
