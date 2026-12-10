import { KeyboardAvoidingView } from "@effect/ui-native/kit/KeyboardAvoidingView"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { VirtualList } from "@effect/ui-native/kit/VirtualList"
import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import {
	actionOf,
	type ConversationMessage,
	ConversationViewEvents,
	ConversationViewProps,
	type Grouped,
	groupMessages,
	messageOf,
	thoughtFor,
} from "../Conversation.core.ts"
import { feedbackReasons } from "../domain/Chat.ts"
import { formatTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { conversationLabels } from "../locale/en/conversation.ts"
import { streamLabels } from "../locale/en/stream.ts"
import { themeSource } from "../theme/key.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { Bubble } from "./Messaging.ts"
import { Prose } from "./Prose.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback, holdDelay } from "./Theme.ts"

export { ConversationViewEvents, ConversationViewProps } from "../Conversation.core.ts"

const { t } = labels(conversationLabels)
const stream = labels(streamLabels).t

// A conversation on a phone: the same messages, actions and requests as the browser's ConversationView,
// from ../Conversation.core.ts. Messages sit in a virtual list that opens at the newest and follows new
// ones. The reader's own are bubbles on the end side; everyone else's open with a name line, which a run
// from one actor shares. A long press opens a message's actions as a sheet; Edit opens the reader's own
// message in place, rating a reply down asks what went wrong. `ChatScreen` pins a composer under it,
// above the keyboard.
//
//   ChatScreen(h, {
//     thread: ConversationView(h, { props: { messages, me: me.id }, onEmit: { RequestedAction: (a) => ... } }),
//     composer: Composer(h, { props: { label: "Message" }, onEmit: { RequestedSend: (s) => ... } }) })

const ConversationViewMessage = UiSchema.TaggedEnum({
	LongPressed: { message: Schema.String },
	ClosedSheet: {},
	PickedAction: { message: Schema.String, action: Schema.String },
	PickedChoice: { message: Schema.String, action: Schema.String, choice: Schema.NullOr(Schema.String) },
	ChangedEditDraft: { draft: Schema.String },
	SubmittedEdit: {},
	CancelledEdit: {},
	ToggledFeedbackReason: { reason: Schema.String },
	ChangedFeedbackComment: { comment: Schema.String },
	SubmittedFeedback: {},
	ClosedFeedback: {},
	PressedBranch: { message: Schema.String, direction: Schema.Literals(["previous", "next"]) },
	PressedArtifact: { message: Schema.String, artifact: Schema.String },
	PressedSources: { message: Schema.String },
	/** a `[n]` in a reply was pressed: the source it names */
	PressedCitation: { message: Schema.String, citation: Schema.String },
})

const ConversationViewModel = Schema.Struct({
	/** the message whose actions sheet is open */
	sheet: Schema.NullOr(Schema.String),
	/** the action whose choices (another model) show in the sheet */
	choosing: Schema.NullOr(Schema.Struct({ message: Schema.String, action: Schema.String })),
	/** the reader's own message being edited in place, with the text so far */
	editing: Schema.NullOr(Schema.Struct({ id: Schema.String, draft: Schema.String })),
	/** the reply rated down whose "What went wrong?" is open */
	feedback: Schema.NullOr(Schema.Struct({ id: Schema.String, reasons: Schema.Array(Schema.String), comment: Schema.String })),
})

const styles = themed((t) => ({
	list: { flex: 1 },
	// a tablet keeps the messages to a reading measure, centered
	listBody: { paddingVertical: t.space.lg, paddingHorizontal: t.space.lg, width: "100%", maxWidth: t.density.prose + t.space.lg * 2, alignSelf: "center" },
	row: { paddingTop: t.space.xxs },
	rowFirst: { paddingTop: t.space.lg },
	mine: { alignItems: "flex-end", gap: t.space.xxs },
	// the row's width, so a long bubble's share of it is measured against the row and it still ends at the end
	mineHold: { alignSelf: "stretch", alignItems: "flex-end" },
	theirs: { flexDirection: "row", gap: t.space.md },
	gutter: { width: 28 },
	main: { flex: 1, minWidth: 0, gap: t.space.xs },
	head: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: t.space.sm },
	name: { ...t.type.control, fontSize: t.font.base, fontWeight: t.weight.semibold, color: t.color.fg },
	agentName: { color: t.color.agent },
	meta: { ...t.type.meta, color: t.color.faint },
	thinking: { ...t.type.body, color: t.color.muted, fontStyle: "italic" },
	steps: { gap: t.space.xxs },
	step: { ...t.type.meta, color: t.color.muted },
	stepFailed: { color: t.color.danger },
	end: { ...t.type.meta, color: t.color.danger },
	endStopped: { color: t.color.muted },
	tools: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs },
	card: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		padding: t.space.md,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.control,
		backgroundColor: t.color.panel,
	},
	cardPressed: { backgroundColor: t.color.hover },
	cardTitle: { ...t.type.control, fontSize: t.font.base, color: t.color.fg, flexShrink: 1 },
	cardDetail: { ...t.type.meta, color: t.color.muted },
	file: { ...t.type.meta, color: t.color.muted },
	pager: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	pagerText: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	field: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		maxHeight: 200,
		minWidth: "80%",
		paddingHorizontal: t.space.lg,
		paddingVertical: t.space.sm,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
		textAlignVertical: "top",
	},
	row2: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	feedback: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	feedbackTitle: { ...t.type.control, fontSize: t.font.base, color: t.color.fg },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control },
	optionPressed: { backgroundColor: t.color.hover },
	optionText: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1 },
	danger: { color: t.color.danger },
	options: { marginHorizontal: -t.space.md },
	screen: { flex: 1 },
	composer: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, paddingHorizontal: t.space.md, paddingVertical: t.space.sm },
} as const))

