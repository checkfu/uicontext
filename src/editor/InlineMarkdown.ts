import type { Inline, Mark } from "../Blocks.ts"

// What a line of Markdown says inside itself: marks, links and web addresses. Blocks.ts reads and
// writes the lines around it.

/** Only web and mail links, and links within the app. */
export const safeHref = (href: string): string | undefined => {
	const trimmed = href.trim()
	if (trimmed === "") return undefined
	if (/^(?:https?:|mailto:|\/|#)/iu.test(trimmed)) return trimmed
	if (/^[a-z][a-z0-9+.-]*:/iu.test(trimmed)) return undefined
	return /^[^\s/]+\.[^\s/]+/u.test(trimmed) ? `https://${trimmed}` : undefined
}

// An address keeps a ")" that closes a "(" inside it ("…/Venus_(planet)"), as Markdown reads it.
const ADDRESS = String.raw`(?:[^()\s]|\((?:[^()\s]|\([^()\s]*\))*\))+`
/** `[words](address)` in Markdown, at the start of what is left to read. */
const INLINE_LINK = new RegExp(String.raw`^\[((?:\\.|[^\]\\])*)\]\((${ADDRESS})\)`, "u")
/** A line that is a picture alone: `![words](address)`. */
export const PICTURE = new RegExp(String.raw`^!\[([^\]]*)\]\((${ADDRESS})\)$`, "u")
/** `[words](address)` just typed, its bracket closed at the caret. */
export const TYPED_LINK = new RegExp(String.raw`\[([^[\]]+)\]\((${ADDRESS})\)$`, "u")
const WHOLE_ADDRESS = new RegExp(`^${ADDRESS}$`, "u")
/** An address as a link in Markdown holds it: a space, or a "(" nothing closes, would end the link early. */
export const writtenAddress = (href: string) =>
	WHOLE_ADDRESS.test(href) ? href : href.replaceAll(/\s/gu, "%20").replaceAll("(", "%28").replaceAll(")", "%29")

/** An address on its own: in `<…>`, or bare up to a space or a mark that wraps it. */
const AUTOLINK = /^<(https?:\/\/[^\s<>]+)>/iu
const BARE_ADDRESS = /^(?:https?:\/\/|www\.)(?:\\[\\`*_[\]~<>#|]|[^\s<>*~`\\])+/iu
/** A bare address just typed, and the space after it. */
export const TYPED_ADDRESS = /(?:^|\s)((?:https?:\/\/|www\.)\S+) $/iu

/** A bare address without what the sentence put after it: a full stop, or a bracket it didn't open or close. */
export const bareAddress = (found: string): string => {
	let address = found
	while (/[.,;:!?'"\])[(]$/u.test(address)) {
		if (address.endsWith(")") && address.split(")").length <= address.split("(").length) break
		if (address.endsWith("]") && address.split("]").length <= address.split("[").length) break
		address = address.slice(0, -1)
	}
	return address
}

/**
 * Reads `**bold**`, `_italic_`, `` `code` ``, `~~strike~~`, `[text](url)` and a web address on its own.
 * Anything else is text.
 */
export const readInline = (source: string, marks: ReadonlyArray<Mark> = []): ReadonlyArray<Inline> => {
	const out: Array<Inline> = []
	let text = ""
	const flush = () => {
		if (text !== "") out.push(marks.length > 0 ? { text, marks } : { text })
		text = ""
	}
	let i = 0
	while (i < source.length) {
		const rest = source.slice(i)
		const ch = source[i]!
		if (ch === "\\" && i + 1 < source.length) {
			text += source[i + 1] === "\n" ? "\n" : source[i + 1]
			i += 2
			continue
		}
		if (ch === "`") {
			const opening = /^`+/u.exec(rest)![0]
			const body = rest.slice(opening.length)
			const closing = Array.from(body.matchAll(/`+/gu)).find((run) => run[0].length === opening.length)
			if (closing === undefined) {
				text += opening
				i += opening.length
				continue
			}
			flush()
			const value = body.slice(0, closing.index).replace(/\r\n|[\r\n]/gu, " ")
			const trim = value.startsWith(" ") && value.endsWith(" ") && /[^ ]/u.test(value)
			out.push({ text: trim ? value.slice(1, -1) : value, marks: [...marks, "code"] })
			i += opening.length + closing.index + closing[0].length
			continue
		}
		const link = INLINE_LINK.exec(rest)
		if (link !== null) {
			flush()
			const href = safeHref(link[2]!)
			const inner = readInline(link[1]!, marks)
			out.push(...(href === undefined ? inner : inner.map((x) => ({ ...x, href }))))
			i += link[0].length
			continue
		}
		const autolink = ch === "<" ? AUTOLINK.exec(rest) : null
		// a bare address starts a word; inside one it's only letters
		const bare = /[hw]/iu.test(ch) && !/[\p{L}\p{N}]/u.test(source[i - 1] ?? "") ? BARE_ADDRESS.exec(rest) : null
		// written Markdown escapes an address's "_" as any other: one character each here, as it's read
		const characters = bare?.[0].match(/\\[\s\S]|[\s\S]/g) ?? []
		const address = autolink?.[1] ?? bareAddress(characters.map((written) => written.slice(-1)).join(""))
		const href = safeHref(address)
		if (href !== undefined) {
			flush()
			out.push(marks.length > 0 ? { text: address, marks, href } : { text: address, href })
			i += autolink?.[0].length ?? characters.slice(0, address.length).join("").length
			continue
		}
		const wrapped = /^(\*\*|__|~~|\*|_)(?=\S)([\s\S]*?\S)\1(?![*_~])/u.exec(rest)
		if (wrapped !== null && !(wrapped[1] === "_" && /\w/u.test(source[i - 1] ?? ""))) {
			flush()
			const mark: Mark = wrapped[1] === "~~" ? "strike" : wrapped[1]!.length === 2 ? "bold" : "italic"
			out.push(...readInline(wrapped[2]!, [...marks, mark]))
			i += wrapped[0].length
			continue
		}
		text += ch
		i += 1
	}
	flush()
	return out
}

// ---- writing ---------------------------------------------------------------------------------------

export const escapeMarkdown = (text: string) => text.replaceAll(/([\\`*_[\]~<>#|])/gu, String.raw`\$1`)

export const codeFence = (text: string, minimum: number) =>
	"`".repeat((text.match(/`+/gu) ?? []).reduce((length, run) => Math.max(length, run.length + 1), minimum))

const inlineCode = (text: string) => {
	const fence = codeFence(text, 1)
	const padded = text.startsWith("`") || text.endsWith("`") ||
		(text.startsWith(" ") && text.endsWith(" ") && /[^ ]/u.test(text))
	return padded ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`
}

export const inlineMarkdown = (content: ReadonlyArray<Inline>) =>
	content
		.map((inline) => {
			if (inline.mention !== undefined) {
				const label = `@${escapeMarkdown(inline.mention.label)}`
				return inline.mention.href === undefined ? label : `[${label}](${writtenAddress(inline.mention.href)})`
			}
			const marks = inline.marks ?? []
			let text = marks.includes("code")
				? inlineCode(inline.text)
				: escapeMarkdown(inline.text).replaceAll("\n", "\\\n")
			if (marks.includes("strike")) text = `~~${text}~~`
			if (marks.includes("italic")) text = `_${text}_`
			if (marks.includes("bold")) text = `**${text}**`
			if (inline.href !== undefined) text = `[${text}](${writtenAddress(inline.href)})`
			return text
		})
		.join("")

/** A paragraph's Markdown, where a line that would read as a list item or a rule ("- x", "1. y", "---") is escaped to stay words. */
export const asWords = (markdown: string) => markdown.replaceAll(/(^|\\\n)(\s*)(?:(\d+)(?=[.)]\s)|(?=[-+]\s|-{3,}\s*(?:\\?\n|$)))/gu, "$1$2$3\\")
