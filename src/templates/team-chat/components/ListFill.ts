import * as stylex from "@stylexjs/stylex"
import { Html } from "effect/ui/html"
import { Component } from "effect/ui"
import { Layer } from "effect"
import { Button } from "../../../Button.ts"
import { Menu } from "../../../Menu.ts"
import { Suggest } from "../../../Suggest.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, corner, font, space, weight } from "../../../tokens.stylex.ts"
import { fillColumnLabel, fillColumns } from "../domain/ChannelTools.ts"
import { messageHref } from "../routes.ts"
import { ChannelAiLive } from "../services/ChannelAi.ts"
import { fillOpen, fillSummary, listFillLayers, ListFillLogic, ListFillMessage, proposalProps, proposalRow } from "../list-fill.ts"

// Fill with AI on a list in the browser: a menu in the list's head picks the column, and the proposals
// open under the head, a row per item with its value now, the value proposed and the message it rests
// on. What it does is in ../list-fill.ts, shared with the phone. Its root takes no box of its own, so
// the menu sits in the head's row and the panel wraps to a full-width line under it.

const styles = stylex.create({
	contents: { display: "contents" },
	panel: {
		order: 1,
		flexBasis: "100%",
		display: "grid",
		gap: space.sm,
		padding: space.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		minWidth: 0,
	},
	head: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: space.sm },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, flexGrow: 1 },
	summary: { margin: 0, fontSize: font.sm, color: color.muted },
	problem: { margin: 0, fontSize: font.sm, color: color.danger },
	rows: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.xs },
	row: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto",
		alignItems: "center",
		columnGap: space.md,
		rowGap: space.xxs,
		paddingBlock: space.sm,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	item: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, overflowWrap: "anywhere" },
	now: { fontWeight: weight.regular, color: color.muted },
	cite: { gridColumnStart: "1", gridColumnEnd: "-1", margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	citeLink: { color: "inherit", textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
})

const ListFillNoDeps = Html.component(ListFillLogic).make({
	view: (h, model) => {
		const { items, people } = h.props
		const fill = model.fill
		const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? null
		const waiting = fill?.proposals.filter((p) => p.status === "pending").length ?? 0
		return h.div.attrs(sx(styles.contents)).children(
			Menu(h, {
				key: "fill",
				props: {
					label: "Fill with AI",
					size: "sm",
					align: "end",
					disabled: model.busy || fill?.status === "reading",
					entries: fillColumns.map((c) => ({ _tag: "Item" as const, value: c, label: fillColumnLabel[c], description: `Propose each item's ${fillColumnLabel[c].toLowerCase()} from what people said` })),
				},
				onEmit: { RequestedPick: ({ value }) => ListFillMessage.PickedColumn({ value }), RequestedToggle: () => undefined, RequestedPickRadio: () => undefined },
			}),
			(fill !== null || model.problem !== null) && h.section.attrs({ "aria-label": "AI fill", ...sx(styles.panel) }).children(
				h.div.attrs(sx(styles.head)).children(
					h.h3.attrs(sx(styles.title)).children(fill === null ? "Fill with AI" : `Fill ${fillColumnLabel[fill.column].toLowerCase()} with AI`),
					waiting > 1 && Button(h, { size: "sm", tone: "primary" }).attrs(model.busy ? { "aria-disabled": "true" } : {}).on("click", ListFillMessage.PressedApplyAll()).children(`Apply all ${waiting}`),
					Button(h, { size: "sm", emphasis: "ghost" }).attrs(model.busy ? { "aria-disabled": "true" } : {}).on("click", ListFillMessage.PressedDiscard())
						.children(fill === null || !fillOpen(fill) || waiting === 0 ? "Close" : "Discard"),
				),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.summary) }).children(fill === null ? null : fillSummary(fill)),
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.problem) }).children(model.problem),
				fill !== null && fill.status !== "reading" && fill.proposals.length > 0 && h.ul.attrs(sx(styles.rows)).children(
					...fill.proposals.map((proposal) => {
						const row = proposalRow(fill.column, proposal, items, nameOf)
						const cite = proposal.cites[0]
						return h.li.key(proposal.item).attrs(sx(styles.row)).children(
							h.p.attrs(sx(styles.item)).children(row.title, proposal.status === "pending" && h.span.attrs(sx(styles.now)).children(` · now ${row.now}`)),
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
							cite !== undefined && h.p.attrs(sx(styles.cite)).children(
								h.a.attrs({ href: messageHref(cite.conversation, cite.message), ...sx(styles.citeLink) }).children(`${cite.who}: “${cite.text}”`),
							),
						)
					}),
				),
			),
		)
	},
})

export const ListFill = ListFillNoDeps.pipe(Component.provide(Layer.mergeAll(...listFillLayers).pipe(Layer.provide(ChannelAiLive))))
