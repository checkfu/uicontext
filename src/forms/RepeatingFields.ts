import { Component, Mount, type View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Queue, Schema, Stream } from "effect"
import { Button } from "../Button.ts"
import { formatCount } from "../domain/Format.ts"
import { type Style, sx, visuallyHidden } from "../Sx.ts"
import { color, corner, elevation, font, motion, space, density, weight, stroke, state } from "../tokens.stylex.ts"
import { iconStroke } from "../IconStroke.ts"
import { rowsVars } from "./repeatingFields.stylex.ts"
import { labels, localeSource } from "../Locale.ts"
import { repeatingFieldsLabels } from "../locale/en/repeatingFields.ts"

const { t } = labels(repeatingFieldsLabels)

// RepeatingFields: a group of fields someone adds rows to, such as teammates to invite (an email
// and a role each) or an invoice's line items. Rows are added at the end, removed, and reordered by
// dragging the handle or by focusing it and pressing ↑ or ↓, within a minimum and a maximum.
//
//   RepeatingFields(h, {
//     id: "invites", legend: "Teammates", rows: model.form.values.invites, min: 1, max: 10,
//     columns: "minmax(0, 2fr) minmax(0, 1fr)", noun: "teammate",
//     row: (row, index) => [EmailField(h, row, index), RoleField(h, row, index)],
//     onAdd: Msg.ClickedAddInvite(), onRemove: (id) => Msg.ClickedRemoveInvite({ id }),
//     onMove: (id, to) => Msg.MovedInvite({ id, to }),
//   })
//
// The rows hold their values in the form (see `addRow`, `removeRow` and `moveRow` in Form.ts), each
// with an `id`, so its errors and what was touched follow it when it moves. Focus is kept for the
// person: a new row's first field takes it, a removed row hands it to the next row (or Add), and a
// moved handle keeps it. Each move is read out: "Moved teammate 2 to position 1 of 3".
//
// In a wide group the rows read as a table, with the field labels once as column headings; in a
// narrow one each row is a card with its labels on its fields. Give each row field's FormField
// `labelStyle: rowLabel` so its label hides only while the headings show.

const styles = stylex.create({
	root: { containerType: "inline-size", inlineSize: "100%", containerName: "rows", display: "grid", gap: space.md, minInlineSize: 0, margin: 0, padding: 0, borderWidth: 0 },
	legend: { padding: 0, marginBlockEnd: space.xs, fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	description: { margin: 0, fontSize: font.sm, color: color.muted },
	head: {
		display: { default: "none", "@container rows (min-width: 520px)": "grid" },
		gridTemplateColumns: rowsVars.columns,
		columnGap: space.md,
		paddingInline: `calc(${space.md} + 28px + ${space.sm})`,
		paddingInlineEnd: `calc(${space.md} + 32px + ${space.sm})`,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.muted,
	},
	list: { display: "grid", gap: { default: space.md, "@container rows (min-width: 520px)": space.sm }, margin: 0, padding: 0, listStyle: "none", minInlineSize: 0 },
	row: {
		position: "relative",
		display: "flex",
		alignItems: "flex-start",
		gap: space.sm,
		padding: { default: space.md, "@container rows (min-width: 520px)": "0" },
		borderWidth: { default: "1px", "@container rows (min-width: 520px)": "0" },
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.control,
		backgroundColor: { default: color.panel, "@container rows (min-width: 520px)": "transparent", ":is([data-dragging])": color.panel },
		// lifted while dragged
		zIndex: { default: "auto", ":is([data-dragging])": 1 },
		boxShadow: { default: "none", ":is([data-dragging])": elevation.menu },
		minInlineSize: 0,
	},
	fields: {
		display: "grid",
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container rows (min-width: 520px)": rowsVars.columns },
		gap: space.md,
		alignItems: "start",
		flexGrow: 1,
		minInlineSize: 0,
	},
	icon: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		inlineSize: { default: 28, "@media (pointer: coarse)": density.control },
		blockSize: { default: 36, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: {
			default: "transparent",
			"@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover:not(:disabled)": color.hover },
		},
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
		transform: { default: null, ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.easeOut,
		WebkitTapHighlightColor: "transparent",
	},
	handle: { cursor: { default: "grab", ":active": "grabbing" }, touchAction: "none" },
	remove: { inlineSize: { default: 32, "@media (pointer: coarse)": density.control } },
	foot: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.md, minInlineSize: 0 },
	limit: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	// a row field's own label: shown on the card in a narrow group, hidden behind the headings in a wide one
	rowLabel: {
		position: { default: null, "@container rows (min-width: 520px)": "absolute" },
		inlineSize: { default: null, "@container rows (min-width: 520px)": 1 },
		blockSize: { default: null, "@container rows (min-width: 520px)": 1 },
		overflow: { default: null, "@container rows (min-width: 520px)": "hidden" },
		clipPath: { default: null, "@container rows (min-width: 520px)": "inset(50%)" },
		whiteSpace: { default: null, "@container rows (min-width: 520px)": "nowrap" },
	},
})

