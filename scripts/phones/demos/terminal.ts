import { Terminal } from "../../../src/native/Terminal.ts"
import { padded } from "../demo.ts"

export default padded((h) => Terminal(h, {
	label: "Terminal",
	streaming: true,
	entries: [
		{ id: "1", cwd: "~/webhooks", command: "bun install", output: [{ text: "\x1b[32m✓\x1b[0m 214 packages installed \x1b[2m[1.2s]\x1b[0m\n" }], exitCode: 0 },
		{ id: "2", cwd: "~/webhooks", command: "bun test send", output: [{ text: "\x1b[32m✓\x1b[0m delivers once\n\x1b[31m✗\x1b[0m retries three times\n" }, { text: "Expected 3 calls, got 1\n", error: true }], exitCode: 1 },
		{ id: "3", cwd: "~/webhooks", command: "bun test send --watch", output: [{ text: "\x1b[1mwatching\x1b[0m src/webhooks\n" }], exitCode: null },
	],
}))
