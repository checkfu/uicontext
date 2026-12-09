import { SimilarList } from "../../../src/native/SimilarList.ts"
import { none, padded } from "../demo.ts"

export default padded((h) => SimilarList(h, {
	items: [
		{ id: "PLT-44", key: "PLT-44", title: "Retry webhooks with exponential backoff", score: 0.61 },
		{ id: "PLT-12", key: "PLT-12", title: "Webhook signatures with a shared secret", score: 0.38, closed: true },
	],
	onOpen: none,
	onMark: none,
}))
