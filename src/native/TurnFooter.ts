import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { formatCost, formatNumber, formatTokenCount, middleTruncate } from "../domain/Format.ts"
import { formatElapsed } from "../domain/Time.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { turnFooterLabels } from "../locale/en/turnFooter.ts"
import { RunClockLogic, runElapsed } from "../RunClock.core.ts"
import { CopyButton } from "./CopyButton.ts"
import { Icon } from "./Icon.ts"
import { a11yState } from "./AccessibilityState.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

const { t } = labels(turnFooterLabels)

// The line under an agent's turn on a phone, as in the browser's TurnFooter.ts: how long it worked and
// when it finished, the model, tokens and cost, then a chip for each file it changed and "+N more".
// While the turn runs it says so, counting up each second. Chips open a file when the app can. Copy needs the app's clipboard
// (see CopyButton.ts). With `quoted` a Quote, and with `branched` a Branch, follow it, as in the browser.
// With `rated`, a thumb up and down follow; pressing the one given takes it back.
//
//   TurnFooter(h, { key: turn.id, elapsed: 70_000, at: turn.endedAt, tokens: 18_600, cost: 0.42, files,
//     openedFile: (path) => Msg.OpenedTurnFile({ path }) })

/** A person's thumb on a turn. */
export type TurnRating = "up" | "down"

export interface TurnFooterFile {
	readonly path: string
	readonly additions: number
	readonly deletions: number
}

export interface TurnFooterOptions<M> {
	/** names the footer's Copy button among others on the screen */
	readonly key: string
	/** milliseconds the turn ran, or has run so far */
	readonly elapsed: number
	/** when it finished, as an ISO time; left out while it runs */
	readonly at?: string | undefined
	readonly state?: "running" | "done" | "stopped" | "failed" | undefined
	readonly timeZone?: string | undefined
	readonly locale?: string | undefined
	/** tokens the turn used, in and out together */
	readonly tokens?: number | undefined
	/** what the tokens cost, in dollars */
	readonly cost?: number | undefined
	/** the model that answered, by name */
	readonly model?: string | undefined
	readonly files?: ReadonlyArray<TurnFooterFile> | undefined
	/** file chips before "+N more"; 2 by default */
	readonly limit?: number | undefined
	/** the answer's text, for Copy */
	readonly copy?: string | undefined
	/** pressing a file's chip */
	readonly openedFile?: ((path: string) => M) | undefined
	/** the person's thumb on the turn */
	readonly rating?: TurnRating | undefined
	/** pressing a thumb; "none" takes it back. No thumbs when left out */
	readonly rated?: ((rating: TurnRating | "none") => M) | undefined
	/** pressing Quote: the app adds the answer to its composer's quotes. No Quote when left out */
	readonly quoted?: M | undefined
	/** pressing Branch: the app starts a new chat from this turn. No Branch when left out */
	readonly branched?: M | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.sm },
	facts: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	running: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	runningText: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	stopped: { color: t.color.warning },
	failed: { color: t.color.danger },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	chip: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.chip + t.space.md, maxWidth: "100%", paddingHorizontal: t.space.sm, borderRadius: t.corner.tag, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	pressed: { backgroundColor: t.color.hover },
	name: { ...t.type.code, fontSize: t.font.xs, flexShrink: 1, color: t.color.muted },
	added: { ...t.type.meta, color: t.color.success, fontVariant: ["tabular-nums"] },
	removed: { ...t.type.meta, color: t.color.danger, fontVariant: ["tabular-nums"] },
	more: { ...t.type.meta, color: t.color.muted },
	end: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	thumb: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	thumbOn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, backgroundColor: t.color.selected },
} as const))

const timeOf = (iso: string, timeZone: string | undefined, locale: string | undefined) =>
	new Date(iso).toLocaleTimeString(locale ?? "en-US", { hour: "numeric", minute: "2-digit", ...(timeZone === undefined ? {} : { timeZone }) })

/** "Working · 12s", counting up each second. */
const RunClock = /* @__PURE__ */ Native.component(RunClockLogic).make({
	view: (h, model) => h.text.style(styles(themeOf(h)).runningText).children(t(h, "turnFooter.workingFormatelapsed", { formatElapsed: formatElapsed(runElapsed(model, h.props)) })),
})

const thumb = <M>(h: Native.H<M>, kind: TurnRating, o: TurnFooterOptions<M>, rated: (rating: TurnRating | "none") => M) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const on = o.rating === kind
	return Pressable(h, { onPress: rated(on ? "none" : kind), props: { ...pressFeedback(s.pressed) } }).key(kind)
		.style(on ? s.thumbOn : s.thumb)
		.prop("role", "button")
		.prop("accessibilityLabel", kind === "up" ? t(h, "turnFooter.goodTurn") : t(h, "turnFooter.badTurn"))
		.prop("accessibilityState", a11yState({ selected: on }))
		.children(Icon(h, kind === "up" ? "thumbUp" : "thumbDown", { size: 16, color: on ? theme.color.fg : theme.color.faint }))
}

