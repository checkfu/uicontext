import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { formatCount } from "../../../domain/Format.ts"
import { AiInputs } from "../../../native/AiInputs.ts"
import { Button } from "../../../native/Button.ts"
import { Checkbox } from "../../../native/Checkbox.ts"
import { TextField } from "../../../native/TextField.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { only } from "../../../Emit.ts"
import { Menu } from "../../../native/Menu.ts"
import { Thumbs } from "../../../native/Thumbs.ts"
import { CreateWithAiLogic, CreateWithAiMessage, estimateOf, FileProposals, Propose, RateProposal, standing, titleOf } from "../create-with-ai.ts"
import { estimateOptions } from "../domain/Issue.ts"
import { IssuesLive } from "../services/Issues.ts"
import { ProposalsLive } from "../services/Proposals.ts"

// "none" in the estimate menu: a menu's value can't be null
const NONE = "none"

// Create with AI on a phone, in the New issue sheet. What it does is in ../create-with-ai.ts, shared
// with the browser. The app's photo and file pickers and its recorder come from the app (App.ts).

const styles = themed((t) => ({
	root: { gap: t.space.md },
	problem: { ...t.type.meta, color: t.color.danger },
	list: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	item: { flexDirection: "row", alignItems: "flex-start", gap: t.space.sm, padding: t.space.md },
	divided: { borderTopWidth: t.stroke.hairline, borderTopColor: t.color.line },
	body: { flex: 1, gap: t.space.xs },
	why: { ...t.type.meta, color: t.color.muted },
	tools: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm },
	filed: { ...t.type.body, color: t.color.fg },
	key: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	pressed: { backgroundColor: t.color.hover },
} as const))

export const CreateWithAiNoDeps = Native.component(CreateWithAiLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { open, chosen } = standing(model)
		const busy = model.busy !== "idle"
		return h.view.style(s.root).prop("testID", "create-with-ai").children(
			TextField(h, {
				key: "source",
				label: "What should be filed?",
				value: model.text,
				multiline: true,
				placeholder: "Paste a report or notes, or attach a photo",
				onChange: (text) => CreateWithAiMessage.EditedText({ text }),
				testID: "ai-source",
			}),
			AiInputs(h, {
				key: "inputs",
				props: { inputs: model.inputs, disabled: busy },
				onEmit: { Added: ({ inputs }) => CreateWithAiMessage.Attached({ inputs }), Removed: ({ id }) => CreateWithAiMessage.Detached({ id }) },
			}),
			Button(h, {
				label: open.length > 0 ? "Propose again" : "Propose issues",
				tone: open.length > 0 ? "neutral" : "accent",
				busy: model.busy === "proposing",
				busyLabel: "Reading…",
				onPress: CreateWithAiMessage.PressedPropose(),
				testID: "ai-propose",
			}),
			model.problem !== null && h.text.style(s.problem).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(model.problem),
			model.proposals.length > 0 && h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", "Proposed issues").children(...model.proposals.map((p, i) => {
				const key = model.filed[p.id]
				const row = i === 0 ? s.item : { ...s.item, ...s.divided }
				if (key !== undefined) {
					return Pressable(h, { onPress: CreateWithAiMessage.PressedFiled({ key }), props: { ...pressFeedback(s.pressed) } }).key(p.id).style(row).prop("role", "link").prop("accessibilityLiveRegion", "polite").children(
						h.text.style(s.key).children(key),
						h.view.style(s.body).children(h.text.style(s.filed).prop("numberOfLines", 2).children(`Created in triage: ${titleOf(model, p)}`)),
					)
				}
				return h.view.key(p.id).style(row).children(
					Checkbox(h, { key: `tick-${p.id}`, checked: !model.left.includes(p.id), ariaLabel: `Include ${titleOf(model, p)}`, disabled: busy, onToggle: (on) => CreateWithAiMessage.Ticked({ id: p.id, on }) }),
					h.view.style(s.body).children(
						TextField(h, { key: `title-${p.id}`, label: "Title", hideLabel: true, value: titleOf(model, p), onChange: (title) => CreateWithAiMessage.EditedTitle({ id: p.id, title }) }),
						h.text.style(s.why).children(p.description.split("\n\n").at(-1) ?? ""),
						h.view.style(s.tools).children(
							Menu(h, {
								key: `estimate-${p.id}`,
								props: {
									label: estimateOf(model, p) === null ? "No estimate" : `Estimate: ${estimateOf(model, p)}`,
									size: "sm",
									disabled: busy,
									entries: [{
										_tag: "Radio", group: "estimate", label: "Estimate", value: estimateOf(model, p) ?? NONE,
										options: [{ value: NONE, label: "No estimate" }, ...estimateOptions.map((o) => ({ value: o.value, label: formatCount(Number(o.value), "point") }))],
									}],
								},
								onEmit: only({ RequestedPickRadio: ({ value }) => CreateWithAiMessage.PickedEstimate({ id: p.id, estimate: value === NONE ? null : value }) }),
							}),
							Thumbs(h, { rating: model.ratings[p.id] ?? null, label: `Rate the proposal ${titleOf(model, p)}`, onRate: (rating) => CreateWithAiMessage.Rated({ id: p.id, rating }), testID: `rate-${p.id}` }),
						),
					),
				)
			})),
			chosen.length > 0 && Button(h, {
				label: `Create ${formatCount(chosen.length, "issue")}`,
				tone: "accent",
				busy: model.busy === "creating",
				busyLabel: "Creating…",
				onPress: CreateWithAiMessage.PressedCreate(),
				testID: "ai-create",
			}),
		)
	},
})

export const CreateWithAi = CreateWithAiNoDeps.pipe(Component.provide(Layer.mergeAll(Layer.mergeAll(Propose.layer, RateProposal.layer).pipe(Layer.provide(ProposalsLive)), FileProposals.layer.pipe(Layer.provide(IssuesLive)))))
