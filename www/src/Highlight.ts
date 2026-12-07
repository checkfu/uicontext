// A small TypeScript and shell highlighter for the docs' code blocks. It splits source into lines of
// tokens; the view (Code.ts) gives each kind its color. It
// knows only what the docs show, so it stays a few hundred bytes instead of a grammar engine.

export type TokenKind = "comment" | "string" | "number" | "keyword" | "type" | "function" | "property" | "punctuation" | "plain"
export interface Token {
	readonly kind: TokenKind
	readonly text: string
}
export type Line = ReadonlyArray<Token>

const keywords = new Set([
	"as", "async", "await", "break", "case", "catch", "class", "const", "continue", "default", "else", "export", "extends",
	"false", "for", "from", "function", "if", "import", "in", "interface", "keyof", "let", "new", "null", "of", "readonly",
	"return", "satisfies", "static", "switch", "this", "throw", "true", "try", "type", "typeof", "undefined", "var", "while", "yield",
])

const pattern =
	/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|([{}()[\].,:;=<>+\-*/%!?&|^~@]+)|(\s+)|([\s\S])/gu

/** Splits TypeScript into lines of tokens. */
export const highlight = (source: string): ReadonlyArray<Line> => {
	const tokens: Array<Token> = []
	let previous = ""
	for (const match of source.matchAll(pattern)) {
		const [text, comment, string, number, word, punctuation] = match
		let kind: TokenKind = "plain"
		if (comment !== undefined) kind = "comment"
		else if (string !== undefined) kind = "string"
		else if (number !== undefined) kind = "number"
		else if (punctuation !== undefined) kind = "punctuation"
		else if (word !== undefined) {
			const rest = source.slice(match.index + text.length)
			if (keywords.has(word) && previous !== ".") kind = "keyword"
			else if (/^\s*(?:<[^>()]*>)?\(/u.test(rest)) kind = "function"
			else if (previous === ".") kind = "property"
			else if (/^\s*\??:(?!:)/u.test(rest) && /[{,(]\s*$/u.test(source.slice(0, match.index))) kind = "property"
			else if (/^[A-Z]/u.test(word)) kind = "type"
		}
		tokens.push({ kind, text })
		if (!/^\s+$/u.test(text)) previous = text.at(-1) ?? ""
	}
	return splitLines(tokens)
}

/** Splits a shell command into the program, its flags and arguments. */
export const highlightShell = (command: string): ReadonlyArray<Line> =>
	splitLines(command.split(/(\s+)/u).filter((part) => part !== "").map((text, index): Token => ({
		kind: index === 0 ? "function" : /^\s+$/u.test(text) ? "plain" : text.startsWith("-") ? "keyword" : index === 2 ? "plain" : "string",
		text,
	})))

const splitLines = (tokens: ReadonlyArray<Token>): ReadonlyArray<Line> => {
	const lines: Array<Array<Token>> = [[]]
	for (const token of tokens) {
		const parts = token.text.split("\n")
		parts.forEach((part, index) => {
			if (index > 0) lines.push([])
			if (part !== "") lines.at(-1)!.push({ kind: token.kind, text: part })
		})
	}
	if (lines.length > 1 && lines.at(-1)!.length === 0) lines.pop()
	return lines
}
