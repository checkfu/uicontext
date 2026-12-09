import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Prose, ProseLine, proseWords } from "../../../../native/Prose.ts"
import { Icon } from "../../../../native/Icon.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { type AskTurn, askStarters, everywhere } from "../../domain/Brain.ts"
import { GetChat } from "../../queries/GetChat.ts"
import { DocWorkspaceRoute, pageRoute } from "../../routes.ts"

import { AskQuestion, ClearChat } from "../../writes.ts"
import { formatCount } from "../../../../domain/Format.ts"

// Ask on a phone: a question to the whole workspace, answered from its pages with numbered sources.
// A source opens its page at the cited block; a follow-up asks it next. New chat starts over.

const AskMessage = UiSchema.TaggedEnum({
	ChangedQuestion: { text: Schema.String },
	PressedAsk: {},
	PressedFollowUp: { question: Schema.String },
	Answered: {},
	PressedSource: { page: Schema.String, block: Schema.NullOr(Schema.String) },
	PressedNewChat: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl, gap: t.space.xl },
	turn: { gap: t.space.md },
	question: { alignSelf: "flex-end", maxWidth: "85%", paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.selected },
	questionText: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	missing: { ...t.type.body, fontSize: t.font.lg, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted },
	source: { flexDirection: "row", gap: t.space.md, padding: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	sourcePressed: { backgroundColor: t.color.hover },
	n: { ...t.type.meta, color: t.color.accent, fontWeight: t.weight.semibold, minWidth: 16 },
	sourceText: { flex: 1, minWidth: 0, gap: 2 },
	sourceTitle: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	quote: { ...t.type.meta, color: t.color.muted },
	follow: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	bar: { flexDirection: "row", alignItems: "flex-end", gap: t.space.sm, padding: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	field: { flex: 1 },
	loading: { padding: t.space.xl, gap: t.space.lg },
	empty: { flexGrow: 1, justifyContent: "center", padding: t.space.xl, gap: t.space.lg },
	starters: { borderRadius: t.corner.card, backgroundColor: t.color.panel, overflow: "hidden" },
	starter: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	starterText: { ...t.type.body, flex: 1, color: t.color.fg },
} as const))

export const AskScreen = Native.component({
	name: "AskScreen",
	/** a question search handed over, asked as the screen opens */
	props: Schema.Struct({ question: Schema.NullOr(Schema.String) }),
	model: Schema.Struct({ question: Schema.String, asking: Schema.Boolean }),
	message: AskMessage,
	reads: { theme: themeSource },
	queries: { chat: { query: GetChat, args: () => ({}) } },
}).make({
	init: ($) => {
		const question = $.props.question?.trim() ?? ""
		return question === ""
			? $.set({ question: "", asking: false })
			: $.set({ question: "", asking: true }).run(AskQuestion.make({ question, scope: everywhere }).pipe(Command.map(() => AskMessage.Answered())))
	},
	update: {
		ChangedQuestion: ($, { text }) => $.evolve({ question: text }),
		PressedAsk: ($) => {
			const question = $.model.question.trim()
			if (question === "" || $.model.asking) return $.model
			return $.evolve({ question: "", asking: true }).run(AskQuestion.make({ question, scope: everywhere }).pipe(Command.map(() => AskMessage.Answered())))
		},
		PressedFollowUp: ($, { question }) =>
			$.model.asking ? $.model : $.evolve({ asking: true }).run(AskQuestion.make({ question, scope: everywhere }).pipe(Command.map(() => AskMessage.Answered()))),
		Answered: ($) => $.evolve({ asking: false }),
		PressedSource: ($, { page, block }) => $.run(Router.push(DocWorkspaceRoute, pageRoute(page, block)).pipe(Command.asNoop)),
		PressedNewChat: ($) => $.run(ClearChat.make()),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const chat = h.queries.chat
		const turns = AsyncResult.getOrElse(chat, () => [])

		const turn = (t: AskTurn, last: boolean) =>
			h.view.key(t.id).style(s.turn).children(
				h.view.style(s.question).children(h.text.style(s.questionText).children(t.question)),
				// an answer is Markdown, as on the web: code, lists and emphasis draw as such
				t.found
					? h.view.prop("accessibilityLiveRegion", last ? "polite" : "none").children(Prose(h, { key: `answer:${t.id}`, props: { text: t.answer, size: "reading" } }))
					: h.text.style(s.missing).prop("accessibilityLiveRegion", last ? "polite" : "none").children(t.answer),
				t.sources.length > 0 && h.text.style(s.meta).children(`${formatCount(t.sources.length, "source")} from ${formatCount(t.searched, "page")}`),
				...t.sources.map((src) =>
					Pressable(h, { onPress: AskMessage.PressedSource({ page: src.page, block: src.block }), props: { ...pressFeedback(s.sourcePressed) } })
						.key(`${t.id}-${src.n}`)
						.style(s.source)
						.prop("role", "link")
						.prop("accessibilityLabel", `Source ${src.n}: ${src.title}. ${proseWords(src.quote)}`)
						.children(
							h.text.style(s.n).children(String(src.n)),
							h.view.style(s.sourceText).children(
								h.text.style(s.sourceTitle).prop("numberOfLines", 1).children(`${src.icon === undefined ? "" : `${src.icon} `}${src.title}`),
								ProseLine(h, src.quote, { style: s.quote, lines: 2 }),
							),
						)),
				last && t.followUps.length > 0 && h.view.style(s.follow).children(
					...t.followUps.map((q) => h.view.key(q).children(Chip(h, { label: q, onPress: AskMessage.PressedFollowUp({ question: q }) }))),
				),
			)

		return h.view.style(s.screen).children(
			AsyncResult.isInitial(chat)
				? h.view.style(s.loading).children(Skeleton(h, { lines: 3 }))
				: turns.length === 0 && !model.asking
					? h.scroll.style(s.screen).contentContainerStyle(s.empty).keyboardShouldPersistTaps("handled").children(
						EmptyState(h, { title: "Ask the workspace", hint: "Answers come from your pages, with the sources they used.", headingLevel: 2 }),
						// questions to start with, one tap each
						h.view.style(s.starters).children(...askStarters.map((q) =>
							Pressable(h, { onPress: AskMessage.PressedFollowUp({ question: q.question }), props: { ...pressFeedback(s.sourcePressed) } })
								.key(q.question)
								.style(s.starter)
								.prop("role", "button")
								.prop("accessibilityLabel", q.question)
								.children(Icon(h, q.icon, { size: 16, color: theme.color.muted }), h.text.style(s.starterText).children(q.question)))),
					)
					: h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
						turns.length > 0 && Button(h, { label: "New chat", size: "sm", emphasis: "ghost", icon: Icon(h, "plus", 14), onPress: AskMessage.PressedNewChat() }),
						...turns.map((t, i) => turn(t, i === turns.length - 1)),
						model.asking && h.view.style(s.turn).children(Skeleton(h, { lines: 3 })),
					),
			h.view.style(s.bar).children(
				h.view.style(s.field).children(TextField(h, {
					label: "Question",
					value: model.question,
					placeholder: "How many vacation days do we get?",
					onChange: (text) => AskMessage.ChangedQuestion({ text }),
					onSubmit: AskMessage.PressedAsk(),
					returnKey: "send",
					testID: "ask-field",
				})),
				Button(h, { label: "Ask", tone: "primary", iconOnly: true, icon: Icon(h, "send", { size: 16, color: theme.color.accentFg }), busy: model.asking, onPress: AskMessage.PressedAsk(), testID: "ask-send" }),
			),
		)
	},
})
