import type * as Native from "@effect/ui-native/Native"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../native/Button.ts"
import { EmptyState } from "../../../native/EmptyState.ts"
import { SkeletonList } from "../../../native/Skeleton.ts"
import { themed, themeOf } from "../../../native/Theme.ts"

// A query's states on a phone: rows of placeholders while it loads, what failed with Try again,
// and the content once it's here. A failure never looks like loading.

const styles = themed((t) => ({
	loading: { padding: t.space.lg },
	failed: { flex: 1, justifyContent: "center" },
} as const))

export interface LoadedOptions<A, M, R = never> {
	/** what's loading, read once to a screen reader: "Loading messages" */
	readonly label: string
	/** the sentence when it fails: "Couldn't load this conversation." */
	readonly failed: string
	/** what Try again sends */
	readonly retry: M
	readonly ready: (value: A) => Native.NoTextInput<M, R>
}

export const Loaded = <M, A, E, R = never>(h: Native.H<M>, result: AsyncResult.AsyncResult<A, E>, options: LoadedOptions<A, M, R>): Native.NoTextInput<M, R> => {
	const s = styles(themeOf(h))
	if (AsyncResult.isSuccess(result)) return options.ready(result.value)
	if (AsyncResult.isFailure(result)) {
		return h.view.style(s.failed).children(
			EmptyState(h, {
				title: options.failed,
				hint: "Check your connection and try again.",
				actions: Button(h, { label: "Try again", onPress: options.retry }),
			}),
		)
	}
	return h.view.style(s.loading).children(SkeletonList(h, { label: options.label, shape: "rows", count: 6 }))
}
