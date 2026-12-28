/*
 * Metrics Portal — single-object component configuration.
 *
 * WHY: the Metrics Portal stores a visualization's look-and-feel as a row in a
 * ServiceNow table (x_1295779_metpo_viz_*), and the REST API hands that row back
 * as one `display_config` JSON object. Rather than teaching the caller which of
 * the ~60 individual UI Builder properties each chart type exposes, every chart
 * accepts that object wholesale on a single `displayConfig` property. One code
 * path configures any chart type.
 *
 * PRECEDENCE (deliberately strict):
 *   - `displayConfig` empty ({}), null, or absent -> ignored; the individual UI
 *     Builder properties apply exactly as they always have. Nothing changes for
 *     anyone not using the Metrics Portal.
 *   - `displayConfig` non-empty -> it takes over completely. Every individual
 *     property is ignored, and any key the object does NOT specify falls back to
 *     the component's DEFAULT — not to whatever the property panel happens to
 *     hold. This is what makes the object authoritative: the same JSON renders
 *     the same chart on every instance, regardless of panel state.
 *
 * KEYS: ServiceNow column names are snake_case (`show_legend`, `y_axis_label`)
 * and the component properties are the camelCase of exactly those names, so keys
 * are normalized snake_case -> camelCase. Already-camelCase keys pass through
 * untouched, which keeps hand-authored JSON in UI Builder ergonomic and means the
 * component doesn't care whether the API camelizes its payload or not.
 *
 * DATA IS NEVER CONFIG: the chart's data properties are listed in DATA_PROPS by
 * the component and are always taken from the bound property, never from
 * `displayConfig` and never from the defaults (which hold the sample data). The
 * Metrics Portal resolver supplies data separately, so a stray `data` key in a
 * config object can't blank a chart.
 */

/**
 * `show_legend` -> `showLegend`. A key with no underscore is already camelCase
 * (or a single word) and is returned untouched.
 */
export const toCamelCase = (key) => {
  const k = String(key).trim();
  if (k.indexOf("_") === -1) return k;
  return k
    .replace(/^_+|_+$/g, "")
    .toLowerCase()
    .replace(/_+([a-z0-9])/g, (_, c) => c.toUpperCase());
};

/**
 * Derive `{ propName: defaultValue }` from the createCustomElement `properties`
 * block, so the defaults used for fallback can never drift from the ones the
 * component actually registers.
 */
export const defaultsFrom = (propertyDefs) => {
  const defaults = {};
  Object.keys(propertyDefs || {}).forEach((name) => {
    defaults[name] = (propertyDefs[name] || {}).default;
  });
  return defaults;
};

/** Coerce the raw property into a plain object ("" / bad JSON / an array -> {}). */
const asConfigObject = (raw) => {
  let cfg = raw;
  // UI Builder can hand a json-typed property through as a string.
  if (typeof cfg === "string") {
    const trimmed = cfg.trim();
    if (!trimmed) return {};
    try {
      cfg = JSON.parse(trimmed);
    } catch (e) {
      if (typeof console !== "undefined") {
        // eslint-disable-next-line no-console
        console.warn(
          "[displayConfig] ignoring unparseable JSON",
          e && e.message,
        );
      }
      return {};
    }
  }
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return {};
  return cfg;
};

/**
 * TYPES: a ServiceNow column and a UI Builder property don't agree on type, and
 * `display_config` is where that bites.
 *
 * JSON-valued config lives in plain String columns — `custom_color_palette` and
 * `y_axis_tick_values` are String, not a list type — so the payload arrives as TEXT:
 * '["#2E93fA","#66DA26"]'. Every chart gates on Array.isArray(), so an unparsed string is
 * silently rejected and the chart falls back to its default palette, which looks exactly like
 * "the field does nothing". Bound directly in UI Builder that same property is json-typed and
 * already an array, which is why it only ever breaks through `display_config`. The other
 * column types have the same problem: a True/False column arrives as "false" — a truthy
 * string, so `props.x !== false` reads as ON forever — and an Integer arrives as "480".
 *
 * The component's declared default is the type oracle. A `null` default (e.g.
 * `yAxisTickValues`) carries no type, so fall back to reading the text itself. A plain String
 * column also invites a bare comma-separated list ("#2E93fA, #66DA26"), which is what people
 * naturally type into one, so honour that for array-valued properties.
 *
 * Returns `undefined` for blank or unreadable text; normalizeConfig treats that as "not set"
 * so the component default wins, rather than handing the chart garbage. A value that already
 * has the right type (any UI Builder binding) is passed straight through untouched.
 */
