import * as Native from "@effect/ui-native/Native"
import {
	canReset, canStartCorrection, canSubmit, canSwitch, correctionHidden, entryOf, hasResetScope, type MemoryEntry, memoryMatches, MemoryViewerLogic,
	MemoryViewerMessage, may, resetCount, resetDescription, savingCorrection,
} from "../Memory.core.ts"
import { formatDateTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { memoryLabels } from "../locale/en/memory.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { EmptyState } from "./EmptyState.ts"
import { SkeletonList } from "./Skeleton.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(memoryLabels)

// What an agent remembers, on a phone: the same rules as the browser's (../Memory.core.ts). Proposed
// entries wait at the top with Approve and Reject; the rest sit under their groups, each with
// Correct (in place) and Forget (after a confirmation that quotes it). The memory switch heads the
// list and reset sits at the end, asked twice. Importing notes from files stays in the browser.

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	head: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	headText: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.cardTitle, color: t.color.fg },
	sub: { ...t.type.meta, color: t.color.muted },
	group: { gap: t.space.xs },
	groupHead: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold, paddingBottom: t.space.xs, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	entry: { gap: t.space.sm, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	proposed: { paddingHorizontal: t.space.lg, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised, marginVertical: t.space.xs },
	text: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.faint },
	readOnly: { ...t.type.meta, color: t.color.faint, fontStyle: "italic" },
	error: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	reset: { gap: t.space.sm, paddingTop: t.space.lg, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
} as const))

