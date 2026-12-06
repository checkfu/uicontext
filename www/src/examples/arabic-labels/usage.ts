import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { LocaleProvider } from "../../../../src/Locale.ts"
import { ar } from "../../../../src/locale/ar.ts"

// Pass the Arabic labels to the provider. Arabic reads right to left, so the provider sets the
// direction from the language: spread it on the element around the app.
export const Arabic = <M>(h: Html.H<M>, app: View.Content<M>) =>
	LocaleProvider(h, { props: { locale: "ar-EG", labels: ar }, view: (l) => h.div.attrs({ lang: l.locale, dir: l.direction }).children(app) })
