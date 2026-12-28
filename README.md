# D3 Network Graph — UI Builder custom component

A configurable D3 chart for ServiceNow UI Builder.

- **Component tag:** `x-1295779-network-chart-uic`
- **Scope:** `x_1295779_network_0`
- **Renderer:** Seismic (`@servicenow/ui-renderer-snabbdom`) + D3 v7

## Develop & deploy

```bash
npm install
snc ui-component develop --open
snc ui-component deploy
```

Fill in the property list (`now-ui.json` + `index.js` defaults) and the D3 rendering
(`src/x-1295779-network-chart-uic/chart.js`), then document the properties and events here.

## Metrics Portal — configuring the chart with one JSON object (`displayConfig`)

Alongside the ~71 individual properties above, this chart accepts its **entire** configuration as a
single JSON object on the **`displayConfig`** property (_Data · Display config_). This is what the
[Metrics Portal](https://github.com/nblaisdell2/SNCMetricsPortal) binds: a visualization's settings
live as a row in a ServiceNow table (`x_1295779_metpo_viz_*`) and the REST API returns that row as one
`display_config` object. Because every chart type accepts the same property, one code path configures
any chart — the caller never has to know which properties this particular chart exposes.

**Keys** are the ServiceNow column names in `snake_case`, which are exactly the `snake_case` of this
chart's own property names (`show_legend` → `legendShow`, `y_axis_label` → `yAxisLabel`). camelCase keys
are accepted too, so hand-authored JSON in UI Builder stays ergonomic. Keys this chart doesn't declare
are ignored (and logged to the console, so a typo isn't silent); `null` values are treated as "not set".

**Precedence is strict** — this is the part worth internalizing:

| `displayConfig`         | What the chart uses                                                                                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| absent, `null`, or `{}` | The individual properties, exactly as always. **Nothing changes if you don't use this.**                                                                                                 |
| non-empty               | **The object wins outright.** Every individual property is ignored, and any key the object omits falls back to that property's **default** — _not_ to whatever the property panel holds. |

That second row is deliberate: it makes the object authoritative, so the same `display_config` renders
the same chart on every instance regardless of panel state.

**Data is never configuration.** This chart's data lives on **`data`** and is always taken from that bound property — never from