// a wide group lays each row's fields out in the caller's columns
const columns = stylex.create({ template: (template: string) => ({ [rowsVars.columns]: template }) })

/** For a row field's label: visible on a narrow card, hidden behind the column headings when wide. */
export const rowLabel = styles.rowLabel

const Icon = <M>(h: Html.H<M>, d: string) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", "aria-hidden": "true" })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w160) }))

const Grip = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 14 14", fill: "currentColor", "aria-hidden": "true" }).children(
		[3.5, 7, 10.5].flatMap((y) => [h.circle.attrs({ cx: "5", cy: String(y), r: "1.1" }), h.circle.attrs({ cx: "9", cy: String(y), r: "1.1" })]),
	)

const Moved = /* @__PURE__ */ Schema.Struct({ id: Schema.String, to: Schema.Number })

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

/**
 * Drag a row by its handle, or press ↑ ↓ on a focused handle. While dragging, the row follows the
 * pointer and the others make room; on release the move is reported. Escape puts it back. The mount
 * also keeps focus where a person expects it as rows come and go, and reads each move out.
 */
const movedText = (template: string, from: number, to: number, count: number) =>
	template.replaceAll("{from}", String(from)).replaceAll("{to}", String(to)).replaceAll("{count}", String(count))

// what a move or removal says, in the reader's language: `moved` has {from}, {to} and {count}
const Spoken = { removed: Schema.String, moved: Schema.String, first: Schema.String, last: Schema.String }

