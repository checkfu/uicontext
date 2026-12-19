import { Block } from "../Blocks.ts"
import { blockStyles, classOf } from "../EditorBlocks.ts"
import type { EditorArgs } from "../EditorMount.ts"
import { el } from "./Dom.ts"

// Files the person added to the page: the row under a file's card while it uploads (`uploadRow`,
// painted from the app's `uploads`), and how a file the app has stored takes its preview's place
// (`storedPictures`, `swapPictures`). `Draw.ts` draws the row; `EditorMount.ts` paints it and swaps
// the stored files in when the app sends their addresses.

export type Stored = { readonly image?: Block["image"]; readonly embed?: Block["embed"] }

/** Pictures and files the app has stored since `before`: each preview's address, with what replaces it. */
export const storedPictures = (before: ReadonlyArray<Block>, after: ReadonlyArray<Block>) => {
	const stored = new Map<string, Stored>()
	let now: Map<string, Block> | undefined
	for (const b of before) {
		if (b.image?.uploading !== true && b.embed?.uploading !== true) continue
		now ??= new Map(after.map((a) => [a.id, a]))
		const { image, embed } = now.get(b.id) ?? {}
		if (b.image?.uploading === true && image !== undefined && image.uploading !== true && image.src !== b.image.src) stored.set(b.image.src, { image })
		const preview = b.embed?.href
		if (b.embed?.uploading === true && preview !== undefined && embed !== undefined && embed.uploading !== true && embed.href !== preview) stored.set(preview, { embed })
	}
	return stored
}

/** Puts stored pictures and files in place of their previews. */
export const swapPictures = (blocks: ReadonlyArray<Block>, stored: ReadonlyMap<string, Stored>) =>
	blocks.map((b) => {
		const image = b.image === undefined ? undefined : stored.get(b.image.src)?.image
		if (image !== undefined) return { ...b, image }
		const embed = b.embed?.uploading !== true || b.embed.href === undefined ? undefined : stored.get(b.embed.href)?.embed
		return embed === undefined ? b : { ...b, embed }
	})

/**
 * Under a file's card while it uploads: a bar, how far it got, and Cancel; once it stops, why, with
 * Retry and Remove. `paintUpload` fills it in from the app's `uploads`.
 */
export const uploadRow = (words: EditorArgs["words"]) => {
	const row = el("div", classOf(blockStyles.uploadRow))
	row.dataset.upload = ""
	const track = el("span", classOf(blockStyles.uploadTrack))
	const fill = el("span", classOf(blockStyles.uploadFill))
	fill.dataset.fill = ""
	track.append(fill)
	const status = el("span", classOf(blockStyles.uploadStatus))
	status.dataset.status = ""
	status.setAttribute("role", "status")
	status.textContent = words.uploading
	const button = (action: string, label: string) => {
		const b = el("button", classOf(blockStyles.uploadButton))
		b.type = "button"
		b.dataset.action = action
		b.textContent = label
		return b
	}
	const retry = button("retry-upload", words.retry)
	retry.hidden = true
	row.append(track, status, retry, button("cancel-upload", words.cancel))
	return row
}

/** Shows a file's progress, or why it stopped, in its `uploadRow`. */
export const paintUpload = (row: HTMLElement, upload: EditorArgs["uploads"][number] | undefined, words: EditorArgs["words"]) => {
	const failed = upload?.failed === true
	row.toggleAttribute("data-failed", failed)
	const fill = row.querySelector<HTMLElement>("[data-fill]")
	if (fill !== null) fill.style.transform = `scaleX(${failed ? 0 : Math.min(1, Math.max(0, upload?.fraction ?? 0))})`
	const status = row.querySelector<HTMLElement>("[data-status]")
	const text = upload?.status ?? words.uploading
	if (status !== null && status.textContent !== text) status.textContent = text
	const retry = row.querySelector<HTMLButtonElement>('[data-action="retry-upload"]')
	if (retry !== null) retry.hidden = !failed
	const cancel = row.querySelector<HTMLButtonElement>('[data-action="cancel-upload"]')
	if (cancel !== null) cancel.textContent = failed ? words.remove : words.cancel
}
