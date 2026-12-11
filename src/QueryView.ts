import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Option } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button, ButtonLabel } from "./Button.ts"
import { SkeletonList } from "./Skeleton.ts"
import { EmptyState, type RejectionCopy, rejectionTag } from "./States.ts"
import { sx } from "./Sx.ts"
import { space } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { queryViewLabels } from "./locale/en/queryView.ts"

const { t } = labels(queryViewLabels)

// A query's four states, each drawn from the kit's own pieces: a skeleton while it loads, the failure
// in words with a way to try again, an empty state when it came back with nothing, and the content.
// A failure never looks like loading or like empty. Several queries: combine them with
// `AsyncResult.all({ records, fields })` and pass the result.

const styles = stylex.create({
	more: { display: "flex", justifyContent: "center", paddingBlock: space.sm },
	// in a column that gives it room, the failure takes the rest of it and sits in its middle
	fill: { display: "flex", flexDirection: "column", justifyContent: "center", flexGrow: 1 },
})

export interface QueryViewOptions<A, E, M, R = never> {
	/** what's loading, read once to a screen reader: "Loading deals" */
	readonly label: string
	/** the placeholder while nothing has arrived; rows of a SkeletonList by default */
	readonly loading?: (() => View.Input<M, R>) | undefined
	/** whether a value counts as nothing to show; with `empty`, that's what shows instead */
	readonly isEmpty?: ((value: A) => boolean) | undefined
	/** what shows when `isEmpty` holds, such as an EmptyState */
	readonly empty?: (() => View.Input<M, R>) | undefined
	/** the app's words for its failures, by rejection tag: a sentence, or one with its `nextStep` and the retry button's `action` */
	readonly copy?: Readonly<Record<string, string | RejectionCopy>> | undefined
	/** draws the failure yourself; the default says what failed and offers `retry` */
	readonly failure?: ((error: Option.Option<E>) => View.Input<M, R>) | undefined
	/** sent by the default failure's Try again button; without it there's no button */
	readonly retry?: M | undefined
	/** by rejection tag, what the button sends in place of `retry` when trying again can't help: `{ NotFound: Msg.PressedBack() }`; name it with `copy`'s `action` */
	readonly recover?: Readonly<Record<string, M>> | undefined
	/** the query is the whole page or panel: the default failure sits in the middle of it */
	readonly fill?: boolean | undefined
	/** the content; `refreshing` is true while a newer value is on its way */
	readonly ready: (value: A, state: { readonly refreshing: boolean }) => View.Input<M, R>
}

/**
 * A query's loading, failed, empty and ready states, so a failure is never shown as loading or as
 * empty. It returns content, not an element: a component's view puts it in one,
 * `h.div.children(QueryView(h, …))`.
 */
export const QueryView = <M, A, E, R = never>(h: Html.H<M>, result: AsyncResult.AsyncResult<A, E>, options: QueryViewOptions<A, E, M, R>): View.Input<M, R> => {
	if (AsyncResult.isSuccess(result)) {
		const value = result.value
		if (options.empty !== undefined && options.isEmpty?.(value) === true) return options.empty()
		return options.ready(value, { refreshing: result.waiting })
	}
	if (AsyncResult.isFailure(result)) {
		const error = AsyncResult.error(result)
		if (options.failure !== undefined) return options.failure(error)
		const tag = rejectionTag(Option.getOrUndefined(error))
		const found = tag !== undefined && options.copy !== undefined && Object.hasOwn(options.copy, tag) ? options.copy[tag] : undefined
		const copy = typeof found === "string" ? { sentence: found } : found
		// a failure trying again can't fix (the thing is gone) sends its own way out instead
		const press = tag !== undefined && options.recover !== undefined && Object.hasOwn(options.recover, tag) ? options.recover[tag] : options.retry
		return h.div.attrs({ role: "alert", ...sx(options.fill && styles.fill) }).children(EmptyState(h, {
			title: copy?.sentence ?? t(h, "queryView.couldnTLoadThis"),
			hint: copy?.nextStep ?? t(h, "queryView.checkYourConnectionThen"),
			...(press === undefined ? {} : { actions: [Button(h, { size: "sm" }).on("click", press).children(copy?.action ?? t(h, "queryView.tryAgain"))] }),
		}))
	}
	return options.loading?.() ?? SkeletonList(h, { label: options.label, shape: "rows", count: 6 })
}

export interface LoadMoreOptions<M> {
	/** more exist past what's shown: without it, nothing renders */
	readonly hasMore: boolean | undefined
	/** they're on their way: the button shows busy and sends nothing */
	readonly loadingMore?: boolean | undefined
	/** sent on click; collection pieces emit `RequestedMore` from it */
	readonly onMore: M
	/** the button's words: "Load older runs"; "Load more" by default */
	readonly label?: string | undefined
	/** the id of the list it adds to, for `aria-controls` */
	readonly controls?: string | undefined
}

/**
 * The one way a list asks for more: `hasMore` and `loadingMore` props in, a `RequestedMore` event
 * out, and this button at the end of the list.
 */
export const LoadMore = <M>(h: Html.H<M>, options: LoadMoreOptions<M>) =>
	options.hasMore === true &&
	h.div.key("more").attrs(sx(styles.more)).children(
		Button(h, { size: "sm", emphasis: "ghost" })
			.attrs({ "aria-controls": options.controls, "aria-busy": options.loadingMore === true ? "true" : undefined })
			.disabled(options.loadingMore === true)
			.on("click", options.onMore)
			.children(ButtonLabel(h, options.loadingMore === true, (options.label ?? t(h, "queryView.loadMore")), t(h, "queryView.loading"))),
	)
