import { createCustomElement, actionTypes } from "@servicenow/ui-core";
import snabbdom from "@servicenow/ui-renderer-snabbdom";
import styles from "./styles.scss";
import { drawChart } from "./chart";
import { SAMPLE_DATA } from "./sampleData";
import { defaultsFrom, resolveDisplayConfig } from "./displayConfig";

const {
  COMPONENT_RENDERED,
  COMPONENT_DOM_READY,
  COMPONENT_PROPERTY_CHANGED,
  COMPONENT_DISCONNECTED,
} = actionTypes;

/**
 * Declared properties and their defaults. Hoisted out of createCustomElement so the
 * SAME object can seed the component AND provide the fallback values a Metrics Portal
 * `displayConfig` falls back to — the two can never drift apart.
 */
const PROPERTIES = {
  // Keep in sync with now-ui.json. JSON-typed defaults (data, customColorPalette) live HERE.
  data: { default: SAMPLE_DATA },
  chartTitle: { default: "CMDB Dependency Map" },
  titleFontSize: { default: 18 },
  titleColor: { default: "#374151" },
  componentWidth: { default: "50%" },
  componentPadding: { default: "12px" },
  backgroundColor: { default: "transparent" },
  borderColor: { default: "" },
  borderWidth: { default: 0 },
  borderRadius: { default: 0 },
  height: { default: 420 },
  chartFontFamily: { default: "" },
  animate: { default: true },
  animationDuration: { default: 800 },
  animationEasing: { default: "cubicOut" },
  animationStagger: { default: 0 },
  hoverHighlight: { default: true },
  hoverColor: { default: "" },
  hoverDimOthers: { default: true },
  dropShadow: { default: true },
  dropShadowColor: { default: "rgba(0,0,0,0.25)" },
  blurAmountPx: { default: 4 },
  enableZoom: { default: true },
  minZoom: { default: 0.25 },
  maxZoom: { default: 4 },
  showZoomControls: { default: true },
  chargeStrength: { default: -180 },
  linkDistance: { default: 60 },
  collidePadding: { default: 4 },
  nodeRadius: { default: 8 },
  nodeRadiusField: { default: "" },
  nodeMinRadius: { default: 4 },
  nodeMaxRadius: { default: 22 },
  nodeStroke: { default: "" },
  nodeStrokeWidth: { default: 0 },
  linkWidth: { default: 1.5 },
  linkWidthField: { default: "" },
  linkColor: { default: "#cbd5e1" },
  linkOpacity: { default: 0.6 },
  directedLinks: { default: false },
  linkColorMode: { default: "static" },
  linkCurvature: { default: 0 },
  linkHoverOpacity: { default: 0.75 },
  linkHover: { default: true },
  showLabels: { default: true },
  labelField: { default: "label" },
  labelFontSize: { default: 11 },
  labelColor: { default: "#374151" },
  showNodeLabels: { default: true },
  nodeLabelPosition: { default: "auto" },
  nodeLabelFontSize: { default: 12 },
  nodeLabelColor: { default: "#374151" },
  showDataLabels: { default: false },
  nodeValueField: { default: "value" },
  dataLabelFontSize: { default: 9 },
  dataLabelColor: { default: "#ffffff" },
  dataLabelFormat: { default: "" },
  colorScheme: { default: "category10" },
  useSeriesColors: { default: true },
  customColorPalette: {
    default: ["#2E93fA", "#66DA26", "#546E7A", "#E91E63", "#FF9800", "#9C27B0"],
  },
  legendShow: { default: true },
  legendPosition: { default: "bottom" },
  legendFontSize: { default: 12 },
  legendInteractive: { default: false },
  simulationTicks: { default: 200 },
  tooltipShow: { default: true },
  tooltipTemplate: {
    default: "{swatch}<strong>{label}</strong><br/>{group}",
  },
  tooltipFollowCursor: { default: true },
  tooltipBackground: { default: "rgba(17,24,39,0.92)" },
  tooltipTextColor: { default: "#ffffff" },
  tooltipFontSize: { default: 12 },
  // Metrics Portal: the entire configuration as one JSON object. Non-empty => it
  // wins outright and every property above is ignored (see ./displayConfig).
  displayConfig: { default: {} },
};

/** Fallback values used when a `displayConfig` omits a key. */
const DEFAULTS = defaultsFrom(PROPERTIES);

/** Chart data — always bound separately, never taken from `displayConfig`. */
const DATA_PROPS = ["data"];

/**
 * The view only renders a single stable container. D3 owns everything inside it
 * and is driven imperatively from the lifecycle action handlers below -- mixing
 * snabbdom's virtual DOM with D3's direct DOM mutation on the same nodes is what
 * you want to avoid, so we keep them on separate elements.
 */
const view = () => <div className="nc-root" />;

