import { Cause } from "effect"
import { AsyncResult } from "effect/reactivity"
import { QueryView } from "../../../src/native/QueryView.ts"
import { noop, screen } from "../demo.ts"

// the failure a list shows in place of its rows, with a way to try again
export default screen((h) =>
	h.view.style({ height: 360 }).children(QueryView(h, AsyncResult.failure(Cause.fail({ _tag: "Offline" })), { label: "Loading deals", fill: true, retry: noop, copy: { Offline: { sentence: "You're offline.", nextStep: "Deals load when you're back online.", action: "Try again" } }, ready: () => null })),
)
