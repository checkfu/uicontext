// Syntax: colored tokens for code, with no host. TypeScript, JavaScript and JSON share a grammar;
// shell and SQL have their own. CodeBlock and Diff paint them on the web, DiffReview on a phone.
//
//   tokenize("const a = 1", "ts")    // [[{ kind: "keyword", text: "const" }, ...]]
//   languageOfPath("src/app.ts")      // "ts"
//   paintLine(tokens, changes)        // a changed line's words, each split into colored runs

export type CodeTokenKind = "comment" | "string" | "number" | "keyword" | "type" | "function" | "property" | "plain"
export interface CodeToken {
	readonly kind: CodeTokenKind
	readonly text: string
}

const keywords = new Set([
	"as", "async", "await", "break", "case", "catch", "class", "const", "continue", "default", "else", "export", "extends", "false",
	"for", "from", "function", "if", "import", "in", "instanceof", "interface", "let", "new", "null", "of", "readonly", "return",
	"satisfies", "static", "switch", "this", "throw", "true", "try", "type", "typeof", "undefined", "var", "while", "yield",
])
const sqlWords = new Set([
	"add", "all", "alter", "and", "as", "asc", "begin", "between", "by", "case", "commit", "constraint", "create", "cross", "default", "delete", "desc",
	"distinct", "drop", "else", "end", "except", "exists", "false", "foreign", "from", "full", "group", "having", "if", "ilike", "in", "index", "inner",
	"insert", "intersect", "interval", "into", "is", "join", "key", "left", "like", "limit", "not", "null", "offset", "on", "or", "order", "outer", "over",
	"partition", "primary", "references", "returning", "right", "rollback", "select", "set", "table", "then", "true", "union", "unique", "update", "using",
	"values", "view", "when", "where", "with",
])
const shellWords = new Set(["cd", "export", "if", "then", "fi", "for", "do", "done", "sudo"])

const code = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|([\s\S])/gu
// the same groups as `code`, so one loop reads both; a quote in a string is written twice
const sql = /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'\n])*'|"(?:""|[^"\n])*")|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|([\s\S])/gu
const shell = /(#[^\n]*)|("(?:\\.|[^"\\\n])*"|'[^'\n]*')|(\s--?[\w-]+)|([^\s"'#]+)|(\s+)|["'#]/gu

/** Splits source into lines of colored tokens: TypeScript, JavaScript and JSON share a grammar; `sh` and `sql` have their own. */
export const tokenize = (source: string, language: string): ReadonlyArray<ReadonlyArray<CodeToken>> => {
	const tokens: Array<CodeToken> = []
	if (language === "sh" || language === "bash" || language === "shell") {
		let first = true
		for (const [text, comment, string, flag] of source.matchAll(shell)) {
			const kind: CodeTokenKind = comment !== undefined ? "comment" : string !== undefined ? "string" : flag !== undefined ? "property" : /^\s+$/u.test(text) ? "plain" : first || shellWords.has(text) ? "function" : "plain"
			if (!/^\s+$/u.test(text)) first = false
			if (text.includes("\n")) first = true
			tokens.push({ kind, text })
		}
	} else if (language === "text" || language === "") {
		tokens.push({ kind: "plain", text: source })
	} else {
		const json = language === "json"
		const isSql = language === "sql"
		let previous = ""
		for (const match of source.matchAll(isSql ? sql : code)) {
			const [text, comment, string, number, word] = match
			let kind: CodeTokenKind = "plain"
			if (comment !== undefined) kind = "comment"
			// a JSON key is a string followed by a colon
			else if (string !== undefined) kind = json && /^\s*:/u.test(source.slice((match.index ?? 0) + text.length)) ? "property" : "string"
			else if (number !== undefined) kind = "number"
			else if (word !== undefined) {
				const next = source.slice((match.index ?? 0) + text.length).match(/^\s*(.)/u)?.[1]
				kind = (isSql ? sqlWords.has(word.toLowerCase()) : keywords.has(word)) ? "keyword" : previous === "." ? "property" : next === "(" ? "function" : !isSql && /^[A-Z]/u.test(word) ? "type" : "plain"
			}
			if (!/^\s+$/u.test(text)) previous = text
			tokens.push({ kind, text })
		}
	}
	// split tokens that hold line breaks into lines
	const lines: Array<Array<CodeToken>> = [[]]
	for (const token of tokens) {
		token.text.split("\n").forEach((part, i) => {
			if (i > 0) lines.push([])
			if (part !== "") lines.at(-1)!.push({ kind: token.kind, text: part })
		})
	}
	if (lines.length > 1 && lines.at(-1)!.length === 0) lines.pop()
	return lines
}

// what may run over a line break, and what may hold its opening without starting one
const spans = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|(\/\*[\s\S]*?\*\/|`(?:\\.|[^`\\])*`)/gu
const sqlSpans = /'(?:''|[^'\n])*'|"(?:""|[^"\n])*"|--[^\n]*|(\/\*[\s\S]*?\*\/)/gu

/** What each line break is inside of: a block comment (`/*`), a template string (a backtick), or nothing. */
const breaks = (source: string, language: string): ReadonlyMap<number, "/*" | "`"> => {
	const inside = new Map<number, "/*" | "`">()
	if (["sh", "bash", "shell", "text", ""].includes(language)) return inside
	for (const { 1: span, index } of source.matchAll(language === "sql" ? sqlSpans : spans)) {
		if (span === undefined) continue
		for (let at = span.indexOf("\n"); at !== -1; at = span.indexOf("\n", at + 1)) inside.set(index + at, span.startsWith("/") ? "/*" : "`")
	}
	return inside
}

