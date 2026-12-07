import { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { formatTime } from "./domain/Time.ts"
import { liveRegion, sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { countLabel, labels, localeOf, timeZoneOf } from "./Locale.ts"
import { checkpointsLabels } from "./locale/en/checkpoints.ts"
import {
	showsFork,
	showsRestore,
	checkpointName,
	CheckpointsLogic,
	CheckpointsMessage,
	confirmText,
	newestFirst,
	pendingRequest,
	refusalFor,
	summaryOf,
} from "./Checkpoints.core.ts"

export {
	Checkpoint,
	CheckpointsEvents,
	CheckpointsLogic,
	CheckpointsMessage,
	type CheckpointsProps,
	CheckpointsProps as CheckpointsPropsSchema,
} from "./Checkpoints.core.ts"

const { t } = labels(checkpointsLabels)

// Checkpoints: an agent's worktree after each turn, newest first, on a rail. Each says what was
// asked, how many files differ from the base and when; the one the files are at is marked Current.
// Restore asks in place before it goes and says later checkpoints stay; Fork starts new work there.
//
//   Checkpoints(h, { props: { id: w.id, checkpoints, current: "c3", can: ["restore", "fork"] },
//     onEmit: { RequestedRestore: ..., RequestedFork: ... } })

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	summary: { margin: 0, fontSize: font.sm, color: color.muted },
	warn: { color: color.warning },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	item: { display: "grid", gridTemplateColumns: "16px minmax(0, 1fr)", columnGap: space.md, minWidth: 0 },
	rail: { position: "relative", display: "flex", justifyContent: "center" },
	line: { position: "absolute", insetBlock: 0, insetInlineStart: "50%", inlineSize: stroke.hairline, backgroundColor: color.line, transform: "translateX(-50%)" },
	lineFirst: { insetBlockStart: 14 },
	lineLast: { blockSize: 14, insetBlockEnd: "auto" },
	dot: {
		position: "relative", marginBlockStart: 9, inlineSize: 9, blockSize: 9, borderRadius: corner.pill, boxSizing: "border-box",
		borderWidth: 1.5, borderStyle: "solid", borderColor: color.lineStrong, backgroundColor: color.panel,
	},
	dotCurrent: { borderColor: color.accent, backgroundColor: color.accent },
	body: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, paddingBlock: space.xs, paddingBlockEnd: space.md },
	head: { display: "flex", alignItems: "baseline", gap: space.sm, minWidth: 0 },
	name: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg, whiteSpace: "nowrap" },
	current: { paddingInline: space.xs, borderRadius: corner.pill, fontSize: font.xs, fontWeight: weight.medium, color: color.accent, backgroundColor: tint.accentSoft },
	when: { marginInlineStart: "auto", flexShrink: 0, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	prompt: {
		margin: 0, fontSize: font.sm, color: color.muted, overflowWrap: "anywhere",
		display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
	},
	files: { fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums" },
	actions: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.xs, paddingBlockStart: space.xxs },
	// a bare Fork alone lines its text up with the row's
	ghostFirst: { marginInlineStart: `calc(-1 * ${space.md})` },
	confirm: {
		display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, marginBlockStart: space.xs, padding: space.sm,
		borderRadius: corner.control, backgroundColor: color.raised,
	},
	confirmText: { flexGrow: 1, flexBasis: "14rem", minWidth: 0, margin: 0, fontSize: font.sm, color: color.fg },
	refusal: { margin: 0, fontSize: font.xs, color: color.danger },
	enter: { animationName: stylex.keyframes({ from: { opacity: 0, transform: "translateY(-2px)" }, to: { opacity: 1, transform: "none" } }), animationDuration: motion.fast, animationTimingFunction: motion.easeOut },
})

const CancelButton = /* @__PURE__ */ Html.ref("Checkpoints.cancel", "button")
const RestoreButton = /* @__PURE__ */ Html.ref("Checkpoints.restore", "button")
const silent = () => Component.noop

