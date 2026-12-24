import { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import {
	canReset, canStartCorrection, canSubmit, canSwitch, correctionHidden, entryOf, hasResetScope, idle, may, MemoryAction, MemoryEntry, memoryMatches,
	memoryPage, MemoryResetScope, MemoryViewerEvents, MemoryViewerLogic, MemoryViewerMessage, type MemoryViewerModel, MemoryViewerProps, resetCount, resetDescription,
	resetTarget, savingCorrection,
} from "./Memory.core.ts"
import * as Agent from "./agent/Agent.ts"
import { Button, buttonStyle, ButtonLabel } from "./Button.ts"
import { field } from "./FormControls.ts"
import { sx, visuallyHidden } from "./Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, tracking, weight, state } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"
import { EmptyState } from "./EmptyState.ts"
import { SkeletonList } from "./Skeleton.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { formatDateTime } from "./domain/Time.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Callout } from "./Callout.ts"
import { LoadMore } from "./QueryView.ts"
import { labels, withLocale } from "./Locale.ts"
import { memoryLabels } from "./locale/en/memory.ts"

const { t } = labels(memoryLabels)

// Memory: what an agent remembers in one scope. Each entry says what it is, where it came from and
// when. A person corrects it in place, forgets it (after a confirmation that quotes it), approves or
// rejects an entry the agent proposed, turns memory on or off, and resets all of it in two steps.
//
// The app owns the memory; every change is an event, and the entries come back through props.

export { MemoryAction, MemoryEntry, MemoryResetScope, MemoryViewerEvents, MemoryViewerProps, memoryMatches }

/** Agents read what's remembered, correct and approve entries; forgetting and resetting need a person's confirmation. */
const MemoryViewerAgent = Agent.contract({
	component: "MemoryViewer",
	message: MemoryViewerMessage,
	id: (props: MemoryViewerProps) => props.agentId ?? `memory:${props.id}`,
	label: (_model: MemoryViewerModel, props: MemoryViewerProps) => props.label,
	snapshot: {
		schema: Schema.Struct({
			memory: Schema.NullOr(Schema.String),
			entries: Schema.Array(Schema.Struct({ id: Schema.String, text: Schema.String, state: Schema.String })),
			more: Schema.Number,
			editing: Schema.NullOr(Schema.String),
			pending: Schema.NullOr(Schema.String),
			refusal: Schema.NullOr(Schema.String),
		}),
		from: (m: MemoryViewerModel, p: MemoryViewerProps) => ({
			memory: p.memory?.state ?? null,
			entries: p.entries.slice(0, 20).map((e) => ({
				id: e.id,
				text: e.text.length > 160 ? `${e.text.slice(0, 160)}…` : e.text,
				state: e.readOnly === undefined ? e.state : `${e.state}, read-only`,
			})),
			more: Math.max(0, p.entries.length - 20),
			editing: m.editing?.id ?? null,
			pending: p.pending?.action ?? (savingCorrection(m) ? "correct" : null),
			refusal: m.editing?.tracking?.refusal ?? p.refusal ?? null,
		}),
	},
	choices: (_m: MemoryViewerModel, p: MemoryViewerProps) => p.entries.map((e) => ({ value: e.id, label: e.text.slice(0, 80) })),
	actions: {
		ClickedCorrect: {
			description: "Start correcting an entry by id",
			check: (m, p, message: { readonly entry: string }) =>
				canStartCorrection(m, p, message.entry) ? undefined : `${message.entry} can't be corrected.`,
		},
		UpdatedDraft: { description: "Type the corrected text", enabled: (m) => m.editing !== null && !savingCorrection(m) },
		SubmittedCorrection: { description: "Save the correction", enabled: (m, p) => canSubmit(m, p) },
		ClickedForget: {
			description: "Ask to forget an entry by id (opens the confirmation)",
			enabled: (m, p) => m.forgetting === null && p.can.includes("forget"),
			check: (_m, p, message: { readonly entry: string }) =>
				may(p, "forget", message.entry) ? undefined : `${message.entry} can't be forgotten here.`,
		},
		ConfirmedForget: {
			description: "Forget the entry being confirmed. Name it as your target.",
			consequential: true,
			enabled: (m, p) => m.forgetting !== null && may(p, "forget", m.forgetting),
			target: (m, p) => ({ id: m.forgetting, text: m.forgetting === null ? null : (entryOf(p, m.forgetting)?.text ?? null) }),
		},
		ClickedApprove: {
			description: "Approve an entry the agent proposed",
			check: (_m, p, message: { readonly entry: string }) =>
				may(p, "approve", message.entry) ? undefined : `${message.entry} isn't waiting for approval.`,
		},
		ClickedReject: {
			description: "Reject an entry the agent proposed",
			check: (_m, p, message: { readonly entry: string }) =>
				may(p, "approve", message.entry) ? undefined : `${message.entry} isn't waiting for approval.`,
		},
		ClickedMore: { description: "Show the next page of entries", enabled: (m, p) => memoryPage(m, p).more > 0 },
		ToggledMemory: { description: "Turn memory on or off", enabled: (_m, p) => canSwitch(p) },
		ClickedReset: { description: "Ask to reset all memory (asks twice)", enabled: (m, p) => m.resetting === 0 && canReset(p) },
		ContinuedReset: { description: "Answer the first reset question", enabled: (m, p) => m.resetting === 1 && canReset(p) },
		ConfirmedReset: {
			description: "Reset all memory. It can't be undone. Name the memory as your target.",
			consequential: true,
			enabled: (m, p) => m.resetting === 2 && canReset(p),
			target: (_m, p) => resetTarget(p),
		},
	},
})