export const coerceToDefaultType = (value, fallback) => {
  if (typeof value !== "string") return value;
  const text = value.trim();

  const wantsArray = Array.isArray(fallback);
  const wantsObject =
    !wantsArray && fallback !== null && typeof fallback === "object";
  const looksJson = text.charAt(0) === "[" || text.charAt(0) === "{";

  if (wantsArray || wantsObject || looksJson) {
    if (!text) return undefined;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object") return parsed;
    } catch (e) {
      // Not JSON — a bare comma-separated list is still worth honouring below.
    }
    // Only salvage a bare list. Text that *tried* to be JSON and failed is a typo, not a
    // list — handing the chart ["[oops"] is worse than falling back to the default.
    if (wantsArray && !looksJson) {
      const items = text
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        // "25" in a tick-value list has to come back as 25, not "25".
        .map((s) => (/^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s));
      if (items.length) return items;
    }
    if (typeof console !== "undefined") {
      // eslint-disable-next-line no-console
      console.warn(
        "[displayConfig] unreadable JSON-valued property; using the default:",
        text,
      );
    }
    return undefined;
  }

  if (typeof fallback === "boolean") {
    if (text === "true" || text === "1") return true;
    if (text === "false" || text === "0") return false;
    return undefined;
  }

  if (
    typeof fallback === "number" &&
    text !== "" &&
    !Number.isNaN(Number(text))
  ) {
    return Number(text);
  }

  return value;
};

/**
 * snake_case -> camelCase, dropping: keys this component doesn't declare, the
 * data properties, and null/undefined values (a null column means "not set", so
 * the default should win). `false` and `0` are real values and are kept. Text
 * payloads are coerced back to the declared type (see coerceToDefaultType).
 */
export const normalizeConfig = (raw, defaults, dataProps = []) => {
  const cfg = asConfigObject(raw);
  const known = defaults || {};
  const isData = (name) => dataProps.indexOf(name) !== -1;
  const out = {};
  const unknown = [];

  Object.keys(cfg).forEach((rawKey) => {
    const value = cfg[rawKey];
    if (value === null || value === undefined) return;
    const name = toCamelCase(rawKey);
    if (name === "displayConfig" || isData(name)) return;
    if (!Object.prototype.hasOwnProperty.call(known, name)) {
      unknown.push(rawKey);
      return;
    }
    const coerced = coerceToDefaultType(value, known[name]);
    // Blank or unreadable text -> leave it out so the component default wins.
    if (coerced === undefined) return;
    out[name] = coerced;
  });

  // A typo'd key would otherwise fail silently, which is miserable to debug when
  // the config is coming over the wire from a ServiceNow table.
  if (unknown.length && typeof console !== "undefined") {
    // eslint-disable-next-line no-console
    console.warn(
      `[displayConfig] ignoring ${unknown.length} key(s) this component does not declare:`,
      unknown.join(", "),
    );
  }
  return out;
};

/**
 * Resolve the effective property set for a render.
 *
 * @param {object} properties - the component's live properties (incl. displayConfig)
 * @param {object} defaults   - defaultsFrom(PROPERTIES)
 * @param {string[]} dataProps - property names holding chart data (never configurable)
 * @returns {object} `properties` untouched when there is no config; otherwise
 *   defaults overlaid with the config, with the data properties preserved.
 */
export const resolveDisplayConfig = (properties, defaults, dataProps = []) => {
  const props = properties || {};
  const config = normalizeConfig(props.displayConfig, defaults, dataProps);

  // No config -> the individual properties apply, exactly as before.
  if (!Object.keys(config).length) return props;

  const resolved = { ...defaults, ...config };
  // Data is bound separately and always wins over defaults/config.
  dataProps.forEach((name) => {
    resolved[name] = props[name];
  });
  resolved.displayConfig = props.displayConfig;
  return resolved;
};