const ManageRows = /* @__PURE__ */ Mount.makeStream("RepeatingFields.ManageRows", { args: Spoken }, (node: HTMLElement, spoken) =>
	Stream.callback<typeof Moved.Type>((queue) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				const list = () => node.querySelector<HTMLElement>("[data-rows]")
				const rows = () => [...(list()?.children ?? [])] as Array<HTMLElement>
				const live = () => node.querySelector<HTMLElement>("[data-rows-live]")
				const say = (text: string) => {
					const region = live()
					if (region !== null) region.textContent = text
				}

				// Focus follows the rows. The app renders as soon as it hears a press, before this group's own
				// listeners do, so what changed is read from the rows themselves: a row that appears after
				// Add takes focus, and focus lost with its row (Remove, a move) goes to the row now in that
				// place, or to Add.
				const ids = () => rows().map((row) => row.dataset["rowId"] ?? "")
				let known = ids()
				let addArmed = 0
				let last: { readonly id: string; readonly handle: boolean; readonly index: number } | null = null
				const firstControl = (row: Element | undefined) => row?.querySelector<HTMLElement>("input, select, textarea") ?? null
				const settleFocus = () => {
					const now = ids()
					const added = now.filter((id) => !known.includes(id))
					const removed = known.filter((id) => !now.includes(id))
					known = now
					if (added.length > 0 && performance.now() - addArmed < 1500) {
						addArmed = 0
						firstControl(rows()[now.indexOf(added[0]!)])?.focus()
						return
					}
					if (removed.length > 0) say(spoken.removed)
					const active = document.activeElement
					if (last === null || (active !== null && active !== document.body)) return
					const row = rows()[now.indexOf(last.id)]
					if (row !== undefined) {
						;(last.handle ? row.querySelector<HTMLElement>("[data-row-handle]") : firstControl(row))?.focus()
						return
					}
					const all = rows()
					;(firstControl(all[Math.min(last.index, all.length - 1)]) ?? node.querySelector<HTMLElement>("[data-rows-add]"))?.focus()
				}
				const observer = new MutationObserver(settleFocus)
				observer.observe(node, { childList: true, subtree: true })
				const focusin = (event: FocusEvent) => {
					const target = event.target instanceof HTMLElement ? event.target : null
					const row = target?.closest<HTMLElement>("[data-row-id]")
					if (row == null) return
					last = { id: row.dataset["rowId"] ?? "", handle: target!.hasAttribute("data-row-handle"), index: rows().indexOf(row) }
				}
				const arm = (event: Event) => {
					if (event instanceof KeyboardEvent && event.key !== "Enter" && event.key !== " ") return
					const target = event.target instanceof HTMLElement ? event.target : null
					if (target?.closest("[data-rows-add]") != null) addArmed = performance.now()
				}

				let moved: { readonly id: string; readonly to: number; readonly shownAt: number } | null = null
				const keydown = (event: KeyboardEvent) => {
					arm(event)
					const handle = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-row-handle]") : null
					if (handle === null || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return
					event.preventDefault()
					const id = handle.dataset["rowHandle"]!
					const all = rows()
					// a key repeated before the rows redraw counts from where the last press put the row
					const shown = all.findIndex((row) => row.dataset["rowId"] === id)
					const from = moved !== null && moved.id === id && moved.shownAt === shown ? moved.to : shown
					const to = from + (event.key === "ArrowUp" ? -1 : 1)
					if (from < 0 || to < 0 || to >= all.length) {
						say(to < 0 ? spoken.first : spoken.last)
						return
					}
					moved = { id, to, shownAt: shown }
					say(movedText(spoken.moved, from + 1, to + 1, all.length))
					Queue.offerUnsafe(queue, { id, to })
				}

				// --- dragging
				let drag: { pointer: number; id: string; row: HTMLElement; startY: number; from: number; to: number; rects: Array<DOMRect> } | null = null
				const shiftOthers = () => {
					if (drag === null) return
					const height = drag.rects[drag.from]!.height + 8
					rows().forEach((row, i) => {
						if (i === drag!.from) return
						const shift = drag!.from < drag!.to && i > drag!.from && i <= drag!.to ? -height : drag!.from > drag!.to && i >= drag!.to && i < drag!.from ? height : 0
						row.style.transform = shift === 0 ? "" : `translateY(${shift}px)`
					})
				}
				const end = (commit: boolean) => {
					if (drag === null) return
					const { id, from, to, row } = drag
					drag = null
					for (const r of rows()) {
						r.style.transform = ""
						r.style.transition = ""
					}
					row.removeAttribute("data-dragging")
					if (commit && to !== from) {
						say(movedText(spoken.moved, from + 1, to + 1, rows().length))
						Queue.offerUnsafe(queue, { id, to })
					}
				}
				const pointerdown = (event: PointerEvent) => {
					const handle = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>("[data-row-handle]") : null
					if (handle === null || drag !== null || event.button !== 0) return
					const all = rows()
					const id = handle.dataset["rowHandle"]!
					const from = all.findIndex((row) => row.dataset["rowId"] === id)
					if (from < 0 || all.length < 2) return
					event.preventDefault()
					handle.setPointerCapture(event.pointerId)
					handle.focus()
					const row = all[from]!
					drag = { pointer: event.pointerId, id, row, startY: event.clientY, from, to: from, rects: all.map((r) => r.getBoundingClientRect()) }
					row.setAttribute("data-dragging", "")
					const ease = reducedMotion() ? "" : `transform ${motion.move} ${motion.easeInOut}`
					all.forEach((r, i) => (r.style.transition = i === from ? "" : ease))
				}
				const pointermove = (event: PointerEvent) => {
					if (drag === null || event.pointerId !== drag.pointer) return
					const first = drag.rects[0]!
					const last = drag.rects[drag.rects.length - 1]!
					const own = drag.rects[drag.from]!
					// past the first and last rows it resists instead of running off
					let dy = event.clientY - drag.startY
					const min = first.top - own.top
					const max = last.bottom - own.bottom
					if (dy < min) dy = min - Math.sqrt(min - dy)
					if (dy > max) dy = max + Math.sqrt(dy - max)
					drag.row.style.transform = `translateY(${dy}px)`
					const middle = own.top + own.height / 2 + dy
					// its place among the other rows: how many of their middles it has passed
					const to = drag.rects.filter((r, i) => i !== drag!.from && r.top + r.height / 2 < middle).length
					if (to !== drag.to) {
						drag.to = to
						shiftOthers()
					}
				}
				const pointerup = (event: PointerEvent) => {
					if (drag !== null && event.pointerId === drag.pointer) end(true)
				}
				const cancel = (event: Event) => {
					if (drag === null) return
					if (event instanceof KeyboardEvent && event.key !== "Escape") return
					event.preventDefault()
					end(false)
				}
				node.addEventListener("keydown", keydown)
				node.addEventListener("focusin", focusin)
				node.addEventListener("pointerdown", arm, { capture: true })
				node.addEventListener("pointerdown", pointerdown)
				node.addEventListener("pointermove", pointermove)
				node.addEventListener("pointerup", pointerup)
				node.addEventListener("pointercancel", cancel)
				document.addEventListener("keydown", cancel, { capture: true })
				return () => {
					observer.disconnect()
					node.removeEventListener("keydown", keydown)
					node.removeEventListener("focusin", focusin)
					node.removeEventListener("pointerdown", arm, { capture: true })
					node.removeEventListener("pointerdown", pointerdown)
					node.removeEventListener("pointermove", pointermove)
					node.removeEventListener("pointerup", pointerup)
					node.removeEventListener("pointercancel", cancel)
					document.removeEventListener("keydown", cancel, { capture: true })
				}
			}),
			(cleanup) => Effect.sync(cleanup),
		),
	),
)

