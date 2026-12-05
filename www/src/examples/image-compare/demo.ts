import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ImageCompare } from "../../../../src/ImageCompare.ts"
import { sx } from "../../../../src/Sx.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 44rem)" } })

const svg = (body: string) =>
	`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" viewBox="0 0 1600 1000">${body}</svg>`)}`

// the same kitchen, before and after the refit
const room = (wall: string, cabinet: string, top: string, floor: string, extra: string) => svg(`<rect width="1600" height="1000" fill="${wall}"/><rect y="760" width="1600" height="240" fill="${floor}"/><rect x="120" y="560" width="1360" height="260" fill="${cabinet}"/><rect x="120" y="530" width="1360" height="34" fill="${top}"/><rect x="160" y="140" width="520" height="240" fill="${cabinet}"/><rect x="920" y="140" width="520" height="240" fill="${cabinet}"/><path d="M420 140v240M1180 140v240M460 560v260M800 560v260M1140 560v260" stroke="rgb(0 0 0 / 0.18)" stroke-width="6"/>${extra}`)

export const before = room("#e9dcc3", "#8a5a3c", "#c9b38f", "#9c7f5f", `<rect x="720" y="160" width="160" height="200" fill="#bcd3e0" stroke="#fff" stroke-width="12"/><circle cx="800" cy="70" r="30" fill="#d9c27a"/>`)
export const after = room("#f4f1ea", "#2f4858", "#e7e2d8", "#cbbfa9", `<rect x="720" y="160" width="160" height="200" fill="#cfe3f2" stroke="#fff" stroke-width="12"/><path d="M800 0v90" stroke="#333" stroke-width="5"/><circle cx="800" cy="110" r="36" fill="#e9c46a"/><rect x="560" y="470" width="110" height="60" rx="8" fill="#b5651d"/><rect x="980" y="480" width="50" height="50" rx="8" fill="#6a994e"/>`)

export const Kitchen = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		ImageCompare(h, {
			key: "kitchen",
			props: {
				id: "kitchen",
				label: "Kitchen, before and after the refit",
				before: { src: before, alt: "Kitchen with brown cabinets and a beige wall" },
				after: { src: after, alt: "The same kitchen with dark blue cabinets, a pale wall and a pendant light" },
				width: 1600,
				height: 1000,
				start: 40,
				modes: true,
			},
		}),
	)

export const example = { title: "Before and after", description: "Press anywhere on the picture and drag, or Tab to the handle and use the arrows. Side by side shows both whole." }
