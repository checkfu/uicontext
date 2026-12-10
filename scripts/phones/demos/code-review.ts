import { DiffReview } from "../../../src/native/DiffReview.ts"
import { padded } from "../demo.ts"

export default padded((h) => DiffReview(h, {
	props: {
		id: "webhook-retries",
		files: [
			{
				path: "src/webhooks/send.ts",
				before: "export async function deliver(hook, event) {\n  const response = await fetch(hook.url, { method: \"POST\" })\n  if (!response.ok) throw new DeliveryFailed(hook.id)\n}\n",
				after: "export async function deliver(hook, event) {\n  for (let attempt = 1; ; attempt++) {\n    const response = await fetch(hook.url, { method: \"POST\" })\n    if (response.ok) return\n    if (attempt >= 3) throw new DeliveryFailed(hook.id)\n    await sleep(1000 * 2 ** (attempt - 1))\n  }\n}\n",
			},
		],
		comments: [{ id: "c1", path: "src/webhooks/send.ts", side: "after", line: 5, body: "Read the limit from config.", author: "Rohan Mehta", state: "draft" }],
		can: ["comment", "verdict"],
	},
}))
