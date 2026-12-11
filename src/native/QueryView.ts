import type * as Native from "@effect/ui-native/Native"
import { Option } from "effect"
import { AsyncResult } from "effect/reactivity"
import { type RejectionCopy, rejectionTag } from "../domain/Rejection.ts"
import { labels } from "../locale/labels.ts"
import { queryViewLabels } from "../locale/en/queryView.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { SkeletonList } from "./Skeleton.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(queryViewLabels)

// A query's four states on a phone, as in the browser: a skeleton while it loads, the failure in
// words with a way to try again, an empty state when it came back with nothing, and the content. A
// failure never looks like loading or like empty. Several queries: combine them with
// `AsyncResult.all({ records, fields })` and pass the result.
//
//   QueryView(h, h.queries.deals, { label: "Loading deals", retry: Msg.Retried(), ready: (deals) => DealList(h, deals) })

const styles = themed((t) => ({
	// as the whole screen, the failure sits in its middle
	fill: { flex: 1, justifyContent: "center", padding: t.space.lg },
	more: { alignItems: "center", paddingVertical: t.space.sm },
} as const))

export interface QueryViewOptions<A, E, M, R = never> {
	/** what's loading, read once to a screen reader: "Loading deals" */
	readonly label: string
	/** the placeholder while nothing has arrived; rows of a SkeletonList by default */
	readonly loading?: (() => Native.NoTextInput<M, R>) | undefined
	/** whether a value counts as nothing to show; with `empty`, that's what shows instead */
	readonly isEmpty?: ((value: A) => boolean) | undefined
	/** what shows when `isEmpty` holds, such as an EmptyState */
	readonly empty?: (() => Native.NoTextInput<M, R>) | undefined
	/** the app's words for its failures, by rejection tag: a sentence, or one with its `nextStep` and the retry button's `action` */
	readonly copy?: Readonly<Record<string, string | RejectionCopy>> | undefined
	/** draws the failure yourself; the default says what failed and offers `retry` */
	readonly failure?: ((error: Option.Option<E>) => Native.NoTextInput<M, R>) | undefined
	/** sent by the default failure's Try again button; without it there's no button */
	readonly retry?: M | undefined
	/** by rejection tag, what the button sends in place of `retry` when trying again can't help: `{ NotFound: Msg.PressedBack() }`; name it with `copy`'s `action` */
	readonly recover?: Readonly<Record<string, M>> | undefined
	/** the query is the whole screen: the default failure sits in the middle of it */
	readonly fill?: boolean | undefined
	/** the content; `refreshing` is true while a newer value is on its way */
	readonly ready: (value: A, state: { readonly refreshing: boolean }) => Native.NoTextInput<M, R>
}

/**
 * A query's loading, failed, empty and ready states, so a failure is never shown as loading or as
 * empty. It returns content, not a view: a screen puts it in one, `h.view.children(QueryView(h, …))`.
 */
export const QueryView = <M, A, E, R = never>(h: Native.H<M>, result: AsyncResult.AsyncResult<A, E>, options: QueryViewOptions<A, E, M, R>): Native.NoTextInput<M, R> => {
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
		return h.view
			.style(options.fill === true ? styles(themeOf(h)).fill : {})
			.prop("role", "alert")
			.prop("accessibilityLiveRegion", "polite")
			.children(
				EmptyState(h, {
					title: copy?.sentence ?? t(h, "queryView.couldnTLoadThis"),
					hint: copy?.nextStep ?? t(h, "queryView.checkYourConnectionThen"),
					...(press === undefined ? {} : { actions: Button(h, { label: copy?.action ?? t(h, "queryView.tryAgain"), size: "sm", onPress: press, testID: "query-retry" }) }),
				}),
			)
	}
	return options.loading?.() ?? (SkeletonList(h, { label: options.label, shape: "rows", count: 6 }))
}

export interface LoadMoreOptions<M> {
	/** more exist past what's shown: without it, nothing renders */
	readonly hasMore: boolean | undefined
	/** they're on their way: the button shows busy and sends nothing */
	readonly loadingMore?: boolean | undefined
	/** sent on press; collection pieces emit `RequestedMore` from it */
	readonly onMore: M
	/** the button's words: "Load older runs"; "Load more" by default */
	readonly label?: string | undefined
}

/**
 * The end of a list that has more: a button that asks for them, busy while they come. A list on a
 * VirtualList can also ask from its `Scrolled` event as the end comes near.
 */
export const LoadMore = <M>(h: Native.H<M>, options: LoadMoreOptions<M>) =>
	options.hasMore === true &&
	h.view.key("more").style(styles(themeOf(h)).more).children(
		Button(h, {
			label: options.label ?? t(h, "queryView.loadMore"),
			size: "sm",
			emphasis: "ghost",
			busy: options.loadingMore === true,
			busyLabel: t(h, "queryView.loading"),
			onPress: options.onMore,
			testID: "load-more",
		}),
	)
