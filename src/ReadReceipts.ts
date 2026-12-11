import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { formatTime, type TimeFormat } from "./domain/Time.ts"
import { Avatar } from "./Glyph.ts"
import { countLabel, labels, localeOf } from "./Locale.ts"
import { readReceiptsLabels } from "./locale/en/readReceipts.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, space, weight, stroke } from "./tokens.stylex.ts"
import { touchArea } from "./touch.stylex.ts"

const { t } = labels(readReceiptsLabels)

// Read receipts: what a messaging app writes under a message.
//
//   Receipt  under your last message: Sending…, Sent, Delivered, Read 2:41 PM, or Not sent with Retry
//   SeenBy   under the last message people have read: their faces and "Seen by Maya and Tom"

const styles = stylex.create({
	receipt: {
		display: "flex", alignItems: "center", justifyContent: "flex-end", gap: space.xs, marginBlockStart: space.xxs,
		color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums",
	},
	receiptStart: { justifyContent: "flex-start" },
	readTone: { color: color.info },
	failedTone: { color: color.danger },
	retry: {
		position: "relative", padding: 0, borderWidth: 0, backgroundColor: "transparent", fontFamily: "inherit", fontSize: "inherit", fontWeight: weight.semibold,
		color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.info } }, cursor: "pointer", borderRadius: corner.tag,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	faces: { display: "inline-flex", flexShrink: 0 },
	face: { display: "inline-flex", marginInlineStart: { default: `calc(-1 * ${space.xs})`, ":first-child": 0 }, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	seenText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	icon: { flexShrink: 0 },
})

/** Where one of your messages has got to. */
export const DeliveryStatus = /* @__PURE__ */ Schema.Literals(["sending", "sent", "delivered", "read", "failed"])
export type DeliveryStatus = typeof DeliveryStatus.Type

const receiptIcons: Record<DeliveryStatus, string> = {
	sending: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4l2.5 1.5",
	sent: "m5 12.5 4 4L19 7",
	delivered: "m2 12.5 4 4L16 7m-3.5 9.5L22 7",
	read: "m2 12.5 4 4L16 7m-3.5 9.5L22 7",
	failed: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5m0 3.5v.01",
}

export interface ReceiptOptions<M> extends TimeFormat {
	readonly status: DeliveryStatus
	/** when it was read (ISO): "Read 2:41 PM" */
	readonly at?: string | undefined
	/** sends a failed message again */
	readonly onRetry?: M | undefined
	/** on the start side, under someone else's message; the end side by default */
	readonly start?: boolean | undefined
}

/**
 * Where your message has got to, in words with a mark beside them: one check sent, two delivered,
 * two in color read. Put it under your last message; a failed one says so and offers Retry.
 */
export const Receipt = <M>(h: Html.H<M>, options: ReceiptOptions<M>) => {
	const { status } = options
	const words = status === "read" && options.at !== undefined
		? t(h, "readReceipts.readAt", { time: formatTime(options.at, { locale: localeOf(h, options.locale), timeZone: options.timeZone }, { timeStyle: "short" }) })
		: t(h, `readReceipts.${status}`)
	return h.p.attrs({
		// a change of status is read out once, politely; a failure as soon as it happens
		role: status === "failed" ? "alert" : "status",
		...sx(styles.receipt, options.start && styles.receiptStart, status === "read" && styles.readTone, status === "failed" && styles.failedTone),
	}).children(
		h.svg.attrs({
			width: "14", height: "14", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round",
			"stroke-linejoin": "round", "aria-hidden": "true", ...sx(styles.icon),
		}).children(h.path.attr("d", receiptIcons[status])),
		h.span.children(words),
		status === "failed" && options.onRetry !== undefined &&
			h.button.attrs({ type: "button", ...sx(styles.retry) }).on("click", options.onRetry).children(t(h, "readReceipts.retry")),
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

/** "Maya, Tom and 3 others": names spelled out, the rest counted. */
export const seenNames = (from: object, names: ReadonlyArray<string>, shown = 2, locale?: string): string => {
	const list = new Intl.ListFormat(locale, { type: "conjunction" })
	// one name left over reads better spelled out than as "1 other"
	const spelled = names.length <= shown + 1 ? names : names.slice(0, shown)
	const rest = names.length - spelled.length
	return list.format(rest === 0 ? spelled : [...spelled, countLabel(from, rest, "other", locale)])
}

/** Who has read up to this message: their faces, and "Seen by Maya and Tom". */
export const SeenBy = <M>(h: Html.H<M>, options: SeenByOptions) => {
	const people = options.people
	if (people.length === 0) return null
	const locale = localeOf(h, options.locale)
	const words = options.direct === true ? t(h, "readReceipts.seen") : t(h, "readReceipts.seenBy", { names: seenNames(h, people.map((p) => p.name), options.names ?? 2, locale) })
	return h.p.attrs({ title: options.direct === true ? undefined : people.map((p) => p.name).join(", "), ...sx(styles.receipt, options.start && styles.receiptStart) }).children(
		h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(
			...people.slice(0, options.faces ?? 4).map((p) =>
				h.span.key(p.id).attrs(sx(styles.face)).children(Avatar(h, { id: p.id, name: p.name, agent: p.kind === "agent", app: p.kind !== undefined && p.kind !== "person" && p.kind !== "agent" }, 16))),
		),
		h.span.attrs(sx(styles.seenText)).children(words),
	)
}
