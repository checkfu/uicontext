import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { LocaleProvider } from "../../../../src/Locale.ts"
import { es } from "../../../../src/locale/es.ts"

// Pass the Spanish labels to the provider; a key it lacks stays English.
export const Spanish = <M>(h: Html.H<M>, app: View.Content<M>) =>
	LocaleProvider(h, { props: { locale: "es-ES", labels: es }, view: (l) => h.div.attrs({ lang: l.locale, dir: l.direction }).children(app) })
