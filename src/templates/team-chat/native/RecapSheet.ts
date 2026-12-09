import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Avatar } from "../../../native/Avatar.ts"
import { Badge } from "../../../native/Badge.ts"
import { Button } from "../../../native/Button.ts"
import { CitedText, SourceList } from "../../../native/Cite.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { Sheet } from "../../../native/Sheet.ts"
import { themed, themeOf, themeSource } from "../../../native/Theme.ts"
import { kitCitation, type Recap } from "../domain/Chat.ts"
import { GetRecap } from "../queries/GetRecap.ts"
import { ReloadChat } from "../queries/ReloadChat.ts"
import { Loaded } from "./Loaded.ts"

// A summary on a phone, in a sheet: a channel's, a thread's, or everything unread ("Catch up"). The
// same points as the browser's side panel, grouped under what was decided, asked and left to do, each
// citing its message by a number a finger opens; the sources follow in full. It reads what's there
// when asked: Summarize again for a fresh one.
//
//   RecapSheet(h, { key: "recap", props: { open, conversation, parent, asked },
//     onEmit: { RequestedClose, RequestedAgain, OpenedSource: ({ href }) => ... } })

export const RecapSheetMessage = UiSchema.TaggedEnum({ PressedRetry: {}, PressedClose: {}, PressedAgain: {}, PressedSource: { href: Schema.String } })

export const RecapSheetEvents = UiSchema.TaggedEnum({
	RequestedClose: {},
	/** read again, for what's been said since */
	RequestedAgain: {},
	/** a cited message, by its link */
	OpenedSource: { href: Schema.String },
})

const styles = themed((t) => ({
	body: { gap: t.space.lg, paddingBottom: t.space.lg },
	who: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	whoText: { flex: 1, minWidth: 0, gap: 2 },
	title: { ...t.type.cardTitle, color: t.color.fg },
	scope: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	group: { gap: t.space.sm },
	heading: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted, textTransform: "uppercase", letterSpacing: 0.4 },
	point: { flexDirection: "row", gap: t.space.sm },
	bullet: { ...t.type.body, color: t.color.faint },
	pointText: { flex: 1, minWidth: 0 },
	sources: { gap: t.space.xs, paddingTop: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	note: { ...t.type.meta, color: t.color.faint },
	actions: { flexDirection: "row", justifyContent: "flex-end", gap: t.space.sm },
} as const))

export const RecapSheet = Native.component({
	name: "RecapSheet",
	props: Schema.Struct({
		open: Schema.Boolean,
		/** the conversation to summarize, or null for everything unread */
		conversation: Schema.NullOr(Schema.String),
		/** a thread in it */
		parent: Schema.NullOr(Schema.String),
		/** when the reader asked: a new ask reads again */
		asked: Schema.String,
	}),
	model: Schema.Null,
	message: RecapSheetMessage,
	events: RecapSheetEvents,
	reads: { theme: themeSource },
	queries: { recap: { query: GetRecap, args: ({ props }) => ({ conversation: props.conversation, parent: props.parent, asked: props.asked }) } },
}).make({
	init: () => null,
	update: {
		PressedRetry: ($) => $.run(ReloadChat.make()),
		PressedClose: ($) => $.emit(RecapSheetEvents.RequestedClose()),
		PressedAgain: ($) => $.emit(RecapSheetEvents.RequestedAgain()),
		PressedSource: ($, { href }) => $.emit(RecapSheetEvents.OpenedSource({ href })),
	},
	view: (h) => {
		const s = styles(themeOf(h))
		const { conversation, parent } = h.props
		const title = conversation === null ? "Catch up" : parent !== null ? "Thread summary" : "Summary"
		const result = h.queries.recap
		const gone = AsyncResult.isFailure(result) && Option.exists(AsyncResult.error(result), (e) => e._tag === "ConversationNotFound")
		const summary = (recap: Recap) => {
			const citations = recap.citations.map(kitCitation)
			const hrefOf = (id: string) => recap.citations.find((c) => c.message === id)?.href ?? ""
			const open = (id: string) => RecapSheetMessage.PressedSource({ href: hrefOf(id) })
			const headings = [...new Set(recap.points.map((p) => p.heading))]
			return h.view.style(s.body).prop("testID", "recap").children(
				h.view.style(s.who).children(
					Avatar(h, { id: "dispatch", name: "Dispatch", agent: true, size: "sm", decorative: true }),
					h.view.style(s.whoText).children(
						h.text.style(s.title).prop("role", "heading").children(recap.title),
						recap.scope !== "" && h.text.style(s.scope).children(recap.scope),
					),
					Badge(h, { label: "Agent", size: "sm" }),
				),
				...headings.map((heading) => h.view.key(heading).style(s.group).prop("accessibilityLabel", heading).children(
					h.text.style(s.heading).prop("role", "heading").children(heading),
					...recap.points.filter((p) => p.heading === heading).map((p, i) => h.view.key(`${heading}-${i}`).style(s.point).children(
						h.text.style(s.bullet).prop("importantForAccessibility", "no").children("•"),
						h.view.style(s.pointText).children(CitedText(h, {
							text: [p.text, ...p.cites.filter((n) => citations[n - 1] !== undefined).map((n) => `[${n}]`)].join(" "),
							citations,
							onOpen: open,
						})),
					)),
				)),
				citations.length > 0 && h.view.style(s.sources).children(
					h.text.style(s.heading).prop("role", "heading").children("Sources"),
					SourceList(h, { citations, onOpen: open }),
				),
				h.text.style(s.note).children("Summaries can miss things. Open a source to check."),
			)
		}
		// a closed sheet draws nothing; the view holds its place
		return h.view.children(Sheet(h, {
			open: h.props.open,
			title,
			titleHidden: AsyncResult.isSuccess(result),
			onOpenChange: (open) => (open ? undefined : RecapSheetMessage.PressedClose()),
			children: gone
				? EmptyState(h, { title: "Couldn't summarize this", hint: "The conversation may have been archived. Try again from the channel." })
				: Loaded(h, result, { label: "Dispatch is reading the messages", failed: "Couldn't load the summary.", retry: RecapSheetMessage.PressedRetry(), ready: summary }),
			footer: h.view.style(s.actions).children(
				Button(h, { label: "Summarize again", emphasis: "ghost", disabled: !AsyncResult.isSuccess(result), onPress: RecapSheetMessage.PressedAgain(), testID: "recap-again" }),
				Button(h, { label: "Done", tone: "primary", onPress: RecapSheetMessage.PressedClose() }),
			),
		}))
	},
})