/** A line of a longer text, with what it starts and ends inside of: enough to color it alone. */
export interface SourceLine {
	readonly text: string
	readonly before: "" | "/*" | "`"
	readonly after: "" | "/*" | "`"
}

/** A text's lines, each ready for `lineTokens`, so an edit only colors the lines it changed. A line break at the end starts an empty line. */
export const sourceLines = (source: string, language: string): ReadonlyArray<SourceLine> => {
	const inside = breaks(source, language)
	let at = -1
	return source.split("\n").map((text) => {
		const before = inside.get(at) ?? ""
		at += text.length + 1
		return { text, before, after: inside.get(at) ?? "" }
	})
}

/** One line's tokens, neighbors of one color joined. */
export const lineTokens = ({ text, before, after }: SourceLine, language: string): ReadonlyArray<CodeToken> => {
	const joined: Array<CodeToken> = []
	let skip = before.length
	let left = text.length
	for (const token of tokenize(before + text + (after === "/*" ? "*/" : after), language)[0] ?? []) {
		const part = token.text.slice(skip, skip + left)
		skip = Math.max(0, skip - token.text.length)
		left -= part.length
		const last = joined.at(-1)
		if (part === "") continue
		if (last?.kind === token.kind) joined[joined.length - 1] = { kind: last.kind, text: last.text + part }
		else joined.push({ kind: token.kind, text: part })
	}
	return joined
}

/** The grammar a file's path is colored with, or null when there is none. */
export const languageOfPath = (path: string): "ts" | "json" | "sh" | "sql" | null => {
	const ext = path.split("/").at(-1)?.split(".").at(-1)?.toLowerCase() ?? ""
	if (["ts", "tsx", "js", "jsx", "mjs", "cjs", "mts", "cts"].includes(ext)) return "ts"
	if (ext === "json" || ext === "jsonc") return "json"
	if (["sh", "bash", "zsh"].includes(ext)) return "sh"
	if (ext === "sql") return "sql"
	return null
}

const cache = new Map<string, ReadonlyArray<ReadonlyArray<CodeToken>>>()

/** A whole text's lines of tokens, so a line inside a block comment or a template string colors as one. Remembers the last few texts. */
export const tokenLines = (text: string, language: string): ReadonlyArray<ReadonlyArray<CodeToken>> => {
	const key = `${language}\u0000${text}`
	const known = cache.get(key)
	if (known !== undefined) return known
	const lines = tokenize(text, language)
	cache.set(key, lines)
	if (cache.size > 64) cache.delete(cache.keys().next().value!)
	return lines
}

/** One colored run inside a piece of a line: `mark` is the piece's own tag (a changed word), carried to each run. */
export interface PaintedRun<T> {
	readonly kind: CodeTokenKind
	readonly text: string
	readonly mark: T
}

/**
 * Splits a line's pieces (its changed and unchanged words, say) at its tokens' edges, so each run has one color and one
 * mark. Pieces that don't add up to the tokens' text come back plain.
 */
export const paintLine = <T>(tokens: ReadonlyArray<CodeToken>, pieces: ReadonlyArray<{ readonly text: string; readonly mark: T }>): ReadonlyArray<ReadonlyArray<PaintedRun<T>>> => {
	if (tokens.map((t) => t.text).join("") !== pieces.map((p) => p.text).join("")) return pieces.map((p) => [{ kind: "plain", text: p.text, mark: p.mark }])
	let token = 0
	let into = 0
	return pieces.map((piece) => {
		const runs: Array<PaintedRun<T>> = []
		let rest = piece.text
		while (rest.length > 0 && token < tokens.length) {
			const t = tokens[token]!
			const take = Math.min(rest.length, t.text.length - into)
			runs.push({ kind: t.kind, text: rest.slice(0, take), mark: piece.mark })
			rest = rest.slice(take)
			into += take
			if (into === t.text.length) {
				token++
				into = 0
			}
		}
		return runs
	})
}
