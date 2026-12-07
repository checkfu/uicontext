// Markdown in a one-line preview, such as a saved message's row: the words, without the marks.

/** `**Ship** it` reads "Ship it"; code fences, links and headings keep their words. */
export const plain = (body: string) =>
	body
		.replace(/```[a-z]*\n?/gu, "")
		.replace(/\*\*(.+?)\*\*/gu, "$1")
		.replace(/(^|\W)[*_](.+?)[*_](?=\W|$)/gu, "$1$2")
		.replace(/`([^`]+)`/gu, "$1")
		.replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
		.replace(/^#+\s+/gmu, "")
		.replace(/^>\s?/gmu, "")
