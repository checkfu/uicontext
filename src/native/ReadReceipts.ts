import { Pressable } from "@effect/ui-native/kit/Pressable"
import type * as Native from "@effect/ui-native/Native"
import { formatNumber } from "../domain/Format.ts"
import { formatTime, type TimeFormat } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { countLabels } from "../locale/en/count.ts"
import { readReceiptsLabels } from "../locale/en/readReceipts.ts"
import { Avatar } from "./Avatar.ts"
import { PathIcon } from "./Icon.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

/** Where one of your messages has got to. */
export type DeliveryStatus = "sending" | "sent" | "delivered" | "read" | "failed"

const { t } = labels(readReceiptsLabels)
const counts = labels(countLabels).t

// Read receipts on a phone: what a messaging app writes under a message.
//
//   Receipt  under your last message: Sending…, Sent, Delivered, Read 2:41 PM, or Not sent with Retry
//   SeenBy   under the last message people have read: their faces and "Seen by Maya and Tom"

const receiptIcons: Record<DeliveryStatus, string> = {
	sending: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l2.5 1.5",
	sent: "m5 12.5 4 4L19 7",
	delivered: "m2 12.5 4 4L16 7m-3.5 9.5L22 7",
	read: "m2 12.5 4 4L16 7m-3.5 9.5L22 7",
	failed: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5m0 3.5v.01",
}

const styles = themed((t) => ({
	receipt: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: t.space.xs, marginTop: t.space.xxs },
	start: { justifyContent: "flex-start" },
	words: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"], flexShrink: 1 },
	read: { color: t.color.info },
	failed: { color: t.color.danger },
	retry: { minHeight: 28, justifyContent: "center", paddingHorizontal: t.space.xs },
	retryText: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.fg },
	pressed: { opacity: t.state.pressed },
	faces: { flexDirection: "row" },
	face: { marginStart: -t.space.xs, borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.panel },
	firstFace: { marginStart: 0 },
} as const))

export interface ReceiptOptions<M> extends TimeFormat {
	readonly status: DeliveryStatus
	/** when it was read (ISO): "Read 2:41 PM" */
	readonly at?: string | undefined
	/** sends a failed message again */
	readonly onRetry?: M | undefined
	/** on the start side, under someone else's message; the end side by default */
	readonly start?: boolean | undefined
}

/** Where your message has got to: one check sent, two delivered, two in color read; a failure offers Retry. */
export const Receipt = <M>(h: Native.H<M>, options: ReceiptOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const { status } = options
	const locale = options.locale ?? localeRead(h)?.locale
	const words =
		status === "read" && options.at !== undefined
			? t(h, "readReceipts.readAt", { time: formatTime(options.at, { locale, timeZone: options.timeZone }, { timeStyle: "short" }) })
			: t(h, `readReceipts.${status}`)
	const tone = status === "read" ? theme.color.info : status === "failed" ? theme.color.danger : theme.color.faint
	return h.view
		.style({ ...s.receipt, ...(options.start === true ? s.start : {}) })
		.prop("role", status === "failed" ? "alert" : "status")
		.prop("accessibilityLiveRegion", status === "failed" ? "assertive" : "polite")
		.children(
			PathIcon(h, receiptIcons[status], { viewBox: 24, size: 14, color: tone }),
			h.text.style({ ...s.words, ...(status === "read" ? s.read : status === "failed" ? s.failed : {}) }).children(words),
			status === "failed" &&
				options.onRetry !== undefined &&
				Pressable(h, { onPress: options.onRetry, props: { ...pressFeedback(s.pressed), hitSlop: 8 } })
					.style(s.retry)
					.prop("role", "button")
					.prop("accessibilityLabel", t(h, "readReceipts.retry"))
					.children(h.text.style(s.retryText).children(t(h, "readReceipts.retry"))),
		)
}

export interface SeenByOptions {
	/** who has read up to here, most recent first */
	readonly people: ReadonlyArray<{ readonly id: string; readonly name: string; readonly kind?: string }>
	/** names to spell out before "and 3 others"; two by default */
	readonly names?: number | undefined
	/** faces to show; four by default */
	readonly faces?: number | undefined
	/** a conversation of two: "Seen", without the name */
	readonly direct?: boolean | undefined
	/** on the start side; the end side by default */
	readonly start?: boolean | undefined
	readonly locale?: string | undefined
}

/** Who has read up to this message: their faces, and "Seen by Maya and Tom". */
export const SeenBy = <M>(h: Native.H<M>, options: SeenByOptions) => {
	const people = options.people
	if (people.length === 0) return null
	const s = styles(themeOf(h))
	const locale = options.locale ?? localeRead(h)?.locale
	const shown = options.names ?? 2
	const names = people.map((p) => p.name)
	// one name left over reads better spelled out than as "1 other"
	const spelled = names.length <= shown + 1 ? names : names.slice(0, shown)
	const rest = names.length - spelled.length
	const others = counts(h, rest === 1 ? "count.other.one" : "count.other.other", { n: formatNumber(rest, locale) })
	const list = new Intl.ListFormat(locale, { type: "conjunction" }).format(rest === 0 ? spelled : [...spelled, others])
	const words = options.direct === true ? t(h, "readReceipts.seen") : t(h, "readReceipts.seenBy", { names: list })
	return h.view
		.style({ ...s.receipt, ...(options.start === true ? s.start : {}) })
		.prop("accessible", true)
		.prop("accessibilityLabel", words)
		.children(
			h.view.style(s.faces).children(
				...people.slice(0, options.faces ?? 4).map((p, i) =>
					h.view.key(p.id).style({ ...s.face, ...(i === 0 ? s.firstFace : {}) }).children(
						Avatar(h, { id: p.id, name: p.name, agent: p.kind === "agent", size: "xs", decorative: true }),
					),
				),
			),
			h.text.style(s.words).prop("numberOfLines", 1).children(words),
		)
}