/** Resolve the D3 mount node inside the (open) shadow root. */
const getContainer = (host) =>
  host && host.shadowRoot
    ? host.shadowRoot.querySelector(".nc-root") ||
      host.shadowRoot.querySelector("div")
    : null;

/** Coerce a UI Builder value into a CSS length ("50%", "12px"; bare numbers -> px). */
const cssLen = (v, fallback) => {
  if (v === undefined || v === null || v === "") return fallback;
  return /^\d+(\.\d+)?$/.test(String(v)) ? `${v}px` : String(v);
};

/**
 * Is the `data` property usefully populated? Accepts the graph object form
 * ({ nodes: [...], links: [...] }) and tolerates a bare node array.
 * Empty/unbound -> fall back to the built-in sample.
 */
const hasData = (d) => {
  if (Array.isArray(d)) return d.length > 0;
  if (d && typeof d === "object" && Array.isArray(d.nodes))
    return d.nodes.length > 0;
  return false;
};

/** Render with the sample-data fallback applied when `data` is empty. */
const render = ({ host, properties: boundProperties, dispatch }) => {
  // Metrics Portal: a non-empty `displayConfig` object replaces the individual
  // properties wholesale (unset keys fall back to DEFAULTS, data is preserved).
  // Empty ({}) or absent => `boundProperties` is passed straight through.
  const properties = resolveDisplayConfig(
    boundProperties,
    DEFAULTS,
    DATA_PROPS,
  );
  const container = getContainer(host);
  if (!container) return;
  // Configurable outer footprint so the widget need not span the full page width.
  host.style.display = "block";
  host.style.boxSizing = "border-box";
  host.style.width = cssLen(properties.componentWidth, "100%");
  host.style.maxWidth = "100%";
  host.style.padding = cssLen(properties.componentPadding, "0");
  // optional widget border (Header & border section)
  const borderW = parseFloat(properties.borderWidth) || 0;
  host.style.border =
    properties.borderColor && borderW > 0
      ? `${borderW}px solid ${properties.borderColor}`
      : "none";
  host.style.borderRadius = cssLen(properties.borderRadius, "0");
  const data = hasData(properties.data) ? properties.data : SAMPLE_DATA;
  const effectiveProps = { ...properties, data };
  // stash latest inputs so the ResizeObserver can redraw on container resize
  host._ncLast = { container, props: effectiveProps, dispatch };
  try {
    drawChart(container, effectiveProps, dispatch);
    // Record the width we just drew at so the ResizeObserver can distinguish a real
    // resize from its own initial/no-op callback.
    host._ncWidth =
      container.getBoundingClientRect().width || container.clientWidth || 0;
  } catch (e) {
    // Safety net: surface a render failure instead of failing silently.
    container.textContent = `Chart error: ${e && e.message ? e.message : String(e)}`;
    // eslint-disable-next-line no-console
    if (typeof console !== "undefined")
      console.error("[network] render failed", e);
  }
};

createCustomElement("x-1295779-network-chart-uic", {
  renderer: { type: snabbdom },
  view,
  styles,
  properties: PROPERTIES,
  actionHandlers: {
    // Fires after each (re)render -- covers initial paint.
    [COMPONENT_RENDERED]: render,
    // The view is static (doesn't read props), so a property change won't always
    // re-render it. Redraw explicitly when any UI Builder property changes.
    [COMPONENT_PROPERTY_CHANGED]: render,
    // First reliable DOM: wire a ResizeObserver so the chart is responsive to
    // its UI Builder slot without re-animating on every property tweak.
    [COMPONENT_DOM_READY]: (coeffects) => {
      const { host } = coeffects;
      render(coeffects);
      if (typeof ResizeObserver !== "undefined" && !host._ncResizeObserver) {
        const ro = new ResizeObserver(() => {
          const last = host._ncLast;
          if (!last || !last.container) return;
          const w =
            last.container.getBoundingClientRect().width ||
            last.container.clientWidth ||
            0;
          const prevW = host._ncWidth || 0;
          // Only redraw on a genuine width change. observe() fires an initial
          // no-op callback; ignoring it (and height-only changes) keeps the
          // initial settle animation from being snapped to its end state.
          if (Math.abs(w - prevW) < 1) return;
          const wasUnsized = prevW < 1; // first real width after a 0-width initial measure
          host._ncWidth = w;
          drawChart(
            last.container,
            { ...last.props, animate: wasUnsized ? last.props.animate : false },
            last.dispatch,
          );
        });
        const target = getContainer(host);
        if (target) {
          ro.observe(target);
          host._ncResizeObserver = ro;
        }
      }
    },
    [COMPONENT_DISCONNECTED]: ({ host }) => {
      if (host._ncResizeObserver) {
        host._ncResizeObserver.disconnect();
        host._ncResizeObserver = null;
      }
    },
  },
});
