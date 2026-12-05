import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Lightbox } from "../../../../src/Lightbox.ts"
import { sx } from "../../../../src/Sx.ts"
import { landscape, portrait, receiptImage } from "../_shared/uploads.ts"

const styles = stylex.create({ wrap: { inlineSize: "min(100%, 22rem)" } })

// screenshots and photos attached to a message, small in the thread
export const Attachments = <M>(h: Html.H<M>) =>
	h.div.attrs(sx(styles.wrap)).children(
		Lightbox(h, {
			key: "attachments",
			props: {
				id: "attachments",
				label: "Attachments",
				columns: 3,
				items: [
					{ id: "r", src: receiptImage, alt: "Receipt from Harbor Street Bakery", caption: "receipt.png", width: 600, height: 900 },
					{ id: "p", src: portrait, alt: "Portrait for the team page", caption: "team-photo.png", width: 1200, height: 900 },
					{ id: "l", src: landscape, alt: "Offsite venue by the lake", caption: "venue.png", width: 1600, height: 900 },
				],
			},
		}),
	)

export const example = { title: "Attachments in a thread", description: "Small thumbnails in a message open the same viewer. A tall receipt fits the screen whole, and zooms to read it.", order: 1 }