export const ConversationView = Native.component({
	name: "ConversationView",
	props: ConversationViewProps,
	model: ConversationViewModel,
	message: ConversationViewMessage,
	events: ConversationViewEvents,
	reads: { locale: localeSource, theme: themeSource },
}).make({
	init: () => ({ sheet: null, choosing: null, editing: null, feedback: null }),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const ask = (body: Parameters<typeof ConversationViewEvents.RequestedAction>[0]) => ConversationViewEvents.RequestedAction(body)
		return ConversationViewMessage.match(message, {
			LongPressed: ({ message: id }) => ((messageOf(props, id)?.actions ?? []).length === 0 ? $.model : $.evolve({ sheet: id, choosing: null })),
			ClosedSheet: () => $.evolve({ sheet: null, choosing: null }),
			PickedAction: ({ message: id, action }) => {
				const found = messageOf(props, id)
				const picked = actionOf(props, id, action)
				if (found === undefined || picked === undefined) return $.evolve({ sheet: null })
				if ((picked.choices ?? []).length > 0 && model.choosing === null) return $.evolve({ sheet: id, choosing: { message: id, action } })
				const closed = $.evolve({ sheet: null, choosing: null })
				// rating a reply down asks what went wrong, in place; the rating itself counts at once
				if (action === "bad" && found.feedback !== "bad") return closed.evolve({ feedback: { id, reasons: [], comment: "" } }).emit(ask({ message: id, action }))
				if ((action === "good" || action === "bad") && model.feedback?.id === id) return closed.evolve({ feedback: null }).emit(ask({ message: id, action }))
				if (action === "edit" && found.actor.id === props.me) return closed.evolve({ editing: { id, draft: found.body } })
				return closed.emit(ask({ message: id, action }))
			},
			PickedChoice: ({ message: id, action, choice }) => {
				const closed = $.evolve({ sheet: null, choosing: null })
				const picked = actionOf(props, id, action)
				if (picked === undefined) return closed
				if (choice === null) return closed.emit(ask({ message: id, action }))
				return picked.choices?.some((c) => c.id === choice) === true ? closed.emit(ask({ message: id, action, choice })) : closed
			},
			ChangedEditDraft: ({ draft }) => (model.editing === null ? $.model : $.evolve({ editing: { id: model.editing.id, draft } })),
			SubmittedEdit: () => {
				const editing = model.editing
				if (editing === null) return $.model
				const found = messageOf(props, editing.id)
				const body = editing.draft.trim()
				if (found === undefined || body === "") return $.model
				// an unchanged message closes the field without asking the app for anything
				return body === found.body.trim() ? $.evolve({ editing: null }) : $.evolve({ editing: null }).emit(ask({ message: editing.id, action: "edit", body }))
			},
			CancelledEdit: () => $.evolve({ editing: null }),
			ToggledFeedbackReason: ({ reason }) => {
				const feedback = model.feedback
				if (feedback === null) return $.model
				const reasons = feedback.reasons.includes(reason) ? feedback.reasons.filter((r) => r !== reason) : [...feedback.reasons, reason]
				return $.evolve({ feedback: { ...feedback, reasons } })
			},
			ChangedFeedbackComment: ({ comment }) => (model.feedback === null ? $.model : $.evolve({ feedback: { ...model.feedback, comment } })),
			SubmittedFeedback: () => {
				const feedback = model.feedback
				if (feedback === null || (feedback.reasons.length === 0 && feedback.comment.trim() === "")) return $.model
				const comment = feedback.comment.trim()
				return $.evolve({ feedback: null }).emit(
					ask({ message: feedback.id, action: "feedback", reasons: feedback.reasons, ...(comment === "" ? {} : { body: comment }) }),
				)
			},
			ClosedFeedback: () => $.evolve({ feedback: null }),
			PressedBranch: ({ message: id, direction }) => {
				const branch = messageOf(props, id)?.branch
				if (branch === undefined || (direction === "previous" ? branch.index <= 1 : branch.index >= branch.count)) return $.model
				return $.emit(ask({ message: id, action: `${direction}-branch` }))
			},
			PressedArtifact: ({ message: id, artifact }) =>
				messageOf(props, id)?.artifacts?.some((a) => a.id === artifact) === true ? $.emit(ask({ message: id, action: "open-artifact", choice: artifact })) : $.model,
			PressedSources: ({ message: id }) =>
				(messageOf(props, id)?.citations ?? []).length > 0 ? $.emit(ask({ message: id, action: "sources" })) : $.model,
			PressedCitation: ({ message: id, citation }) =>
				messageOf(props, id)?.citations?.some((c) => c.id === citation && c.unavailable !== true) === true ? $.emit(ask({ message: id, action: "open-citation", choice: citation })) : $.model,
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const format = { locale: props.locale ?? localeRead(h)?.locale, timeZone: props.timeZone ?? localeRead(h)?.timeZone }
		const grouped = groupMessages(props.messages)
		const last = props.messages.at(-1)

		const pager = (m: ConversationMessage) => {
			const branch = m.branch
			if (branch === undefined || branch.count < 2) return null
			const index = Math.min(Math.max(1, Math.round(branch.index)), branch.count)
			return h.view.style(s.pager).children(
				Button(h, { label: t(h, "conversation.previousVersion"), icon: Icon(h, "back", { size: 14, color: theme.color.muted }), iconOnly: true, size: "sm", emphasis: "ghost", disabled: index <= 1, onPress: ConversationViewMessage.PressedBranch({ message: m.id, direction: "previous" }) }),
				h.text.style(s.pagerText).prop("accessibilityLabel", t(h, "conversation.versionNOfCount", { n: index, count: branch.count })).children(`${index} / ${branch.count}`),
				Button(h, { label: t(h, "conversation.nextVersion"), icon: Icon(h, "forward", { size: 14, color: theme.color.muted }), iconOnly: true, size: "sm", emphasis: "ghost", disabled: index >= branch.count, onPress: ConversationViewMessage.PressedBranch({ message: m.id, direction: "next" }) }),
			)
		}

		const editor = (draft: string, before: string) =>
			h.view.style({ ...s.main, alignItems: "flex-end", flex: undefined, alignSelf: "stretch" }).children(
				h.input
					.style(s.field)
					.value(draft)
					.prop("multiline", true)
					.prop("autoFocus", true)
					.prop("accessibilityLabel", t(h, "conversation.editYourMessage"))
					.prop("testID", "conversation-edit")
					.on("input", ({ value }) => ConversationViewMessage.ChangedEditDraft({ draft: value })),
				h.view.style(s.row2).children(
					Button(h, { label: t(h, "conversation.cancel"), size: "sm", emphasis: "ghost", onPress: ConversationViewMessage.CancelledEdit() }),
					Button(h, { label: t(h, "conversation.save"), size: "sm", tone: "primary", disabled: draft.trim() === "" || draft.trim() === before.trim(), onPress: ConversationViewMessage.SubmittedEdit() }),
				),
			)

		const feedbackForm = (feedback: NonNullable<typeof model.feedback>) =>
			h.view.style(s.feedback).prop("accessibilityLabel", t(h, "conversation.feedbackOnThisReply")).children(
				h.text.style(s.feedbackTitle).prop("role", "heading").children(t(h, "conversation.whatWentWrong")),
				h.view.style(s.row2).prop("role", "group").prop("accessibilityLabel", t(h, "conversation.reasons")).children(
					...feedbackReasons.map((reason) => {
						const on = feedback.reasons.includes(reason.id)
						return Button(h, { label: reason.label, size: "sm", emphasis: on ? "solid" : "outline", onPress: ConversationViewMessage.ToggledFeedbackReason({ reason: reason.id }) }).key(reason.id)
					}),
				),
				h.input
					.style({ ...s.field, minWidth: undefined })
					.value(feedback.comment)
					.placeholder(t(h, "conversation.tellUsMoreOptional"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("multiline", true)
					.prop("accessibilityLabel", t(h, "conversation.tellUsMore"))
					.on("input", ({ value }) => ConversationViewMessage.ChangedFeedbackComment({ comment: value })),
				h.view.style(s.row2).children(
					Button(h, { label: t(h, "conversation.skip"), size: "sm", emphasis: "ghost", onPress: ConversationViewMessage.ClosedFeedback() }),
					Button(h, {
						label: t(h, "conversation.sendFeedback"),
						size: "sm",
						tone: "primary",
						disabled: feedback.reasons.length === 0 && feedback.comment.trim() === "",
						onPress: ConversationViewMessage.SubmittedFeedback(),
					}),
				),
			)

		/** an AI chat's newest reply keeps its actions under it */
		const actionsBelow = (m: ConversationMessage) =>
			props.actionsBelow === true &&
			m.actor.id !== props.me &&
			m.id === last?.id &&
			m.streaming !== true &&
			(m.actions ?? []).length > 0 &&
			h.view.style(s.tools).children(
				...(m.actions ?? []).map((a) =>
					Button(h, {
						label: a.label,
						size: "sm",
						emphasis: a.pressed === true ? "solid" : "ghost",
						onPress: ConversationViewMessage.PickedAction({ message: m.id, action: a.id }),
						testID: `action-${m.id}-${a.id}`,
					}, a.pressed === true ? { selected: true } : undefined).key(a.id),
				),
			)

		const content = (m: ConversationMessage) => {
			const steps = m.steps ?? []
			const citations = m.citations ?? []
			const thinking = m.reasoning?.thinking === true
			const empty = m.body.trim() === ""
			return [
				steps.length > 0 &&
					h.view.key("steps").style(s.steps).children(
						...steps.map((step) =>
							h.text.key(step.id).style({ ...s.step, ...(step.status === "failed" ? s.stepFailed : {}) }).children(
								`${step.status === "succeeded" ? "✓" : step.status === "failed" ? "✕" : "·"} ${step.status === "running" && step.active !== undefined ? step.active : step.title}`,
							),
						),
					),
				m.reasoning !== undefined &&
					h.text.key("reasoning").style(s.meta).children(thinking ? stream(h, "stream.thinking") : m.reasoning.seconds === undefined ? "Thought" : thoughtFor(m.reasoning.seconds)),
				empty
					? m.actor.kind !== "person" && !thinking && m.end === undefined && h.text.key("thinking").style(s.thinking).children(stream(h, "stream.thinking"))
					: Prose(h, {
						key: `body:${m.id}`,
						props: { text: m.body, size: "reading", streaming: m.streaming === true, ...(citations.length === 0 ? {} : { citations }) },
						onEmit: { RequestedOpenCitation: ({ id }) => ConversationViewMessage.PressedCitation({ message: m.id, citation: id }) },
					}),
				...(m.artifacts ?? []).map((a) =>
					Pressable(h, { onPress: ConversationViewMessage.PressedArtifact({ message: m.id, artifact: a.id }), props: { ...pressFeedback(s.cardPressed) } })
						.key(`artifact:${a.id}`)
						.style(s.card)
						.prop("role", "button")
						.prop("accessibilityLabel", [a.title, a.detail].filter((x) => x !== undefined).join(", "))
						.children(h.view.style(s.main).children(h.text.style(s.cardTitle).prop("numberOfLines", 1).children(a.title), h.text.style(s.cardDetail).children(a.detail ?? a.kind))),
				),
				(m.attachments ?? []).length > 0 &&
					h.view.key("files").prop("accessibilityLabel", t(h, "conversation.attachments")).children(
						...(m.attachments ?? []).map((f) => h.text.key(f.id).style(s.file).prop("numberOfLines", 1).children(`📎 ${f.name}`)),
					),
				m.end !== undefined &&
					h.text.key("end").style({ ...s.end, ...(m.end.status === "stopped" ? s.endStopped : {}) }).children(
						m.end.status === "stopped" ? t(h, "conversation.stopped") : t(h, "conversation.failedValue", { value: m.end.reason === undefined ? "" : `: ${m.end.reason}` }),
					),
				m.streaming !== true &&
					citations.length > 0 &&
					Button(h, {
						label: citations.length === 1 ? t(h, "conversation.source") : t(h, "conversation.tolocalestringSources", { toLocaleString: citations.length.toLocaleString(format.locale) }),
						size: "sm",
						emphasis: "outline",
						onPress: ConversationViewMessage.PressedSources({ message: m.id }),
					}).key("sources"),
			]
		}

		const row = (g: Grouped<ConversationMessage>) => {
			const m = g.message
			const mine = m.actor.id === props.me
			const editing = model.editing?.id === m.id ? model.editing : null
			const time = formatTime(m.at, format, { timeStyle: "short" })
			const longPress = (m.actions ?? []).length > 0 ? { onLongPress: ConversationViewMessage.LongPressed({ message: m.id }) } : {}
			if (mine) {
				return h.view.style({ ...s.row, ...(g.first ? s.rowFirst : {}), ...s.mine }).prop("testID", `message-${m.id}`).children(
					editing !== null
						? editor(editing.draft, m.body)
						: Pressable(h, { ...longPress, props: { delayLongPress: holdDelay } })
								.style(s.mineHold)
								.prop("accessibilityLabel", `${m.body}, ${time}`)
								.prop("testID", `hold-${m.id}`)
								.prop("accessibilityActions", (m.actions ?? []).map((a) => ({ name: a.id, label: a.label })))
								.on("accessibilityAction", ({ actionName }) => ConversationViewMessage.PickedAction({ message: m.id, action: actionName }))
								.children(Bubble(h, { mine: true, text: m.body })),
					(m.attachments ?? []).map((f) => h.text.key(f.id).style(s.file).children(`📎 ${f.name}`)),
					m.edited === true && editing === null && h.text.style(s.meta).children(t(h, "conversation.edited")),
					editing === null && pager(m),
				)
			}
			const agent = m.actor.kind !== "person"
			return h.view.style({ ...s.row, ...(g.first ? s.rowFirst : {}) }).prop("testID", `message-${m.id}`).children(
				Pressable(h, { ...longPress, props: { delayLongPress: holdDelay } })
					.style(s.theirs)
					.prop("testID", `hold-${m.id}`)
					.prop("accessibilityActions", (m.actions ?? []).map((a) => ({ name: a.id, label: a.label })))
					.on("accessibilityAction", ({ actionName }) => ConversationViewMessage.PickedAction({ message: m.id, action: actionName }))
					.children(
						h.view.style(s.gutter).children(g.first && Avatar(h, { id: m.actor.id, name: m.actor.name, agent, size: "xs", decorative: true })),
						h.view.style(s.main).children(
							g.first &&
								props.actionsBelow !== true &&
								h.view.style(s.head).children(
									h.text.style({ ...s.name, ...(agent ? s.agentName : {}) }).children(m.actor.name),
									m.onBehalfOf !== undefined && h.text.style(s.meta).children(t(h, "conversation.forName", { name: m.onBehalfOf.name })),
									h.text.style(s.meta).children(time),
									m.meta !== undefined && h.text.style(s.meta).children(m.meta),
									m.edited === true && h.text.style(s.meta).children(t(h, "conversation.edited")),
								),
							...content(m),
							pager(m),
							actionsBelow(m),
							model.feedback?.id === m.id && feedbackForm(model.feedback),
						),
					),
			)
		}

		const pending = props.pendingActor
		const keys = [...props.messages.map((m) => m.id), ...(pending === undefined ? [] : [":pending"])]
		const items = [
			...grouped.map(row),
			...(pending === undefined
				? []
				: [
						h.view.style({ ...s.row, ...s.rowFirst, ...s.theirs }).children(
							h.view.style(s.gutter).children(Avatar(h, { id: pending.id, name: pending.name, agent: pending.kind !== "person", size: "xs", decorative: true })),
							h.text.style(s.thinking).children(stream(h, "stream.thinking")),
						),
					]),
		]

		const open = model.sheet === null ? undefined : messageOf(props, model.sheet)
		const choosing = model.choosing === null ? undefined : actionOf(props, model.choosing.message, model.choosing.action)
		const option = (label: string, onPress: typeof ConversationViewMessage.Type, key: string, danger = false) =>
			Pressable(h, { onPress, props: { ...pressFeedback(s.optionPressed) } })
				.key(key)
				.style(s.option)
				.prop("role", "menuitem")
				.prop("accessibilityLabel", label)
				.children(h.text.style({ ...s.optionText, ...(danger ? s.danger : {}) }).children(label))

		return h.view.style(s.list).children(
			VirtualList(h, {
				props: { keys, itemSize: 72, initialCount: 24, overscan: 6, followEnd: true, scrollTo: { target: { _tag: "End" }, id: "open" } },
				view: (list) =>
					list
						.list(h.scroll.style(s.list).contentContainerStyle(s.listBody).keyboardShouldPersistTaps("handled").prop("accessibilityLabel", props.label ?? t(h, "conversation.messages")))
						.children(list.items.map((index) => list.item({ element: items[index]!.key(keys[index]!), index }))),
			}),
			Sheet(h, {
				key: "actions",
				open: open !== undefined,
				title: open === undefined ? "" : choosing !== undefined ? choosing.label : t(h, "conversation.actionsForNameS", { name: open.actor.name }),
				onOpenChange: (isOpen) => (isOpen ? undefined : ConversationViewMessage.ClosedSheet()),
				children: h.view.style(s.options).prop("role", "menu").children(
					...(open === undefined
						? []
						: choosing !== undefined
							? [
									option(choosing.label, ConversationViewMessage.PickedChoice({ message: open.id, action: choosing.id, choice: null }), ":same"),
									...(choosing.choices ?? []).map((c) => option(c.label, ConversationViewMessage.PickedChoice({ message: open.id, action: choosing.id, choice: c.id }), c.id)),
								]
							: (open.actions ?? []).map((a) => option((a.choices ?? []).length > 0 ? `${a.label}…` : a.label, ConversationViewMessage.PickedAction({ message: open.id, action: a.id }), a.id, a.tone === "danger"))),
				),
			}),
		)
	},
})

/** A chat screen: the conversation fills it, and the composer stays at the bottom, above the keyboard. */
export const ChatScreen = <M, T = never, C = never>(
	h: Native.H<M>,
	options: { readonly thread: Native.NoTextInput<M, T>; readonly composer: Native.NoTextInput<M, C>; readonly offset?: number },
) => {
	const s = styles(themeOf(h))
	return KeyboardAvoidingView(h, {
		props: { behavior: "padding", ...(options.offset === undefined ? {} : { offset: options.offset }) },
		view: (avoiding) => avoiding.root(h.view.style(s.screen)).children(h.view.style(s.screen).children(options.thread), h.view.style(s.composer).children(options.composer)),
	})
}
