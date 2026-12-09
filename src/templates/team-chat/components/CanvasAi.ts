import * as stylex from "@stylexjs/stylex"
import { Html } from "effect/ui/html"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { AiDraft } from "../../../AiDraft.ts"
import { Button } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { FormField, Textarea } from "../../../FormControls.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, font, space } from "../../../tokens.stylex.ts"
import { canAsk, canvasAiLayers, CanvasAiLogic, CanvasAiMessage, canvasDraftProps } from "../canvas-ai.ts"
import { CANVAS_PROMPT_MAX } from "../domain/ChannelTools.ts"
import { ChannelAiLive } from "../services/ChannelAi.ts"

// Ask AI on a canvas in the browser, between the canvas's head and its text. What it does is in
// ../canvas-ai.ts, shared with the phone: the prompt, then the draft to edit and put on the canvas.

const styles = stylex.create({
	box: {
		display: "grid",
		gap: space.md,
		marginBlockEnd: space.lg,
		padding: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
	},
	draft: { marginBlockEnd: space.lg },
	prompt: { minBlockSize: "4.5em" },
	row: { display: "flex", gap: space.sm, alignItems: "center", flexWrap: "wrap" },
	grow: { flexGrow: 1 },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
})

const CanvasAiNoDeps = Html.component(CanvasAiLogic).make({
	view: (h, model) => {
		const { conversation, title, asking } = h.props
		const id = `canvas-ai-${conversation.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
		const draft = model.draft
		return h.div.children(
			asking && draft === null && h.form
				.attrs({ "aria-label": "Ask AI about this canvas", novalidate: "", ...sx(styles.box) })
				.on("submit", CanvasAiMessage.SubmittedAsk())
				.children(
					FormField(h, { id: `${id}-prompt`, label: "What should the AI write?" }, (attrs) =>
						Textarea(h, { style: styles.prompt })
							.attrs({ ...attrs, rows: "3", maxlength: String(CANVAS_PROMPT_MAX), autofocus: "", placeholder: "Turn this into a launch checklist, or: sum up what we decided" })
							.value(model.prompt)
							.on("input", ({ value }) => CanvasAiMessage.ChangedPrompt({ value }))
							.on("keydown", ({ key, ctrl, meta, composing }) => (!composing && key === "Enter" && (ctrl || meta) ? CanvasAiMessage.SubmittedAsk() : key === "Escape" ? CanvasAiMessage.CancelledAsk() : undefined), { preventDefault: true })),
					h.div.attrs(sx(styles.row)).children(
						h.div.attrs(sx(styles.grow)).children(Checkbox(h, {
							checked: model.fromConversation,
							label: "Also read this conversation",
							onToggle: (on) => CanvasAiMessage.ToggledFromConversation({ on }),
						})),
						Button(h, { emphasis: "ghost", size: "sm" }).attrs({ type: "button" }).on("click", CanvasAiMessage.CancelledAsk()).children("Cancel"),
						Button(h, { tone: "primary", size: "sm" }).attrs({ type: "submit", ...(canAsk(model.prompt) ? {} : { "aria-disabled": "true" }) }).children("Write draft"),
					),
				),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(draft === null ? model.problem : null),
			draft !== null && h.section.attrs({ "aria-label": "AI draft for this canvas", ...sx(styles.draft) }).children(
				AiDraft(h, {
					key: draft.id,
					props: canvasDraftProps(title, { ...model, draft }),
					onEmit: {
						RequestedConfirm: ({ destination, text }) => CanvasAiMessage.Confirmed({ destination, text }),
						RequestedDiscard: () => CanvasAiMessage.Discarded(),
						RequestedStop: () => CanvasAiMessage.PressedStop(),
						RequestedClose: () => CanvasAiMessage.Closed(),
						RequestedRate: () => undefined,
					},
				}),
			),
		)
	},
})

export const CanvasAi = CanvasAiNoDeps.pipe(Component.provide(Layer.mergeAll(...canvasAiLayers).pipe(Layer.provide(ChannelAiLive))))