const action = <M>(h: Native.H<M>, icon: "quote" | "branch", label: string, message: M) => {
	const theme = themeOf(h)
	const s = styles(theme)
	return Pressable(h, { onPress: message, props: { ...pressFeedback(s.pressed) } }).key(icon)
		.style(s.thumb)
		.prop("role", "button")
		.prop("accessibilityLabel", label)
		.children(Icon(h, icon, { size: 16, color: theme.color.faint }))
}

export const TurnFooter = <M>(h: Native.H<M>, o: TurnFooterOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const read = localeRead(h)
	const locale = o.locale ?? read?.locale
	const timeZone = o.timeZone ?? read?.timeZone
	const state = o.state ?? "done"
	const files = o.files ?? []
	const limit = Math.max(0, o.limit ?? 2)
	const shown = files.slice(0, limit)
	const rest = files.slice(limit)
	const sum = (key: "additions" | "deletions") => rest.reduce((n, f) => n + f[key], 0)
	const stat = (additions: number, deletions: number) => [
		additions > 0 && h.text.style(s.added).children(`+${formatNumber(additions, locale)}`),
		deletions > 0 && h.text.style(s.removed).children(`−${formatNumber(deletions, locale)}`),
	]
	const facts = state === "running"
		? null
		: [
			state === "stopped" ? t(h, "turnFooter.stoppedAfterFormatelapsed", { formatElapsed: formatElapsed(o.elapsed) })
				: state === "failed" ? t(h, "turnFooter.failedAfterFormatelapsed", { formatElapsed: formatElapsed(o.elapsed) })
				: formatElapsed(o.elapsed),
			o.at === undefined ? null : timeOf(o.at, timeZone, locale),
			o.model ?? null,
			o.tokens === undefined ? null : `${formatTokenCount(o.tokens)} ${new Intl.PluralRules(locale).select(o.tokens) === "one" ? t(h, "turnFooter.token") : t(h, "turnFooter.tokens")}`,
			o.cost === undefined ? null : formatCost(o.cost, locale),
		].filter((f) => f !== null)
	const chip = (file: TurnFooterFile) => {
		const name = file.path.split("/").at(-1) ?? file.path
		const words = `${file.path}, ${file.additions} added, ${file.deletions} removed`
		const body = [h.text.style(s.name).prop("numberOfLines", 1).children(middleTruncate(name, 24)), ...stat(file.additions, file.deletions)]
		return o.openedFile === undefined
			? h.view.key(file.path).style(s.chip).prop("accessible", true).prop("accessibilityLabel", words).children(...body)
			: Pressable(h, { onPress: o.openedFile(file.path), props: { ...pressFeedback(s.pressed) } }).key(file.path).style(s.chip)
				.prop("role", "button").prop("accessibilityLabel", t(h, "turnFooter.openPath", { path: file.path })).children(...body)
	}
	return h.view.style(s.root).children(
		state === "running"
			// the clock's every second isn't read out: the row reads the host's measure
			? h.view.style(s.running).prop("accessible", true).prop("accessibilityLabel", t(h, "turnFooter.workingFormatelapsed", { formatElapsed: formatElapsed(o.elapsed) })).prop("accessibilityLiveRegion", "polite").children(
				Icon(h, "clock", { size: 13, color: theme.color.info }),
				RunClock(h, { key: `clock:${o.key}`, props: { elapsed: o.elapsed } }),
			)
			: h.text.style({ ...s.facts, ...(state === "stopped" ? s.stopped : state === "failed" ? s.failed : {}) }).children((facts ?? []).join(" · ")),
		files.length > 0 && h.view.style(s.chips).prop("accessibilityLabel", t(h, "turnFooter.filesChangedInThis")).children(
			...shown.map(chip),
			rest.length > 0 && h.view.style(s.chip).prop("accessible", true).prop("accessibilityLabel", `${countLabel(h, rest.length, "file", locale)} more`).children(
				h.text.style(s.more).children(t(h, "turnFooter.formatnumberMore", { formatNumber: formatNumber(rest.length, locale) })),
				...stat(sum("additions"), sum("deletions")),
			),
		),
		state !== "running" && (o.copy !== undefined || o.rated !== undefined || o.quoted !== undefined || o.branched !== undefined) && h.view.style(s.end).children(
			o.copy !== undefined && CopyButton(h, { key: `copy:${o.key}`, props: { value: o.copy, label: t(h, "turnFooter.copy"), accessibleName: "Copy the answer", emphasis: "ghost" } }),
			o.quoted !== undefined && action(h, "quote", t(h, "turnFooter.quote"), o.quoted),
			o.branched !== undefined && action(h, "branch", t(h, "turnFooter.branch"), o.branched),
			o.rated !== undefined && thumb(h, "up", o, o.rated),
			o.rated !== undefined && thumb(h, "down", o, o.rated),
		),
	)
}
