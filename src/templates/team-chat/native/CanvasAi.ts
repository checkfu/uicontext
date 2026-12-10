import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { AiDraft } from "../../../native/AiDraft.ts"
import { Button } from "../../../native/Button.ts"
import { iconPaths, PathIcon } from "../../../native/Icon.ts"
import { Sheet } from "../../../native/Sheet.ts"
import { Switch } from "../../../native/Switch.ts"
import { TextField } from "../../../native/TextField.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { canAsk, canvasAiLayers, CanvasAiLogic, CanvasAiMessage, canvasDraftProps } from "../canvas-ai.ts"
import { canvasDraftTitle } from "../domain/ChannelTools.ts"
import { ChannelAiLive } from "../services/ChannelAi.ts"

// Ask AI on a canvas, on a phone. What it does is in ../canvas-ai.ts, shared with the browser: the
// prompt in a sheet, then the draft in a sheet of its own, tall enough to edit. Put the draft's sheet
// away and it waits behind a row over the canvas that brings it back.

const styles = themed((t) => ({
	sheet: { gap: t.space.lg },
	problem: { ...t.type.meta, color: t.color.danger, paddingHorizontal: t.space.xl },
	waiting: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.listRow, marginHorizontal: t.space.xl, marginBottom: t.space.sm, paddingHorizontal: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.raised, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	waitingText: { ...t.type.body, flex: 1, color: t.color.fg },
	waitingMeta: { ...t.type.meta, color: t.color.muted },
	pressed: { backgroundColor: t.color.hover },
} as const))

const CanvasAiNoDeps = Native.component(CanvasAiLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const draft = model.draft
		return h.view.children(
			draft === null && model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
			Sheet(h, {
				key: "ask",
				open: h.props.asking && draft === null,
				title: "Ask AI",
				onOpenChange: (open) => (open ? undefined : CanvasAiMessage.CancelledAsk()),
				children: [h.view.style(s.sheet).children(
					TextField(h, {
						label: "What should the AI write?",
						placeholder: "Turn this into a launch checklist",
						value: model.prompt,
						multiline: true,
						autoFocus: true,
						onChange: (value) => CanvasAiMessage.ChangedPrompt({ value }),
						testID: "canvas-ai-prompt",
					}),
					Switch(h, {
						checked: model.fromConversation,
						label: "Also read this conversation",
						onToggle: (on) => CanvasAiMessage.ToggledFromConversation({ on }),
						testID: "canvas-ai-from-conversation",
					}),
				)],
				footer: Button(h, { label: "Write draft", tone: "primary", disabled: !canAsk(model.prompt), onPress: CanvasAiMessage.SubmittedAsk(), testID: "canvas-ai-ask" }),
			}),
			// the draft waits here while its sheet is put away
			draft !== null && model.hidden && Pressable(h, { onPress: CanvasAiMessage.ToggledSheet({ open: true }), props: { ...pressFeedback(s.pressed) } })
				.style(s.waiting).prop("role", "button").prop("accessibilityLabel", `Open the AI draft: ${canvasDraftTitle(draft.prompt)}`).prop("testID", "canvas-ai-open")
				.children(
					PathIcon(h, iconPaths.spark, { size: 16, color: theme.color.agent }),
					h.text.style(s.waitingText).prop("numberOfLines", 1).children(canvasDraftTitle(draft.prompt)),
					h.text.style(s.waitingMeta).children(draft.status === "writing" ? "Writing…" : "Draft"),
				),
			draft !== null && Sheet(h, {
				key: "draft",
				open: !model.hidden,
				size: "lg",
				title: canvasDraftTitle(draft.prompt),
				titleHidden: true,
				onOpenChange: (open) => CanvasAiMessage.ToggledSheet({ open }),
				children: AiDraft(h, {
					key: draft.id,
					props: canvasDraftProps(h.props.title, { ...model, draft }),
					onEmit: {
						RequestedConfirm: ({ destination, text }) => CanvasAiMessage.Confirmed({ destination, text }),
						RequestedDiscard: () => CanvasAiMessage.Discarded(),
						RequestedStop: () => CanvasAiMessage.PressedStop(),
						RequestedClose: () => CanvasAiMessage.Closed(),
						RequestedRate: () => undefined,
					},
				}),
			}),
		)
	},
})

export const CanvasAi = CanvasAiNoDeps.pipe(Component.provide(Layer.mergeAll(...canvasAiLayers).pipe(Layer.provide(ChannelAiLive))))
