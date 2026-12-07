// Each app on the home page titles its screen with an h1, as it should on its own. Here the page's
// own title is the only level 1: the apps' titles read as level 2, under it.

const level = (heading: Element) => {
	if (!heading.hasAttribute("aria-level")) heading.setAttribute("aria-level", "2")
}

/** Keeps the apps' h1s at level 2 as they render. */
export const nestAppHeadings = (root: HTMLElement): (() => void) => {
	const sweep = () => root.querySelectorAll("[data-app-island] h1").forEach(level)
	sweep()
	const observer = new MutationObserver(sweep)
	observer.observe(root, { childList: true, subtree: true })
	return () => observer.disconnect()
}

/** The same in the server's HTML, so the page reads right before it hydrates: every h1 after the page's own. */
export const nestAppHeadingsHtml = (page: string): string => {
	let seen = 0
	return page.replaceAll(/<h1(?=[\s>])(?![^>]*\baria-level=)/gu, (tag) => (seen++ === 0 ? tag : '<h1 aria-level="2"'))
}
