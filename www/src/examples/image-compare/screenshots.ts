import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ImageCompare } from "../../../../src/ImageCompare.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 26rem)" } })

const svg = (body: string) =>
	`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="900" viewBox="0 0 800 900">${body}</svg>`)}`

// a settings page from the last build and this one: the header got shorter and the button moved
const page = (headerHeight: number, button: string, buttonY: number) =>
	svg(`<rect width="800" height="900" fill="#ffffff"/><rect width="800" height="${headerHeight}" fill="#f4f4f5"/><rect x="40" y="${headerHeight / 2 - 14}" width="220" height="28" rx="6" fill="#d4d4d8"/>${[0, 1, 2, 3].map((i) => `<rect x="40" y="${headerHeight + 50 + i * 110}" width="180" height="20" rx="4" fill="#a1a1aa"/><rect x="40" y="${headerHeight + 82 + i * 110}" width="720" height="44" rx="8" fill="#fff" stroke="#d4d4d8" stroke-width="2"/>`).join("")}<rect x="${button === "end" ? 600 : 40}" y="${buttonY}" width="160" height="48" rx="8" fill="#18181b"/>`)

export const Screenshots = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		ImageCompare(h, {
			key: "build",
			props: {
				id: "build",
				label: "Settings page, build 412 against 413",
				before: { src: page(140, "start", 700), alt: "Settings page from build 412, with a tall header and Save at the start", label: "412" },
				after: { src: page(88, "end", 650), alt: "Settings page from build 413, with a shorter header and Save at the end", label: "413" },
				width: 800,
				height: 900,
				vertical: true,
			},
		}),
	)

export const example = { title: "Two builds, stacked", description: "vertical puts one over the other, for a tall page; Up and Down move the line.", order: 1 }
