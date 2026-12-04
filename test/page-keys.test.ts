import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

// Single-key shortcuts go through the kit's page keys (src/kit/PageKeys.ts), so none fires while
// someone types into a field, works in a dialog or writes in a composer. This reads every source
// file and fails on a document or window listener that answers a plain key some other way.

const root = new URL("../src/", import.meta.url).pathname
const files = (dir: string): ReadonlyArray<string> =>
	readdirSync(dir).flatMap((name) => {
		const path = join(dir, name)
		return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : []
	})
const sources = files(root)
	.filter((path) => !path.endsWith("kit/PageKeys.ts"))
	.map((path) => ({ path: relative(root, path), text: readFileSync(path, "utf8") }))

/** The text of each call that starts with `opener`, up to its closing parenthesis. */
const calls = (text: string, opener: string): ReadonlyArray<string> => {
	const found: Array<string> = []
	for (let at = text.indexOf(opener); at !== -1; at = text.indexOf(opener, at + 1)) {
		let depth = 0
		let end = at + opener.indexOf("(")
		for (; end < text.length; end++) {
			if (text[end] === "(") depth++
			else if (text[end] === ")" && --depth === 0) break
		}
		found.push(text.slice(at, end + 1))
	}
	return found
}

/** The body of the listener `const name = (event) => { … }` that a raw addEventListener names. */
const handler = (text: string, name: string) => {
	const at = text.search(new RegExp(`const ${name} = \\(`, "u"))
	if (at === -1) return ""
	const open = text.indexOf("{", text.indexOf("=>", at))
	let depth = 0
	let end = open
	for (; end < text.length; end++) {
		if (text[end] === "{") depth++
		else if (text[end] === "}" && --depth === 0) break
	}
	return text.slice(at, end + 1)
}

// a one-character key compared or matched: "c", "?", " ", or a character class tested against a key
const plainKey = /(?:key|\.key)\s*===\s*"[^"\\]"|\["[^"\\]"(?:,\s*"[^"\\]")*\]\.includes\(\s*key\s*\)|\/\^\[[^\]]+\]\$\/[a-z]*\.test\((?:e|event)\.key\)/u

describe("page keys", () => {
	it("nothing registers single-key shortcuts outside the kit's page keys", () => {
		const offenders = sources.filter((s) => /HtmlSubscription\.(?:shortcuts|keySequences)\(/u.test(s.text)).map((s) => s.path)
		expect(offenders, "use pageKeys from src/kit/PageKeys.ts").toEqual([])
	})

	it("document keydown handlers answer only modified or named keys", () => {
		const offenders = sources.flatMap((s) =>
			[...calls(s.text, 'HtmlSubscription.onDocument("keydown"'), ...calls(s.text, 'HtmlSubscription.onWindow("keydown"')]
				// a key that needs Ctrl, Cmd or Alt can't be typed into a field by accident
				.filter((call) => plainKey.test(call) && !/\b(?:ctrl|meta|alt|mod)\b/u.test(call))
				.map(() => s.path),
		)
		expect(offenders, "plain keys go through pageKeys").toEqual([])
	})

	it("raw document keydown listeners check the typing target before a plain key", () => {
		const offenders = sources.flatMap((s) =>
			[...s.text.matchAll(/(?:document|window|ownerDocument)\.addEventListener\("keydown",\s*(\w+)/gu)]
				.map((m) => handler(s.text, m[1]!))
				.filter((body) => plainKey.test(body) && !/\b(?:isTypingTarget|takesPageKey)\(/u.test(body))
				.map(() => s.path),
		)
		expect(offenders, "check isTypingTarget or takesPageKey from src/kit/PageKeys.ts").toEqual([])
	})

	it("the check catches a handler that bypasses the guard", () => {
		const bypass = 'HtmlSubscription.onDocument("keydown", ({ key }) => (key === "c" ? Msg.Compose() : undefined))'
		const call = calls(bypass, 'HtmlSubscription.onDocument("keydown"')[0]!
		expect(plainKey.test(call) && !/\b(?:ctrl|meta|alt|mod)\b/u.test(call)).toBe(true)
		const modified = 'HtmlSubscription.onDocument("keydown", ({ key, ctrl }) => (ctrl && key === "k" ? Msg.Open() : undefined))'
		expect(/\b(?:ctrl|meta|alt|mod)\b/u.test(calls(modified, 'HtmlSubscription.onDocument("keydown"')[0]!)).toBe(true)
	})
})
