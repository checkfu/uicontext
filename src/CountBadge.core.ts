import { formatCount, formatNumber } from "./domain/Format.ts"

// Count Badge's number and words, on any host. The browser draws them in ./CountBadge.ts, a phone in
// ./native/CountBadge.ts.

/** What a badge's words are made from: both hosts' options have these, described there. */
export interface CountWords {
	readonly count?: number | undefined
	readonly noun?: string | undefined
	readonly nouns?: string | undefined
	readonly max?: number | undefined
	readonly dot?: boolean | undefined
	readonly label?: string | undefined
	readonly locale?: string | undefined
}

/** What the badge shows: "7", or "99+" past `max`. */
export const countText = (count: number, max = 99, locale?: string): string =>
	count > max ? `${formatNumber(max, locale)}+` : formatNumber(count, locale)

/** What it says: "3 unread messages", "More than 99 notifications". */
export const countWords = (options: CountWords): string => {
	if (options.dot === true) return options.label ?? ""
	const count = options.count ?? 0
	const max = options.max ?? 99
	const noun = options.noun ?? "item"
	if (count <= max) return formatCount(count, noun, options.nouns, options.locale)
	return `More than ${formatCount(max, noun, options.nouns ?? `${noun}s`, options.locale)}`
}

/** Whether there's a badge to draw: a dot, or a count above 0 or let show at 0. */
export const countShown = (options: { readonly count?: number | undefined; readonly dot?: boolean | undefined; readonly showZero?: boolean | undefined }) =>
	options.dot === true || (options.count ?? 0) > 0 || options.showZero === true
