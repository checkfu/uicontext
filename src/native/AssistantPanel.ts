import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { AssistantPanelLogic, AssistantPanelMessage, busyWith, canApply, inFlight, isValueChange, modeOptions, proposalWords, proposed, refusalFor } from "../blocks/AssistantPanel.core.ts"
import type { ProposedChange } from "../domain/Proposal.ts"
import { only } from "../Emit.ts"
import { Button } from "./Button.ts"
import { Composer } from "./Composer.ts"
import { ConversationView } from "./Conversation.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { alpha, themed, themeOf, pressFeedback } from "./Theme.ts"

export { AssistantPanelEvents, AssistantPanelLogic, AssistantPanelProps } from "../blocks/AssistantPanel.core.ts"

// The assistant panel on a phone: the same rules as the browser's (../blocks/AssistantPanel.core.ts).
// The heading and Ask or Build, the conversation, the proposed changes under it (each with its
// before and after, Accept or Undo, and a link to what it changes), then the composer.
//
//   AssistantPanel(h, { key: "assistant", props: { agent, mode, messages, changes, outcomes, running },
//     onEmit: { RequestedMode, RequestedSend, RequestedAccept, RequestedUndo, RequestedAcceptAll, RequestedOpenTarget } })

const styles = themed((t) => ({
	root: { flex: 1, backgroundColor: t.color.app },
	header: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	headings: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.control, color: t.color.fg },
	context: { ...t.type.meta, color: t.color.muted },
	thread: { flex: 1, minHeight: 72 },
	empty: { flex: 1, justifyContent: "center", gap: t.space.xs, padding: t.space.xl },
	emptyTitle: { ...t.type.section, color: t.color.fg, textAlign: "center" },
	emptyBody: { ...t.type.body, color: t.color.muted, textAlign: "center" },
	changes: { flexShrink: 1, maxHeight: "40%", borderTopWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	changesBody: { padding: t.space.lg, gap: t.space.md },
	changesHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	changesTitle: { ...t.type.control, flex: 1, color: t.color.fg },
	count: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.regular },
	change: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	settled: { opacity: 0.72 },
	changeHead: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm },
	changeTitle: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.fg, fontWeight: t.weight.medium },
	state: { ...t.type.meta, color: t.color.muted },
	applied: { color: t.color.success },
	before: { ...t.type.code, color: t.color.danger, backgroundColor: alpha(t.color.danger, 0.08), paddingHorizontal: t.space.xs, textDecorationLine: "line-through" },
	after: { ...t.type.code, color: t.color.success, backgroundColor: alpha(t.color.success, 0.08), paddingHorizontal: t.space.xs },
	field: { ...t.type.meta, color: t.color.muted },
	value: { ...t.type.body, color: t.color.fg },
	reason: { ...t.type.meta, color: t.color.muted },
	refusal: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.xs },
	target: { alignSelf: "flex-start", minHeight: 32, justifyContent: "center" },
	targetText: { ...t.type.meta, color: t.color.accent },
	pressed: { opacity: t.state.pressed },
	composer: { paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const AssistantPanel = Native.component(AssistantPanelLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const open = proposed(props)
		const allowed = canApply(props)
		const allBusy = inFlight(model, props).some((r) => r.action === "all")
		const allRefusal = refusalFor(model, props, null)
		const name = props.title ?? props.agent.name
		const words = proposalWords(props)
		const modes = modeOptions(props)

		const changeView = (change: ProposedChange) => {
			const busy = busyWith(model, props, change.id)
			const dismissing = busy && inFlight(model, props).some((r) => r.change === change.id && r.action === "dismiss")
			const refusal = refusalFor(model, props, change.id)
			const status = change.status
			const state = dismissing ? words.dismissing : busy ? words.applying : status === "accepted" ? words.applied : status === "undone" ? words.undone : status === "dismissed" ? words.dismissed : ""
			const body = change.change._tag === "Diff"
				? h.view.style({ gap: themeOf(h).space.xxs }).children(
					h.text.style(s.before).prop("numberOfLines", isValueChange(change.change.before, change.change.after) ? 2 : 6).children(change.change.before || " "),
					h.text.style(s.after).prop("numberOfLines", isValueChange(change.change.before, change.change.after) ? 2 : 6).children(change.change.after || " "),
				)
				: h.view.style({ gap: themeOf(h).space.xxs }).children(
					h.text.style(s.field).children(change.change.field),
					h.text.style(s.value).children(change.change.value.label),
					change.change.reason !== undefined && h.text.style(s.reason).children(change.change.reason),
				)
			return h.view.key(change.id).style({ ...s.change, ...(status === "proposed" ? {} : s.settled) }).prop("testID", `assistant-change-${change.id}`).prop("accessibilityLabel", change.title).children(
				h.view.style(s.changeHead).children(
					h.text.style(s.changeTitle).children(change.title),
					state !== "" && h.text.style({ ...s.state, ...(status === "accepted" && !busy ? s.applied : {}) }).prop("role", "status").children(state),
				),
				Pressable(h, { onPress: AssistantPanelMessage.ClickedTarget({ change: change.id }), props: { ...pressFeedback(s.pressed) } })
					.style(s.target).prop("role", "link").prop("accessibilityLabel", `Go to ${change.target.label}`).prop("testID", `assistant-target-${change.id}`)
					.children(h.text.style(s.targetText).prop("numberOfLines", 1).children(`↗ ${change.target.label}`)),
				body,
				refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
				allowed && status !== "undone" && status !== "dismissed" && h.view.style(s.actions).children(
					allowed && status === "proposed" && Button(h, { label: busy && !dismissing ? words.applying : words.accept, size: "sm", emphasis: props.proposals === "actions" ? "solid" : "outline", ...(props.proposals === "actions" ? { tone: "primary" as const } : {}), busy: busy && !dismissing, disabled: busy, onPress: AssistantPanelMessage.ClickedAccept({ change: change.id }), testID: `assistant-accept-${change.id}` }),
					allowed && status === "proposed" && Button(h, { label: words.dismiss, size: "sm", emphasis: "ghost", disabled: busy, onPress: AssistantPanelMessage.ClickedDismiss({ change: change.id }), testID: `assistant-dismiss-${change.id}` }),
					allowed && status === "accepted" && Button(h, { label: "Undo", size: "sm", emphasis: "ghost", disabled: busy, onPress: AssistantPanelMessage.ClickedUndo({ change: change.id }), testID: `assistant-undo-${change.id}` }),
				),
			)
		}

		return h.view.style(s.root).prop("accessibilityLabel", name).prop("testID", "assistant-panel").children(
			h.view.style(s.header).children(
				h.view.style(s.headings).children(
					h.text.style(s.title).prop("role", "heading").prop("numberOfLines", 1).children(name),
					props.context !== undefined && h.text.style(s.context).prop("numberOfLines", 1).children(props.context),
				),
				modes.length > 0 && SegmentedControl(h, {
					key: "mode",
					label: "Assistant mode",
					size: "sm",
					value: props.mode,
					options: modes,
					onChange: (mode) => AssistantPanelMessage.PickedMode({ mode }),
				}),
			),
			props.messages.length === 0 && props.running !== true
				? h.view.key("empty").style(s.empty).children(
					h.text.style(s.emptyTitle).children(props.empty?.title ?? (props.mode === "build" ? "What should change?" : "Ask about this page")),
					h.text.style(s.emptyBody).children(props.empty !== undefined ? props.empty.hint : props.mode === "build"
						? "Describe the change. Each proposal shows here to accept or undo."
						: "Answers use what’s on this page. Switch to Build to have changes proposed."),
				)
				: h.view.key("thread").style(s.thread).children(ConversationView(h, {
					key: "conversation",
					props: {
						messages: props.messages,
						label: `${props.agent.name} conversation`,
						...(props.me === undefined ? {} : { me: props.me }),
						...(props.running === true ? { pendingActor: props.agent } : {}),
					},
					onEmit: only({ RequestedAction: () => undefined }),
				})),
			props.changes.length > 0 && h.scroll.key("changes").style(s.changes).contentContainerStyle(s.changesBody).prop("testID", "assistant-changes").children(
				h.view.style(s.changesHead).children(
					h.text.style(s.changesTitle).prop("role", "heading").children(`${words.heading}  `, h.text.style(s.count).children(`${open.length} of ${props.changes.length} open`)),
					allowed && open.length > 1 && Button(h, { label: allBusy ? words.applying : words.acceptAll, size: "sm", busy: allBusy, disabled: allBusy, onPress: AssistantPanelMessage.ClickedAcceptAll(), testID: "assistant-accept-all" }),
				),
				allRefusal !== null && h.text.style(s.refusal).prop("role", "alert").children(allRefusal),
				...props.changes.map(changeView),
			),
			h.view.style(s.composer).children(Composer(h, {
				key: "composer",
				props: {
					label: `Message ${props.agent.name}`,
					placeholder: props.placeholder ?? (props.mode === "build" ? "Describe a change…" : `Ask ${props.agent.name}…`),
					running: props.running === true,
					busy: props.running === true,
					...(props.disabledReason === undefined ? {} : { disabledReason: props.disabledReason }),
					...(props.mentionables === undefined ? {} : { mentionables: props.mentionables }),
				},
				onEmit: only({
					RequestedSend: ({ text, mentions }) => AssistantPanelMessage.SentComposer({ text, mentions: mentions ?? [] }),
					RequestedStop: () => AssistantPanelMessage.RequestedStopComposer(),
				}),
			})),
		)
	},
})
