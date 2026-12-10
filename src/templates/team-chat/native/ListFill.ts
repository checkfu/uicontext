import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { Button } from "../../../native/Button.ts"
import { iconPaths, PathIcon } from "../../../native/Icon.ts"
import { SegmentedControl } from "../../../native/SegmentedControl.ts"
import { Sheet } from "../../../native/Sheet.ts"
import { Suggest } from "../../../native/Suggest.ts"
import { pressFeedback, themed, themeOf } from "../../../native/Theme.ts"
import { fillColumnLabel, fillColumns } from "../domain/ChannelTools.ts"
import { fillOpen, fillSummary, listFillLayers, ListFillLogic, ListFillMessage, proposalProps, proposalRow } from "../list-fill.ts"
import { ChannelAiLive } from "../services/ChannelAi.ts"

// Fill with AI on a phone. What it does is in ../list-fill.ts, shared with the browser: a button over
// the list opens a sheet to pick the column, then the proposals fill the same sheet, one card per
// item with the message it rests on, Apply and Skip in reach of a thumb, and Apply all at the foot.
// Put the sheet away with proposals waiting and a row over the list brings it back.

const styles = themed((t) => ({
	sheet: { gap: t.space.lg },
	summary: { ...t.type.meta, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
	row: { gap: t.space.sm, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	item: { ...t.type.body, color: t.color.fg, fontWeight: t.weight.medium },
	now: { ...t.type.meta, color: t.color.muted },
	cite: { ...t.type.meta, color: t.color.muted, fontStyle: "italic" },
	footer: { flexDirection: "row", justifyContent: "space-between", gap: t.space.sm },
	waiting: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.listRow, paddingHorizontal: t.space.md, borderRadius: t.corner.card, backgroundColor: t.color.raised, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	waitingText: { ...t.type.body, flex: 1, color: t.color.fg },
	waitingMeta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	pressed: { backgroundColor: t.color.hover },
} as const))

const ListFillNoDeps = Native.component(ListFillLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const { items, people } = h.props
		const fill = model.fill
		const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? null
		const waiting = fill?.proposals.filter((p) => p.status === "pending").length ?? 0
		const asking = !fillOpen(fill)
		return h.view.children(
			// the fill waits here while its sheet is put away; else the button that starts one
			fill !== null && fillOpen(fill) && !model.open
				? Pressable(h, { onPress: ListFillMessage.ToggledSheet({ open: true }), props: { ...pressFeedback(s.pressed) } })
					.style(s.waiting).prop("role", "button").prop("accessibilityLabel", `Open the AI fill: ${fillSummary(fill)}`).prop("testID", "list-fill-open")
					.children(
						PathIcon(h, iconPaths.spark, { size: 16, color: theme.color.agent }),
						h.text.style(s.waitingText).prop("numberOfLines", 1).children(`Fill ${fillColumnLabel[fill.column].toLowerCase()} with AI`),
						h.text.style(s.waitingMeta).children(fill.status === "reading" ? "Reading…" : `${waiting} waiting`),
					)
				: Button(h, { label: "Fill with AI", size: "sm", emphasis: "outline", icon: PathIcon(h, iconPaths.spark, { size: 14, color: theme.color.agent }), onPress: ListFillMessage.ToggledSheet({ open: true }), testID: "list-fill" }),
			Sheet(h, {
				key: "fill",
				open: model.open,
				size: "lg",
				title: fill === null ? "Fill with AI" : `Fill ${fillColumnLabel[fill.column].toLowerCase()} with AI`,
				...(asking ? { description: "The AI reads what people said and proposes a value for each item. Nothing changes until you apply it." } : {}),
				onOpenChange: (open) => ListFillMessage.ToggledSheet({ open }),
				children: [h.view.style(s.sheet).children(
					asking && SegmentedControl(h, {
						key: "column", label: "Column", value: model.column, fullWidth: true, size: "sm", testID: "list-fill-column",
						options: fillColumns.map((c) => ({ value: c, label: fillColumnLabel[c] })),
						onChange: (value) => ListFillMessage.ChangedColumn({ value }),
					}),
					fill !== null && h.text.style(s.summary).prop("role", "status").children(fillSummary(fill)),
					model.problem !== null && h.text.style(s.problem).prop("role", "alert").children(model.problem),
					...(fill === null || fill.status === "reading" ? [] : fill.proposals.map((proposal) => {
						const row = proposalRow(fill.column, proposal, items, nameOf)
						const cite = proposal.cites[0]
						return h.view.key(proposal.item).style(s.row).children(
							h.text.style(s.item).children(row.title),
							proposal.status === "pending" && h.text.style(s.now).children(`Now ${row.now}`),
							Suggest(h, {
								key: proposal.item,
								props: proposalProps(fill.column, proposal, nameOf),
								onEmit: {
									RequestedAccept: ({ id }) => ListFillMessage.PressedApply({ item: id }),
									RequestedDismiss: ({ id }) => ListFillMessage.PressedSkip({ item: id }),
									RequestedUndo: () => undefined,
									RequestedOpenWhy: () => undefined,
									RequestedAction: () => undefined,
								},
							}),
							cite !== undefined && h.text.style(s.cite).children(`${cite.who}: “${cite.text}”`),
						)
					})),
				)],
				footer: asking
					? Button(h, { label: fill === null ? "Fill" : "Fill again", tone: "primary", busy: model.busy, onPress: ListFillMessage.PressedFill(), testID: "list-fill-ask" })
					: h.view.style(s.footer).children(
						Button(h, { label: "Discard", emphasis: "ghost", disabled: model.busy, onPress: ListFillMessage.PressedDiscard(), testID: "list-fill-discard" }),
						waiting > 0 && Button(h, { label: waiting === 1 ? "Apply" : `Apply all ${waiting}`, tone: "primary", busy: model.busy, disabled: fill?.status !== "ready", onPress: ListFillMessage.PressedApplyAll(), testID: "list-fill-apply-all" }),
					),
			}),
		)
	},
})

export const ListFill = ListFillNoDeps.pipe(Component.provide(Layer.mergeAll(...listFillLayers).pipe(Layer.provide(ChannelAiLive))))