const styles = stylex.create({
	wrap: { display: "flex", flexDirection: "column", gap: space.lg, maxWidth: 680, color: color.fg, fontSize: font.base },
	head: { display: "flex", alignItems: "flex-start", gap: space.md, flexWrap: "wrap" },
	tools: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	search: { flexGrow: 1, flexBasis: "12rem", minWidth: 0 },
	importLabel: { position: "relative", ":focus-within": { outline: `${stroke.focus} solid ${color.focusRing}`, outlineOffset: stroke.focusGap } },
	// the file input covers its label, so a click anywhere on it opens the picker
	fileInput: { position: "absolute", inset: 0, opacity: 0, cursor: "pointer", fontSize: 0 },
	headText: { display: "flex", flexDirection: "column", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	h: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title },
	sub: { margin: 0, fontSize: font.sm, color: color.muted },
	switch: { display: "inline-flex", alignItems: "center", gap: space.sm, fontSize: font.sm, cursor: "pointer" },
	// a native checkbox drawn as a switch; role=switch says what it is
	toggle: {
		appearance: "none",
		position: "relative",
		flexShrink: 0,
		width: 32,
		height: 18,
		// a finger gets 44px around it
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
		margin: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: color.controlLine, ":checked": color.accent },
		cursor: { default: "pointer", ":disabled": "not-allowed" },
		opacity: { default: 1, ":disabled": state.disabled },
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		"--thumb-to": { default: "14px", ":dir(rtl)": "-14px" },
		"::before": {
			content: '""',
			position: "absolute",
			top: 2,
			insetInlineStart: 2,
			width: 14,
			height: 14,
			borderRadius: corner.pill,
			backgroundColor: color.panel,
			boxShadow: elevation.control,
			transitionProperty: "translate",
			transitionDuration: motion.move,
			transitionTimingFunction: motion.easeInOut,
		},
		":checked::before": { translate: "var(--thumb-to) 0" },
	},
	group: { display: "flex", flexDirection: "column", gap: 0, margin: 0 },
	groupHead: {
		margin: 0,
		paddingBottom: space.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		fontSize: font.sm,
		fontWeight: weight.medium,
		color: color.muted,
	},
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	entry: {
		display: "flex",
		flexDirection: "column",
		gap: space.sm,
		paddingBlock: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	// a suggested memory waits in a well until someone keeps it
	proposed: {
		paddingInline: space.lg,
		borderRadius: corner.control,
		borderBottomWidth: 0,
		marginBlock: space.sm,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	text: { margin: 0, lineHeight: leading.body, overflowWrap: "anywhere" },
	row: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, marginInlineStart: "auto" },
	meta: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	link: { color: color.muted, textUnderlineOffset: 2, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` } },
	readOnly: { fontSize: font.xs, color: color.faint, fontStyle: "italic" },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	textarea: { height: "auto", minHeight: 64, paddingBlock: space.sm, lineHeight: leading.body, resize: "vertical", fieldSizing: "content" },
	danger: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		paddingTop: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
})

const Heading = /* @__PURE__ */ Html.ref("MemoryViewer.heading", "h3")
const Search = /* @__PURE__ */ Html.ref("MemoryViewer.search", "input")

/** What an agent remembers in one scope. */
export const MemoryViewer = /* @__PURE__ */ Html.component(MemoryViewerLogic).make({
	subscriptions: ($) => [MemoryViewerAgent($)],
	update: {
		ClickedCancelCorrection: ($, { entry }) =>
			$.model.editing === null && entry !== undefined && ($.props.status === "loading" || entryOf($.props, entry) === undefined)
				? $.run(HtmlCommand.focus(Heading, () => Component.noop))
				: $.model,
		ClickedClearQuery: ($) => $.run(HtmlCommand.focus(Search, () => Component.noop)),
	},
	view: (h, model) => {
		const p = withLocale(h, h.props)
		const where = { timeZone: p.timeZone, locale: p.locale }
		const pending = p.pending ?? null
		const saving = savingCorrection(model)
		const forgetting = model.forgetting === null ? undefined : entryOf(p, model.forgetting)
		const page = memoryPage(model, p)
		const { proposed, groups } = page
		const busy = (action: string, entry: string) => pending?.action === action && pending.entry === entry

		const entryView = (e: MemoryEntry) => {
			const editing = model.editing?.id === e.id ? model.editing : null
			const saving = editing?.tracking?.request != null
			const refusal = editing?.tracking?.refusal
			const meta = [e.author, e.savedAt === undefined ? undefined : formatDateTime(e.savedAt, where)].filter((x) => x !== undefined)
			return h.li
				.key(e.id)
				.attrs(sx(styles.entry, e.state === "proposed" && styles.proposed))
				.children(
					editing === null
						? h.p.attrs(sx(styles.text)).children(e.text)
						: h.form
								.attrs({ "aria-label": t(h, "memory.correctThisMemory"), "aria-busy": saving ? "true" : undefined, ...sx(field.label) })
								.on("submit", MemoryViewerMessage.SubmittedCorrection())
								.children(
									h.textarea
										.key("draft")
										.attrs({
											"aria-label": t(h, "memory.whatItShouldRemember"),
											readonly: saving ? "" : undefined,
											...sx(field.input, styles.textarea),
										})
										.value(editing.draft)
										.on("input", ({ value }) => MemoryViewerMessage.UpdatedDraft({ text: value })),
									refusal != null && h.p.key("refusal").attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
									h.div
										.key("actions")
										.attrs(sx(styles.row))
										.children(
											Button(h, { size: "sm", tone: "primary", type: "submit" })
												.attrs({ "aria-disabled": saving ? "true" : undefined })
												.disabled(!saving && !canSubmit(model, p))
												.children(ButtonLabel(h, saving, t(h, "memory.save"), t(h, "memory.saving"))),
											Button(h, { size: "sm", emphasis: "ghost" })
												.disabled(saving)
												.on("click", MemoryViewerMessage.ClickedCancelCorrection({ entry: model.editing?.id }))
												.children(t(h, "memory.cancel")),
										),
								),
					e.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(e.error),
					h.div.attrs(sx(styles.row)).children(
						h.p
							.attrs(sx(styles.meta))
							.children(
								e.source !== undefined &&
									(e.source.href === undefined
										? e.source.label
										: h.a.attrs({ href: e.source.href, ...sx(styles.link) }).children(e.source.label)),
								e.source !== undefined && meta.length > 0 && " · ",
								meta.join(" · "),
							),
						e.readOnly !== undefined && h.span.attrs(sx(styles.readOnly)).children(e.readOnly),
						// the buttons wrap as one group, so Forget never drops to a line of its own
						h.span.attrs(sx(styles.actions)).children(
						e.state === "proposed" &&
							p.can.includes("approve") &&
							Button(h, { size: "sm", tone: "primary" })
								.attrs({ "aria-label": t(h, "memory.approveText", { text: e.text }) })
								.disabled(!may(p, "approve", e.id))
								.on("click", MemoryViewerMessage.ClickedApprove({ entry: e.id }))
								.children(ButtonLabel(h, busy("approve", e.id), t(h, "memory.approve"), t(h, "memory.approving"))),
						e.state === "proposed" &&
							p.can.includes("approve") &&
							Button(h, { size: "sm" })
								.attrs({ "aria-label": t(h, "memory.rejectText", { text: e.text }) })
								.disabled(!may(p, "approve", e.id))
								.on("click", MemoryViewerMessage.ClickedReject({ entry: e.id }))
								.children(t(h, "memory.reject")),
						e.state === "remembered" &&
							e.readOnly === undefined &&
							editing === null &&
							p.can.includes("correct") &&
							Button(h, { size: "sm", emphasis: "ghost" })
								.attrs({ "aria-label": t(h, "memory.correctText", { text: e.text }) })
								.disabled(!canStartCorrection(model, p, e.id))
								.on("click", MemoryViewerMessage.ClickedCorrect({ entry: e.id }))
								.children(ButtonLabel(h, busy("correct", e.id), t(h, "memory.correct"), t(h, "memory.saving"))),
						e.state === "remembered" &&
							e.readOnly === undefined &&
							p.can.includes("forget") &&
							Button(h, { size: "sm", emphasis: "ghost", tone: "danger" })
								.attrs({ "aria-label": t(h, "memory.forgetText", { text: e.text }) })
								.disabled(!may(p, "forget", e.id))
								.on("click", MemoryViewerMessage.ClickedForget({ entry: e.id }))
								.children(ButtonLabel(h, busy("forget", e.id), t(h, "memory.forget"), t(h, "memory.forgetting"))),
						),
					),
				)
		}

		const body =
			p.status === "loading"
				? SkeletonList(h, { label: t(h, "memory.loadingLabel", { label: p.label.toLowerCase() }), shape: "rows", count: 4 })
				: p.entries.length === 0
					? EmptyState(h, p.empty ?? { title: t(h, "memory.nothingRememberedYet") })
					: page.shown === 0
						? h.div.attrs(sx(styles.row)).children(
								h.p.attrs({ role: "status", ...sx(styles.sub) }).children(t(h, "memory.nothingRememberedMatchesQuery", { query: model.query.trim() })),
								Button(h, { size: "sm", emphasis: "ghost" }).on("click", MemoryViewerMessage.ClickedClearQuery()).children(t(h, "memory.clearSearch")),
							)
						: h.div.attrs(sx(styles.wrap)).children(
							proposed.length > 0 &&
								h.section
									.key("review")
									.attrs({ "aria-label": t(h, "memory.toReview"), ...sx(styles.group) })
									.children(
										h.h4.attrs(sx(styles.groupHead)).children(t(h, "memory.toReviewLength", { length: page.review })),
										h.ul.attrs(sx(styles.list)).children(...proposed.map(entryView)),
									),
							...groups.map((g, i) =>
								h.section
									.key(g.name ?? `group-${i}`)
									.attrs({ "aria-label": g.name ?? t(h, "memory.remembered"), ...sx(styles.group) })
									.children(
										g.name !== undefined && h.h4.attrs(sx(styles.groupHead)).children(g.name),
										h.ul.attrs(sx(styles.list)).children(...g.entries.map(entryView)),
									),
							),
							LoadMore(h, { hasMore: page.more > 0, onMore: MemoryViewerMessage.ClickedMore(), label: t(h, "memory.showMore", { count: page.next }) }),
						)

		const hidden = p.hideLabel === true
		const heading = h.h3
			.ref(Heading)
			.attrs({ id: `memory-${p.id}-title`, tabindex: "-1", ...sx(styles.h, hidden && visuallyHidden) })
			.children(p.label)
		return h.section.attrs({ "aria-labelledby": `memory-${p.id}-title`, ...sx(styles.wrap) }).children(
			// a hidden heading with nothing beside it stands alone, so no empty row opens a gap
			h.header.key("head").attrs(sx(styles.head, hidden && p.memory === undefined && visuallyHidden)).children(
				h.div
					.attrs(sx(styles.headText))
					.children(
						heading,
						p.memory?.note !== undefined && h.p.attrs(sx(styles.sub)).children(p.memory.note),
					),
				p.memory !== undefined &&
					h.label.attrs(sx(styles.switch)).children(
						h.input
							.attrs({ type: "checkbox", role: "switch", ...sx(styles.toggle) })
							.checked(p.memory.state === "on")
							.disabled(!canSwitch(p))
							.on("change", ({ checked }) => MemoryViewerMessage.ToggledMemory({ on: checked })),
						p.memory.label ?? t(h, "memory.useMemory"),
						p.memory.state === "locked" && StatusBadge(h, { tone: "neutral", label: t(h, "memory.locked") }),
					),
			),
			p.notice !== undefined && h.div.key("notice").children(Callout(h, p.notice, p.notice.text)),
			(p.refusal ?? null) !== null && h.div.key("refusal").children(Callout(h, { tone: "danger" }, p.refusal ?? "")),
			correctionHidden(model, p) &&
				h.div.key("hidden-correction").attrs(sx(styles.row)).children(
					h.p.attrs({ role: "status", ...sx(styles.sub) }).children(
						saving ? t(h, "memory.savingCorrection") : t(h, "memory.returnToTheOriginal"),
					),
					Button(h, { size: "sm", emphasis: "ghost" })
						.disabled(saving)
						.on("click", MemoryViewerMessage.ClickedCancelCorrection({ entry: model.editing?.id }))
						.children(t(h, "memory.cancelCorrection")),
				),
			(p.entries.length > 0 || p.can.includes("import")) &&
				p.status !== "loading" &&
				h.div.key("tools").attrs(sx(styles.tools)).children(
					p.entries.length > 0 &&
						h.input
							.ref(Search)
							.attrs({
								type: "search",
								placeholder: t(h, "memory.searchMemory"),
								"aria-label": t(h, "memory.searchMemory"),
								...sx(field.input, styles.search),
							})
							.value(model.query)
							.on("input", ({ value }) => MemoryViewerMessage.UpdatedQuery({ query: value }))
							.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? MemoryViewerMessage.ClickedClearQuery() : undefined)),
					p.can.includes("import") &&
						// a label styled as a button: the native file picker, reachable by keyboard
						h.label.attrs(sx(...buttonStyle({ size: "sm", emphasis: "outline" }), styles.importLabel)).children(
							pending?.action === "import" ? t(h, "memory.importing") : t(h, "memory.importNotes"),
							h.input
								.key(`import-${p.entries.length}`)
								.attrs({ type: "file", multiple: "", accept: ".md,.txt,.json,text/markdown,text/plain,application/json", ...sx(styles.fileInput) })
								.disabled(!idle(p))
								.on("change", ({ files }) => MemoryViewerMessage.PickedImport({ files: [...files] })),
						),
				),
			h.div.key("body").children(body),
			p.can.includes("reset") &&
				(resetCount(p) ?? 1) > 0 &&
				h.div
					.key("reset")
					.attrs(sx(styles.danger))
					.children(
						h.p.attrs(sx(styles.meta)).children(p.resetText ?? t(h, "memory.resetRemovesEverythingRemembered")),
						Button(h, { size: "sm", tone: "danger", emphasis: "outline" })
							.disabled(!canReset(p))
							.on("click", MemoryViewerMessage.ClickedReset())
							.children(ButtonLabel(h, pending?.action === "reset", t(h, "memory.resetMemory"), t(h, "memory.resetting"))),
					),
			ConfirmDialog(h, {
				open: forgetting !== undefined || model.resetting > 0,
				title:
					forgetting !== undefined ? t(h, "memory.forgetThis") : (model.resetting === 1 ? t(h, "memory.resetAllMemory") : t(h, "memory.areYouSureThis")),
				description:
					forgetting !== undefined
						? `“${forgetting.text}” The agent won't use it again.`
						: model.resetting === 1
							? (p.resetText ?? "Everything remembered here is removed.")
							: resetDescription(h, p),
				confirmDisabled: forgetting === undefined && hasResetScope(p) && !canReset(p),
				confirmLabel: forgetting !== undefined ? t(h, "memory.forget") : (model.resetting === 1 ? t(h, "memory.continue") : t(h, "memory.resetMemory")),
				onCancel: MemoryViewerMessage.ClickedCancel(),
				onConfirm:
					forgetting !== undefined
						? MemoryViewerMessage.ConfirmedForget()
						: model.resetting === 1
							? MemoryViewerMessage.ContinuedReset()
							: MemoryViewerMessage.ConfirmedReset(),
			}),
		)
	},
})