export const MemoryViewer = Native.component(MemoryViewerLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const read = localeRead(h)
		const where = { timeZone: props.timeZone, locale: props.locale ?? read?.locale ?? "en-US" }
		const pending = props.pending ?? null
		const busy = (action: string, entry: string) => pending?.action === action && pending.entry === entry
		const forgetting = model.forgetting === null ? undefined : entryOf(props, model.forgetting)
		const shown = props.entries.filter((e) => memoryMatches(e, model.query))
		const proposed = shown.filter((e) => e.state === "proposed")
		const groups: Array<{ readonly name: string | undefined; readonly entries: Array<MemoryEntry> }> = []
		for (const e of shown.filter((x) => x.state === "remembered")) {
			const found = groups.find((g) => g.name === e.group)
			if (found !== undefined) found.entries.push(e)
			else groups.push({ name: e.group, entries: [e] })
		}

		const entryView = (e: MemoryEntry) => {
			const editing = model.editing?.id === e.id ? model.editing : null
			const saving = editing?.tracking?.request != null
			const refusal = editing?.tracking?.refusal
			const meta = [e.source?.label, e.author, e.savedAt === undefined ? undefined : formatDateTime(e.savedAt, where)].filter((x) => x !== undefined)
			return h.view.key(e.id).style({ ...s.entry, ...(e.state === "proposed" ? s.proposed : {}) }).prop("testID", `memory-${e.id}`).children(
				editing === null
					? h.text.style(s.text).prop("selectable", true).children(e.text)
					: h.view.style(s.group).children(
							TextField(h, {
								key: `draft-${e.id}`,
								label: t(h, "memory.whatItShouldRemember"),
								value: editing.draft,
								multiline: true,
								disabled: saving,
								onChange: (text) => MemoryViewerMessage.UpdatedDraft({ text }),
								testID: `memory-${e.id}-draft`,
							}),
							refusal != null && h.text.style(s.error).prop("role", "alert").children(refusal),
							h.view.style(s.actions).children(
								Button(h, { label: t(h, "memory.save"), size: "sm", tone: "primary", busy: saving, busyLabel: t(h, "memory.saving"), disabled: !saving && !canSubmit(model, props), onPress: MemoryViewerMessage.SubmittedCorrection() }),
								Button(h, { label: t(h, "memory.cancel"), size: "sm", emphasis: "ghost", disabled: saving, onPress: MemoryViewerMessage.ClickedCancelCorrection({ entry: e.id }) }),
							),
						),
				e.error !== undefined && h.text.style(s.error).prop("role", "alert").children(e.error),
				meta.length > 0 && h.text.style(s.meta).children(meta.join(" · ")),
				e.readOnly !== undefined && h.text.style(s.readOnly).children(e.readOnly),
				editing === null && h.view.style(s.actions).children(
					e.state === "proposed" && props.can.includes("approve") && Button(h, {
						label: t(h, "memory.approve"), size: "sm", tone: "primary", busy: busy("approve", e.id), busyLabel: t(h, "memory.approving"),
						disabled: !may(props, "approve", e.id), onPress: MemoryViewerMessage.ClickedApprove({ entry: e.id }),
					}).prop("accessibilityLabel", t(h, "memory.approveText", { text: e.text })),
					e.state === "proposed" && props.can.includes("approve") && Button(h, {
						label: t(h, "memory.reject"), size: "sm", emphasis: "outline",
						disabled: !may(props, "approve", e.id), onPress: MemoryViewerMessage.ClickedReject({ entry: e.id }),
					}).prop("accessibilityLabel", t(h, "memory.rejectText", { text: e.text })),
					e.state === "remembered" && e.readOnly === undefined && props.can.includes("correct") && Button(h, {
						label: t(h, "memory.correct"), size: "sm", emphasis: "ghost", busy: busy("correct", e.id), busyLabel: t(h, "memory.saving"),
						disabled: !canStartCorrection(model, props, e.id), onPress: MemoryViewerMessage.ClickedCorrect({ entry: e.id }),
					}).prop("accessibilityLabel", t(h, "memory.correctText", { text: e.text })),
					e.state === "remembered" && e.readOnly === undefined && props.can.includes("forget") && Button(h, {
						label: t(h, "memory.forget"), size: "sm", emphasis: "ghost", tone: "danger", busy: busy("forget", e.id), busyLabel: t(h, "memory.forgetting"),
						disabled: !may(props, "forget", e.id), onPress: MemoryViewerMessage.ClickedForget({ entry: e.id }),
					}).prop("accessibilityLabel", t(h, "memory.forgetText", { text: e.text })),
				),
			)
		}

		const body = props.status === "loading"
			? SkeletonList(h, { label: t(h, "memory.loadingLabel", { label: props.label.toLowerCase() }), shape: "rows", count: 4 })
			: props.entries.length === 0
				? EmptyState(h, { title: props.empty?.title ?? t(h, "memory.nothingRememberedYet"), ...(props.empty?.hint === undefined ? {} : { hint: props.empty.hint }), density: "compact" })
				: shown.length === 0
					? h.view.style(s.group).children(
							h.text.style(s.sub).prop("accessibilityLiveRegion", "polite").children(t(h, "memory.nothingRememberedMatchesQuery", { query: model.query.trim() })),
							h.view.style(s.actions).children(Button(h, { label: t(h, "memory.clearSearch"), size: "sm", emphasis: "ghost", onPress: MemoryViewerMessage.ClickedClearQuery() })),
						)
					: h.view.style(s.root).children(
							proposed.length > 0 && h.view.key("review").style(s.group).children(
								h.text.style(s.groupHead).prop("role", "heading").children(t(h, "memory.toReviewLength", { length: proposed.length })),
								...proposed.map(entryView),
							),
							...groups.map((g, i) => h.view.key(g.name ?? `group-${i}`).style(s.group).children(
								g.name !== undefined && h.text.style(s.groupHead).prop("role", "heading").children(g.name),
								...g.entries.map(entryView),
							)),
						)

		return h.view.style(s.root).prop("testID", `memory-${props.id}`).children(
			// the screen's bar names the list when the label is hidden, so the head shows only what's beside it
			(props.hideLabel !== true || props.memory !== undefined) && h.view.style(s.head).children(
				h.view.style(s.headText).children(
					props.hideLabel !== true && h.text.style(s.title).prop("role", "heading").children(props.label),
					props.memory?.note !== undefined && h.text.style(s.sub).children(props.memory.note),
				),
				props.memory !== undefined && props.memory.state === "locked" && StatusBadge(h, { tone: "neutral", label: t(h, "memory.locked") }),
			),
			props.memory !== undefined && Switch(h, {
				key: "memory-switch",
				checked: props.memory.state === "on",
				disabled: !canSwitch(props),
				label: props.memory.label ?? t(h, "memory.useMemory"),
				onToggle: (on) => MemoryViewerMessage.ToggledMemory({ on }),
			}),
			props.notice !== undefined && Callout(h, { tone: props.notice.tone, ...(props.notice.href === undefined ? {} : { href: props.notice.href }), ...(props.notice.linkLabel === undefined ? {} : { linkLabel: props.notice.linkLabel }) }, props.notice.text),
			(props.refusal ?? null) !== null && Callout(h, { tone: "danger" }, props.refusal ?? ""),
			correctionHidden(model, props) && h.view.style(s.group).children(
				h.text.style(s.sub).prop("accessibilityLiveRegion", "polite").children(savingCorrection(model) ? t(h, "memory.savingCorrection") : t(h, "memory.returnToTheOriginal")),
				h.view.style(s.actions).children(Button(h, { label: t(h, "memory.cancelCorrection"), size: "sm", emphasis: "ghost", disabled: savingCorrection(model), onPress: MemoryViewerMessage.ClickedCancelCorrection({}) })),
			),
			props.entries.length > 0 && props.status !== "loading" && TextField(h, {
				key: "memory-search",
				label: t(h, "memory.searchMemory"),
				value: model.query,
				placeholder: t(h, "memory.searchMemory"),
				returnKey: "search",
				autoCapitalize: "none",
				onChange: (query) => MemoryViewerMessage.UpdatedQuery({ query }),
				testID: `memory-${props.id}-search`,
			}),
			body,
			props.can.includes("reset") && (resetCount(props) ?? 1) > 0 && h.view.style(s.reset).children(
				h.text.style(s.meta).children(props.resetText ?? t(h, "memory.resetRemovesEverythingRemembered")),
				h.view.style(s.actions).children(Button(h, {
					label: t(h, "memory.resetMemory"), size: "sm", tone: "danger", emphasis: "outline", busy: pending?.action === "reset", busyLabel: t(h, "memory.resetting"),
					disabled: !canReset(props), onPress: MemoryViewerMessage.ClickedReset(),
				})),
			),
			ConfirmDialog(h, {
				key: "memory-confirm",
				open: forgetting !== undefined || model.resetting > 0,
				title: forgetting !== undefined ? t(h, "memory.forgetThis") : model.resetting === 1 ? t(h, "memory.resetAllMemory") : t(h, "memory.areYouSureThis"),
				description: forgetting !== undefined
					? `“${forgetting.text}” The agent won't use it again.`
					: model.resetting === 1 ? (props.resetText ?? "Everything remembered here is removed.") : resetDescription(h, props),
				confirmDisabled: forgetting === undefined && hasResetScope(props) && !canReset(props),
				confirmLabel: forgetting !== undefined ? t(h, "memory.forget") : model.resetting === 1 ? t(h, "memory.continue") : t(h, "memory.resetMemory"),
				onCancel: MemoryViewerMessage.ClickedCancel(),
				onConfirm: forgetting !== undefined ? MemoryViewerMessage.ConfirmedForget() : model.resetting === 1 ? MemoryViewerMessage.ContinuedReset() : MemoryViewerMessage.ConfirmedReset(),
			}),
		)
	},
})
