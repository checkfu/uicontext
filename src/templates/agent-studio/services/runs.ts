import type { RepoAction } from "../domain/Run.ts"

// What the sample's repository actions print: a dev server that comes up and stays, tests that pass,
// a lint that fails on one line, and anything else that finishes quietly.

export interface RunScript {
	readonly lines: ReadonlyArray<{ readonly text: string; readonly error?: boolean }>
	/** null: it keeps running, as a server does */
	readonly exit: number | null
}

/** Each line ends as a terminal prints it. */
const lined = (script: RunScript): RunScript => ({ ...script, lines: script.lines.map((l) => ({ ...l, text: `${l.text}\n` })) })

export const runScript = (action: RepoAction): RunScript => lined(scriptOf(action))

const scriptOf = (action: RepoAction): RunScript => {
	if (action.port !== undefined) return {
		lines: [{ text: "  ready in 412 ms" }, { text: "" }, { text: `  ➜  Local:   http://localhost:${action.port}/` }],
		exit: null,
	}
	if (action.name === "test") return {
		lines: [{ text: "src/webhooks/send.test.ts:" }, { text: "✓ retries a 503, then delivers [4.12ms]" }, { text: "✓ gives up on a 404 at once [0.88ms]" }, { text: "" }, { text: " 12 pass" }, { text: " 0 fail" }, { text: "Ran 12 tests across 4 files. [412.00ms]" }],
		exit: 0,
	}
	if (action.name === "lint") return {
		lines: [{ text: "src/webhooks/send.ts" }, { text: "  14:7  error  'attempt' is never reassigned. Use 'const' instead  prefer-const", error: true }, { text: "" }, { text: "✖ 1 problem (1 error, 0 warnings)", error: true }],
		exit: 1,
	}
	return { lines: [{ text: "Done." }], exit: 0 }
}
