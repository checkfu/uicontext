import { Stream } from "../../../src/native/Stream.ts"
import { noop, screen } from "../demo.ts"

export default screen(
	(h) => Stream(h, { key: "a", status: "streaming", text: "The login loop comes from the session cookie: it's set for **app.acme.dev** but the sign-in page", reasoning: { seconds: 12 }, onStop: noop }),
	(h) => Stream(h, { key: "b", status: "failed", text: "Checking the deploy logs", failure: "the logs service timed out", onRetry: noop }),
)
