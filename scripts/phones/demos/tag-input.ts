import { TagInput } from "../../../src/native/TagInput.ts"
import { screen } from "../demo.ts"

export default screen((h) => TagInput(h, { props: { label: "Labels", tags: ["design", "docs"], suggestions: ["design", "docs", "api"], max: 5 } }))
