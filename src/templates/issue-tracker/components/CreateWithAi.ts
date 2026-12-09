import { Component } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer } from "effect"
import { AiInputs } from "../../../AiInputs.ts"
import { Button } from "../../../Button.ts"
import { Checkbox } from "../../../Checkbox.ts"
import { formatCount } from "../../../domain/Format.ts"
import { FormField, Input, Textarea } from "../../../FormControls.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, font, space, stroke } from "../../../tokens.stylex.ts"
import { only } from "../../../Emit.ts"
import { Menu } from "../../../Menu.ts"
import { Thumbs } from "../../../Thumbs.ts"
import { CreateWithAiLogic, CreateWithAiMessage, estimateOf, FileProposals, Propose, RateProposal, standing, titleOf } from "../create-with-ai.ts"
import { estimateOptions } from "../domain/Issue.ts"
import { issueHref } from "../routes.ts"
import { IssuesLive } from "../services/Issues.ts"
import { ProposalsLive } from "../services/Proposals.ts"

// "none" in the estimate menu: a menu's value can't be null
const NONE = "none"

// Create with AI in the browser's New issue form. What it does is in ../create-with-ai.ts, shared
// with the phone: what to file and its files, Propose, then each proposal to retitle or leave out.

const styles = stylex.create({
	root: { display: "grid", gap: space.md, minWidth: 0 },
	text: { resize: "vertical", minBlockSize: 88 },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	list: { margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card },
	item: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", alignItems: "start", columnGap: space.sm, rowGap: space.xxs, padding: space.sm, borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line },
	tick: { paddingTop: 6 },
	why: { gridColumnStart: "2", margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere" },
	filed: { gridColumnStart: "1", gridColumnEnd: "-1", display: "flex", gap: space.sm, alignItems: "baseline", fontSize: font.sm, color: color.fg },
	tools: { gridColumnStart: "2", display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minWidth: 0 },
	key: { color: color.muted, fontVariantNumeric: "tabular-nums", textDecoration: "none" },
})

/** A proposal's points, picked like the New issue form's Estimate chip. */
const EstimateMenu = (h: Html.H<CreateWithAiMessage>, id: string, current: string | null, disabled: boolean) =>
	Menu(h, {
		key: `estimate-${id}`,
		props: {
			label: current === null ? "No estimate" : `Estimate: ${current}`,
			size: "sm",
			disabled,
			entries: [{
				_tag: "Radio", group: "estimate", label: "Estimate", value: current ?? NONE,
				options: [{ value: NONE, label: "No estimate" }, ...estimateOptions.map((o) => ({ value: o.value, label: formatCount(Number(o.value), "point") }))],
			}],
		},
		onEmit: only({ RequestedPickRadio: ({ value }) => CreateWithAiMessage.PickedEstimate({ id, estimate: value === NONE ? null : value }) }),
	})

const CreateWithAiNoDeps = Html.component(CreateWithAiLogic).make({
	view: (h, model) => {
		const { open, chosen } = standing(model)
		const busy = model.busy !== "idle"
		return h.div.attrs({ "aria-busy": busy ? "true" : undefined, ...sx(styles.root) }).children(
			FormField(h, { id: "ai-source", label: "What should be filed?", description: "Paste a report or notes, attach a screenshot or PDF, or record a voice note. The issues go to triage." }, (attrs) =>
				Textarea(h, { style: styles.text }).attrs({ ...attrs, rows: "3", autofocus: "", placeholder: "Customers can’t export the report, and the mobile menu covers the logo" })
					.value(model.text).on("input", ({ value }) => CreateWithAiMessage.EditedText({ text: value }))),
			AiInputs(h, {
				key: "inputs",
				props: { inputs: model.inputs, disabled: busy },
				onEmit: { Added: ({ inputs }) => CreateWithAiMessage.Attached({ inputs }), Removed: ({ id }) => CreateWithAiMessage.Detached({ id }) },
			}),
			h.div.attrs(sx(styles.row)).children(
				Button(h, { size: "sm", emphasis: open.length > 0 ? "outline" : "solid", tone: open.length > 0 ? "neutral" : "primary" })
					.attrs({ type: "button", "aria-busy": model.busy === "proposing" ? "true" : undefined })
					.on("click", CreateWithAiMessage.PressedPropose())
					.children(model.busy === "proposing" ? "Reading…" : open.length > 0 ? "Propose again" : "Propose issues"),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
			model.proposals.length > 0 && h.ul.attrs({ "aria-label": "Proposed issues", ...sx(styles.list) }).children(...model.proposals.map((p) => {
				const key = model.filed[p.id]
				if (key !== undefined) {
					return h.li.key(p.id).attrs(sx(styles.item)).children(h.span.attrs({ role: "status", ...sx(styles.filed) }).children(
						h.a.attrs({ href: issueHref(key), ...sx(styles.key) }).on("click", CreateWithAiMessage.PressedFiled({ key })).children(key), `Created in triage: ${titleOf(model, p)}`,
					))
				}
				const ticked = !model.left.includes(p.id)
				return h.li.key(p.id).attrs(sx(styles.item)).children(
					h.span.attrs(sx(styles.tick)).children(Checkbox(h, { key: `tick-${p.id}`, checked: ticked, ariaLabel: `Include ${titleOf(model, p)}`, disabled: busy, onToggle: (on) => CreateWithAiMessage.Ticked({ id: p.id, on }) })),
					Input(h, { size: "sm" }).attrs({ "aria-label": "Title", autocomplete: "off", disabled: busy ? "" : undefined }).value(titleOf(model, p)).on("input", ({ value }) => CreateWithAiMessage.EditedTitle({ id: p.id, title: value })),
					h.p.attrs(sx(styles.why)).children(p.description.split("\n\n").at(-1) ?? ""),
					h.div.attrs(sx(styles.tools)).children(
						EstimateMenu(h, p.id, estimateOf(model, p), busy),
						Thumbs(h, { rating: model.ratings[p.id] ?? null, label: `Rate the proposal ${titleOf(model, p)}`, onRate: (rating) => CreateWithAiMessage.Rated({ id: p.id, rating }) }),
					),
				)
			})),
			chosen.length > 0 && h.div.attrs(sx(styles.row)).children(
				Button(h, { size: "sm", tone: "primary" }).attrs({ type: "button", "aria-busy": model.busy === "creating" ? "true" : undefined })
					.on("click", CreateWithAiMessage.PressedCreate())
					.children(model.busy === "creating" ? "Creating…" : chosen.length === open.length && open.length > 1 ? `Create all ${formatCount(chosen.length, "issue")}` : `Create ${formatCount(chosen.length, "issue")}`),
			),
		)
	},
})

export const CreateWithAi = CreateWithAiNoDeps.pipe(Component.provide(Layer.mergeAll(Layer.mergeAll(Propose.layer, RateProposal.layer).pipe(Layer.provide(ProposalsLive)), FileProposals.layer.pipe(Layer.provide(IssuesLive)))))