export const Checkpoints = /* @__PURE__ */ Html.component(CheckpointsLogic).make({
	// the core decided; the browser moves focus into the question and back to the button that asked it
	update: {
		ClickedRestore: ($, { checkpoint }) => ($.model.confirming === checkpoint ? $.run(HtmlCommand.focus(CancelButton, silent)) : $.model),
		ClickedCancelRestore: ($) => ($.model.asked === null ? $.model : $.run(HtmlCommand.focus(RestoreButton.at($.model.asked), silent))),
	},
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const timeZone = timeZoneOf(h, props.timeZone)
		const rows = newestFirst(props.checkpoints)
		const summary = summaryOf(h, props)
		const pending = pendingRequest(props)
		const warn = props.dirty === true && props.blocked === undefined && rows.length > 0
		return h.section.attrs({ "aria-label": props.label ?? t(h, "checkpoints.checkpoints"), ...sx(styles.root) }).children(
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.summary, warn && styles.warn) }).children(summary),
			rows.length > 0 && h.ol.attrs(sx(styles.list)).children(rows.map((c, i) => {
				const name = checkpointName(h, c)
				const isCurrent = c.id === props.current
				const confirming = model.confirming === c.id
				const refusal = refusalFor(props, c.id)
				const restoring = pending === `restore:${c.id}`
				const forking = pending === `fork:${c.id}`
				const restorable = showsRestore(props, c.id)
				const forkable = showsFork(props)
				const held = pending !== null
				const start = c.turn === 0
				return h.li.key(c.id).attrs({ "aria-current": isCurrent ? "true" : undefined, ...sx(styles.item) }).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.rail) }).children(
						rows.length > 1 && h.span.attrs(sx(styles.line, i === 0 && styles.lineFirst, i === rows.length - 1 && styles.lineLast)),
						h.span.attrs(sx(styles.dot, isCurrent && !props.dirty && styles.dotCurrent)),
					),
					h.div.attrs(sx(styles.body)).children(
						h.div.attrs(sx(styles.head)).children(
							h.h3.attrs(sx(styles.name)).children(name),
							isCurrent && props.dirty !== true && h.span.attrs(sx(styles.current)).children(t(h, "checkpoints.current")),
							c.at !== undefined && h.time.attrs({ datetime: c.at, ...sx(styles.when) }).children(formatTime(c.at, { locale, timeZone }, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })),
						),
						c.prompt !== undefined && c.prompt !== "" && h.p.attrs({ title: c.prompt, ...sx(styles.prompt) }).children(c.prompt),
						h.span.attrs(sx(styles.files)).children(c.files === 0 ? t(h, "checkpoints.noChanges") : countLabel(h, c.files, "file", locale)),
						confirming
							? h.div.attrs({ role: "group", "aria-label": name, ...sx(styles.confirm, styles.enter) })
								.on("keydown", ({ key }) => (key === "Escape" ? CheckpointsMessage.ClickedCancelRestore() : undefined))
								.children(
									h.p.attrs(sx(styles.confirmText)).children(confirmText(h, c)),
									h.button.ref(CancelButton).attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
										.on("click", CheckpointsMessage.ClickedCancelRestore())
										.children(t(h, "checkpoints.cancel")),
									h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", tone: "primary" })) })
										.on("click", CheckpointsMessage.ClickedConfirmRestore())
										.children(t(h, "checkpoints.restore")),
								)
							: (restorable || forkable) && h.div.attrs(sx(styles.actions, !restorable && styles.ghostFirst)).children(
								restorable && h.button.ref(RestoreButton.at(c.id))
									.attrs({
										type: "button",
										"aria-label": start ? t(h, "checkpoints.restoreStart") : t(h, "checkpoints.restoreTurn", { n: String(c.turn) }),
										"aria-disabled": held ? "true" : undefined,
										...sx(...buttonStyle({ size: "sm", emphasis: "outline" })),
									})
									.on("click", CheckpointsMessage.ClickedRestore({ checkpoint: c.id }))
									.children(ButtonLabel(h, restoring, t(h, "checkpoints.restore"), t(h, "checkpoints.restoring"))),
								forkable && h.button
									.attrs({
										type: "button",
										"aria-label": start ? t(h, "checkpoints.forkStart") : t(h, "checkpoints.forkTurn", { n: String(c.turn) }),
										"aria-disabled": held ? "true" : undefined,
										...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })),
									})
									.on("click", CheckpointsMessage.ClickedFork({ checkpoint: c.id }))
									.children(ButtonLabel(h, forking, t(h, "checkpoints.fork"), t(h, "checkpoints.forking"))),
							),
						refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
					),
				)
			})),
		)
	},
})