export interface RepeatingFieldsOptions<M, R extends { readonly id: string }, C extends View.Input<M, unknown>> {
	/** the group's id, for its legend and live region */
	readonly id: string
	/** names the group: "Teammates", "Line items" */
	readonly legend: string
	/** a sentence under the legend */
	readonly description?: string | undefined
	readonly rows: ReadonlyArray<R>
	/** what one row is, for Add and for what's read out: "teammate", "line item" */
	readonly noun: string
	/** fewer rows than this can't be removed down to; 0 by default */
	readonly min?: number | undefined
	/** no more rows can be added past this */
	readonly max?: number | undefined
	/** the column widths of a row's fields in a wide group, as a grid template */
	readonly columns: string
	/** the field labels, once as column headings in a wide group */
	readonly headings?: ReadonlyArray<string> | undefined
	/** a row's fields, in the order of `columns` */
	readonly row: (row: R, index: number) => C
	readonly onAdd: M
	readonly onRemove: (id: string) => M
	/** report a move: reordering shows only with it */
	readonly onMove?: ((id: string, to: number) => M) | undefined
	/** after the rows, beside Add: totals, or a note */
	readonly footer?: View.Content<M> | undefined
	readonly disabled?: boolean | undefined
	readonly style?: Style | undefined
}

export const RepeatingFields = <M, R extends { readonly id: string }, C extends View.Input<M, unknown>>(
	h: Html.H<M>,
	options: RepeatingFieldsOptions<M, R, C>,
) => {
	const min = options.min ?? 0
	const count = options.rows.length
	const full = options.max !== undefined && count >= options.max
	const reorder = options.onMove !== undefined && count > 1 && options.disabled !== true
	const instructions = `${options.id}-reorder-help`
	return h.fieldset
		.attrs({ "aria-describedby": options.description === undefined ? undefined : `${options.id}-description`, ...sx(styles.root, columns.template(options.columns), options.style) })
		.onMount(ManageRows({
			removed: t(h, "repeatingFields.removedNoun", { noun: options.noun }),
			// the mount fills in the numbers as the row moves
			moved: t(h, "repeatingFields.movedNoun", { noun: options.noun, from: "{from}", to: "{to}", count: "{count}" }),
			first: t(h, "repeatingFields.alreadyFirst"),
			last: t(h, "repeatingFields.alreadyLast"),
		}).pipe(Mount.map(({ id, to }) => (options.onMove === undefined ? Component.noop : options.onMove(id, to)))))
		.children(
			h.legend.attrs(sx(styles.legend)).children(options.legend),
			options.description === undefined ? null : h.p.attrs({ id: `${options.id}-description`, ...sx(styles.description) }).children(options.description),
			options.headings === undefined || count === 0
				? null
				: h.div.attrs({ "aria-hidden": "true", ...sx(styles.head) }).children(options.headings.map((text) => h.span.children(text))),
			h.ol.attrs({ "data-rows": "", ...sx(styles.list) }).children(
				options.rows.map((row, index) => {
					const position = `${options.noun} ${index + 1}`
					return h.li.key(row.id).attrs({ "data-row-id": row.id, "aria-label": position, ...sx(styles.row) }).children(
						reorder
							? h.button
									.attrs({
										type: "button",
										"data-row-handle": row.id,
										"aria-label": t(h, "repeatingFields.reorderPosition", { position }),
										"aria-describedby": instructions,
										...sx(styles.icon, styles.handle),
									})
									.children(Grip(h))
							: null,
						h.div.attrs(sx(styles.fields)).children(options.row(row, index)),
						h.button
							.attrs({
								type: "button",
								"data-row-remove": row.id,
								"aria-label": t(h, "repeatingFields.removePosition", { position }),
								disabled: count <= min || options.disabled === true ? "" : undefined,
								title: count <= min ? t(h, "repeatingFields.keepAtLeastFormatcount", { formatCount: formatCount(min, options.noun) }) : undefined,
								...sx(styles.icon, styles.remove),
							})
							.on("click", options.onRemove(row.id))
							.children(Icon(h, "M3.5 3.5l7 7M10.5 3.5l-7 7")),
					)
				}),
			),
			h.div.attrs(sx(styles.foot)).children(
				Button(h, { size: "sm" })
					.attrs({ "data-rows-add": "", disabled: full || options.disabled === true ? "" : undefined })
					.on("click", options.onAdd)
					.children(Icon(h, "M7 3v8M3 7h8"), t(h, "repeatingFields.addNoun", { noun: options.noun })),
				options.max === undefined ? null : h.span.attrs(sx(styles.limit)).children(full ? t(h, "repeatingFields.upToFormatcount", { formatCount: formatCount(options.max, options.noun) }) : t(h, "repeatingFields.countOfMax", { count, max: options.max })),
				options.footer ?? null,
			),
			h.span.attrs({ id: instructions, ...sx(visuallyHidden) }).children(t(h, "repeatingFields.pressUpOrDown")),
			h.span.attrs({ "data-rows-live": "", role: "status", "aria-live": "polite", ...sx(visuallyHidden) }),
		)
}
