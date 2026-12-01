import type { View } from "@effect/ui"
import type { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../Button.ts"
import { Dialog, DialogFooter, DialogHeader } from "../Dialog.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, space } from "../tokens.stylex.ts"
import { Tone } from "../variants.ts"

// Small pieces the automation and agent-configuration kit share: a status badge, a notice banner for
// refusals and read-only reasons, a confirm dialog for destructive actions, and Intl formatting for
// times, durations and amounts.

/** A banner: why something is read-only, paused or refused, with an optional next step. */
export const Notice = Schema.Struct({
	tone: Tone,
	text: Schema.String,
	/** a link to the setting or page that would fix it */
	href: Schema.optional(Schema.String),
	linkLabel: Schema.optional(Schema.String),
})
export type Notice = typeof Notice.Type

/** An amount with its unit: 3 tasks, 12 credits, or money with an ISO 4217 currency. */
export const Amount = Schema.Union([
	Schema.Struct({ value: Schema.Number, unit: Schema.String }),
	Schema.Struct({ value: Schema.Number, currency: Schema.String }),
])
export type Amount = typeof Amount.Type

const styles = stylex.create({
	badge: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		flexShrink: 0,
		height: 20,
		paddingInline: space.sm,
		borderRadius: radius.full,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontSize: font.xs,
		fontWeight: 500,
		whiteSpace: "nowrap",
		lineHeight: 1,
		fontVariantNumeric: "tabular-nums",
	},
	dot: { width: 6, height: 6, borderRadius: radius.full, flexShrink: 0 },
	notice: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "baseline",
		gap: space.md,
		margin: 0,
		paddingInline: space.lg,
		paddingBlock: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontSize: font.sm,
		lineHeight: 1.45,
		color: color.fg,
	},
	link: {
		color: color.accent,
		textUnderlineOffset: 2,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	sr: {
		position: "absolute",
		width: 1,
		height: 1,
		margin: -1,
		padding: 0,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
		borderWidth: 0,
	},
})

// Pills stay neutral; the tone shows in the dot.
const tint = stylex.create({
	neutral: { color: color.muted },
	accent: { color: color.fg },
	danger: { color: color.fg },
	warning: { color: color.fg },
	success: { color: color.fg },
	info: { color: color.fg },
})

const dotTone = stylex.create({
	neutral: { backgroundColor: color.muted },
	accent: { backgroundColor: color.accent },
	danger: { backgroundColor: color.danger },
	warning: { backgroundColor: color.warning },
	success: { backgroundColor: color.success },
	info: { backgroundColor: color.info },
})

const noticeDot = stylex.create({
	// an empty box sits on the text baseline; lift it to the x-height
	dot: { width: 6, height: 6, marginBottom: 1, marginInlineEnd: -2, borderRadius: radius.full, flexShrink: 0 },
})

/** A status as a hairline pill with a colored dot: "Running", "Paused", "Failed". */
export const StatusBadge = <M>(h: Html.H<M>, options: { readonly tone: Tone; readonly label: string }) =>
	h.span
		.attrs(sx(styles.badge, tint[options.tone]))
		.children(h.span.attrs({ "aria-hidden": "true", ...sx(styles.dot, dotTone[options.tone]) }), options.label)

/** A notice banner. Refusals (danger) are alerts; everything else is a status. */
export const NoticeView = <M>(h: Html.H<M>, notice: Notice) =>
	h.p
		.attrs({ role: notice.tone === "danger" ? "alert" : "status", ...sx(styles.notice) })
		.children(
			notice.tone !== "neutral" &&
				h.span.attrs({ "aria-hidden": "true", ...sx(noticeDot.dot, dotTone[notice.tone]) }),
			notice.text,
			notice.href !== undefined &&
				h.a.attrs({ href: notice.href, ...sx(styles.link) }).children(notice.linkLabel ?? "Learn more"),
		)

/** Text for screen readers only. */
export const VisuallyHidden = <M>(h: Html.H<M>, text: string) => h.span.attrs(sx(styles.sr)).children(text)

/**
 * The person confirms a destructive action in a native modal <dialog>. It names exactly what goes.
 * Escape and Cancel send `onCancel`; the confirm button sends `onConfirm`.
 */
export const ConfirmDialog = <M>(
	h: Html.H<M>,
	options: {
		readonly open: boolean
		readonly title: string
		readonly description: string
		readonly confirmLabel: string
		readonly onCancel: M
		readonly onConfirm: M
		/** keeps the confirm button disabled, as until a name is typed */
		readonly confirmDisabled?: boolean
		readonly body?: View.Children<M, never>
	},
) =>
	Dialog(h, {
		open: options.open,
		label: options.title,
		onClose: options.onCancel,
		size: "sm",
		children: [
			DialogHeader(h, { title: options.title, description: options.description }),
			...(options.body ?? []),
			DialogFooter(h, [
				Button(h, {}).on("click", options.onCancel).children("Cancel"),
				Button(h, { tone: "danger" })
					.disabled(options.confirmDisabled === true)
					.on("click", options.onConfirm)
					.children(options.confirmLabel),
			]),
		],
	})

// Formatting: always Intl, in the person's locale and time zone. Pass `timeZone` from the app (the
// person's profile), so the server and the browser render the same text.

export interface Locale {
	readonly timeZone: string
	readonly locale?: string | undefined
}

/** Formats a date in the given locale and zone. Set `year` for dates that must distinguish calendar years. */
export const formatDateTime = (iso: string, where: Locale, options?: { readonly zone?: boolean; readonly year?: boolean }) =>
	new Intl.DateTimeFormat(where.locale, {
		weekday: "short",
		month: "short",
		day: "numeric",
		year: options?.year === true ? "numeric" : undefined,
		hour: "numeric",
		minute: "2-digit",
		timeZone: where.timeZone,
		timeZoneName: options?.zone === true ? "short" : undefined,
	}).format(new Date(iso))

/** "1.2 s", "3 min 4 s", "1 hr 2 min". */
export const formatDuration = (ms: number, locale?: string) => {
	const seconds = ms / 1000
	if (seconds < 60) {
		return new Intl.NumberFormat(locale, {
			style: "unit",
			unit: "second",
			unitDisplay: "short",
			maximumFractionDigits: seconds < 10 ? 1 : 0,
		}).format(seconds)
	}
	const unit = (value: number, u: "minute" | "hour" | "second") =>
		new Intl.NumberFormat(locale, { style: "unit", unit: u, unitDisplay: "short" }).format(value)
	const minutes = Math.floor(seconds / 60)
	if (minutes < 60) {
		const rest = Math.round(seconds - minutes * 60)
		return rest === 0 ? unit(minutes, "minute") : `${unit(minutes, "minute")} ${unit(rest, "second")}`
	}
	const hours = Math.floor(minutes / 60)
	const rest = minutes - hours * 60
	return rest === 0 ? unit(hours, "hour") : `${unit(hours, "hour")} ${unit(rest, "minute")}`
}

/** "3 tasks", "1,200 credits", "$0.42". */
export const formatAmount = (amount: Amount, locale?: string) =>
	"currency" in amount
		? new Intl.NumberFormat(locale, { style: "currency", currency: amount.currency, maximumFractionDigits: 4 }).format(
				amount.value,
			)
		: `${new Intl.NumberFormat(locale).format(amount.value)} ${amount.unit}`
