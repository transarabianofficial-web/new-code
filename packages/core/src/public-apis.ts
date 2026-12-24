import type { SkillKnowledgeSite } from "@opencrew/contracts";

const OPEN_METEO_FORECAST_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
const OPEN_METEO_TIMEOUT_MS = 15_000;
const MAX_OPEN_METEO_RESPONSE_BYTES = 128 * 1024;
const CURRENT_FIELDS = [
  "temperature_2m",
  "relative_humidity_2m",
  "apparent_temperature",
  "is_day",
  "precipitation",
  "weather_code",
  "wind_speed_10m",
] as const;
const DAILY_FIELDS = [
  "weather_code",
  "temperature_2m_max",
  "temperature_2m_min",
  "precipitation_probability_max",
  "precipitation_sum",
  "sunrise",
  "sunset",
] as const;
const CURRENT_UNITS: Record<string, string> = {
  time: "iso8601",
  temperature_2m: "°C",
  relative_humidity_2m: "%",
  apparent_temperature: "°C",
  is_day: "",
  precipitation: "mm",
  weather_code: "wmo code",
  wind_speed_10m: "km/h",
};
const DAILY_UNITS: Record<string, string> = {
  time: "iso8601",
  weather_code: "wmo code",
  temperature_2m_max: "°C",
  temperature_2m_min: "°C",
  precipitation_probability_max: "%",
  precipitation_sum: "mm",
  sunrise: "iso8601",
  sunset: "iso8601",
};

export const OPEN_METEO_ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0); values are reformatted.";
export const OPEN_METEO_API_DOCS_URL = "https://open-meteo.com/en/docs";
export const OPEN_METEO_TERMS_URL = "https://open-meteo.com/en/terms";
export const OPEN_METEO_PRICING_URL = "https://open-meteo.com/en/pricing";
export const OPEN_METEO_DATA_LICENSE_URL = "https://creativecommons.org/licenses/by/4.0/";

export interface OpenMeteoForecastInput {
  latitude: number;
  longitude: number;
  forecastDays?: number;
}

export interface OpenMeteoForecastResult {
  provider: "Open-Meteo";
  attribution: string;
  dataLicenseUrl: string;
  apiDocsUrl: string;
  termsUrl: string;
  pricingUrl: string;
  usageNote: string;
  fetchedAt: string;
  sourceUrl: string;
  forecast: {
    latitude: number;
    longitude: number;
    timezone: string;
    timezoneAbbreviation?: string;
    currentUnits: Record<string, string>;
    current: Record<string, string | number | null>;
    dailyUnits: Record<string, string>;
    daily: Record<string, (string | number | null)[]>;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function parseInput(value: unknown): OpenMeteoForecastInput {
  if (!isRecord(value)) throw new Error("Provide an object with latitude and longitude coordinates.");
  const allowedKeys = new Set(["latitude", "longitude", "forecastDays"]);
  const unexpected = Object.keys(value).find((key) => !allowedKeys.has(key));
  if (unexpected) throw new Error(`Unsupported forecast option: ${unexpected}`);

  const latitude = value.latitude;
  const longitude = value.longitude;
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new Error("latitude must be a finite number between -90 and 90.");
  }
  if (typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error("longitude must be a finite number between -180 and 180.");
  }
  const forecastDays = value.forecastDays ?? 3;
  if (typeof forecastDays !== "number" || !Number.isInteger(forecastDays) || forecastDays < 1 || forecastDays > 7) {
    throw new Error("forecastDays must be an integer between 1 and 7.");
  }
  return { latitude: Object.is(latitude, -0) ? 0 : latitude, longitude: Object.is(longitude, -0) ? 0 : longitude, forecastDays };
}

/** Build a provider URL with a fixed origin and a narrow, validated set of forecast parameters. */
export function buildOpenMeteoForecastUrl(value: unknown): string {
  const input = parseInput(value);
  const url = new URL(OPEN_METEO_FORECAST_ENDPOINT);
  url.searchParams.set("latitude", String(input.latitude));
  url.searchParams.set("longitude", String(input.longitude));
  url.searchParams.set("current", CURRENT_FIELDS.join(","));
  url.searchParams.set("daily", DAILY_FIELDS.join(","));
  url.searchParams.set("forecast_days", String(input.forecastDays));
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("temperature_unit", "celsius");
  url.searchParams.set("wind_speed_unit", "kmh");
  url.searchParams.set("precipitation_unit", "mm");
  return url.toString();
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`Open-Meteo response exceeds the ${maxBytes}-byte limit.`);
  }
  if (!response.body) throw new Error("Open-Meteo returned an empty response.");

  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`Open-Meteo response exceeds the ${maxBytes}-byte limit.`);
      }
      chunks.push(chunk);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

function safeLabel(value: unknown, maxLength = 40): string | undefined {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength || /[\0-\x1f\x7f]/.test(value)) {
    return undefined;
  }
  return value;
}

function finiteOrNull(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error("Open-Meteo returned an invalid numeric forecast value.");
  }
  return value;
}

function validateUnits(raw: unknown, expected: Record<string, string>): Record<string, string> {
  if (!isRecord(raw)) throw new Error("Open-Meteo returned invalid forecast units.");
  for (const [key, expectedValue] of Object.entries(expected)) {
    if (raw[key] !== expectedValue) throw new Error(`Open-Meteo returned unexpected units for ${key}.`);
  }
  return { ...expected };
}

function normalizeCurrent(raw: unknown): Record<string, string | number | null> {
  if (!isRecord(raw)) throw new Error("Open-Meteo returned an invalid current forecast.");
  const time = safeLabel(raw.time, 32);
  if (!time || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(time)) {
    throw new Error("Open-Meteo returned an invalid current forecast time.");
  }
  const current: Record<string, string | number | null> = { time };
  for (const key of CURRENT_FIELDS) {
    const value = finiteOrNull(raw[key]);
    if (key === "is_day" && value !== null && value !== 0 && value !== 1) {
      throw new Error("Open-Meteo returned an invalid is_day value.");
    }
    if (key === "weather_code" && value !== null && (!Number.isInteger(value) || value < 0 || value > 99)) {
      throw new Error("Open-Meteo returned an invalid weather_code value.");
    }
    current[key] = value;
  }
  return current;
}

function normalizeDaily(raw: unknown, forecastDays: number): Record<string, (string | number | null)[]> {
  if (!isRecord(raw)) throw new Error("Open-Meteo returned an invalid daily forecast.");
  const dates = raw.time;
  if (
    !Array.isArray(dates) ||
    dates.length < 1 ||
    dates.length > forecastDays ||
    dates.some((date) => typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date))
  ) {
    throw new Error("Open-Meteo returned invalid daily forecast dates.");
  }
  const daily: Record<string, (string | number | null)[]> = { time: dates as string[] };
  for (const key of DAILY_FIELDS) {
    const values = raw[key];
    if (!Array.isArray(values) || values.length !== dates.length) {
      throw new Error(`Open-Meteo returned an invalid daily forecast for ${key}.`);
    }
    daily[key] = values.map((value) => {
      if (key === "sunrise" || key === "sunset") {
        if (value === null) return null;
        const time = safeLabel(value, 32);
        if (!time || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(time)) {
          throw new Error(`Open-Meteo returned an invalid ${key} value.`);
        }
        return time;
      }
      const numericValue = finiteOrNull(value);
      if (key === "weather_code" && numericValue !== null && (!Number.isInteger(numericValue) || numericValue < 0 || numericValue > 99)) {
        throw new Error("Open-Meteo returned an invalid daily weather_code value.");
      }
      return numericValue;
    });
  }
  return daily;
}

/**
 * Read a small, read-only Open-Meteo forecast. The fixed host, bounded fields, strict input
 * validation, timeout, redirect refusal, and response cap intentionally prevent arbitrary URL
 * fetching and oversized responses. This public endpoint is only free for non-commercial use.
 */
export async function fetchOpenMeteoForecast(
  input: unknown,
  fetcher: typeof fetch = fetch,
): Promise<OpenMeteoForecastResult> {
  const parsedInput = parseInput(input);
  const sourceUrl = buildOpenMeteoForecastUrl(parsedInput);
  const response = await fetcher(sourceUrl, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "User-Agent": "OpenCrew-Open-Meteo/1.0",
    },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(OPEN_METEO_TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`Open-Meteo returned HTTP ${response.status}; no retry was attempted.`);
  }
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("json")) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error("Open-Meteo returned a non-JSON response.");
  }
  const text = await readBoundedBody(response, MAX_OPEN_METEO_RESPONSE_BYTES);
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error("Open-Meteo returned invalid JSON.");
  }
  if (!isRecord(payload)) throw new Error("Open-Meteo returned an unexpected forecast response.");

  const latitude = payload.latitude;
  const longitude = payload.longitude;
  const timezone = safeLabel(payload.timezone, 80);
  const hasTimezoneAbbreviation = payload.timezone_abbreviation !== undefined && payload.timezone_abbreviation !== null;
  const timezoneAbbreviation = hasTimezoneAbbreviation ? safeLabel(payload.timezone_abbreviation, 24) : undefined;
  if (
    typeof latitude !== "number" || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
    typeof longitude !== "number" || !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
    !timezone || !/^[A-Za-z0-9_+.-]+(?:\/[A-Za-z0-9_+.-]+)*$/.test(timezone) ||
    (hasTimezoneAbbreviation && (!timezoneAbbreviation || !/^[A-Za-z0-9+:-]{1,24}$/.test(timezoneAbbreviation)))
  ) {
    throw new Error("Open-Meteo returned invalid forecast location metadata.");
  }

  const forecast: OpenMeteoForecastResult["forecast"] = {
    latitude,
    longitude,
    timezone,
    ...(timezoneAbbreviation ? { timezoneAbbreviation } : {}),
    currentUnits: validateUnits(payload.current_units, CURRENT_UNITS),
    current: normalizeCurrent(payload.current),
    dailyUnits: validateUnits(payload.daily_units, DAILY_UNITS),
    daily: normalizeDaily(payload.daily, parsedInput.forecastDays ?? 3),
  };

  return {
    provider: "Open-Meteo",
    attribution: OPEN_METEO_ATTRIBUTION,
    dataLicenseUrl: OPEN_METEO_DATA_LICENSE_URL,
    apiDocsUrl: OPEN_METEO_API_DOCS_URL,
    termsUrl: OPEN_METEO_TERMS_URL,
    pricingUrl: OPEN_METEO_PRICING_URL,
    usageNote: "The free/open-access API is non-commercial only and is limited to fewer than 10,000 API calls/day, 5,000/hour, and 600/minute; limits apply per IP and application, and requests with many variables can count as multiple calls. This client does not cache or deduplicate requests, and it does not enforce quotas locally or across instances; monitor aggregate weighted usage where deployments share limits. Open-Meteo's privacy notice says troubleshooting logs may include geographic coordinates and are deleted after 90 days. Confirm before sending precise or private locations. No retry is attempted; recheck current terms and pricing.",
    fetchedAt: new Date().toISOString(),
    sourceUrl,
    forecast,
  };
}

export const REST_COUNTRIES_API_DOCS_SITE: SkillKnowledgeSite = {
  id: "site_api_rest_countries",
  title: "REST Countries API",
  url: "https://restcountries.com/",
  kind: "docs",
  topics: ["countries", "country codes", "regions", "capital cities", "languages", "currencies"],
  description: "Provider documentation for the keyless country profile endpoint. The Public APIs directory lists HTTPS and CORS support; quotas, data license, and privacy terms must still be checked with the provider before production use.",
};

export const WORLD_BANK_API_DOCS_SITE: SkillKnowledgeSite = {
  id: "site_api_world_bank",
  title: "World Bank Open Data API Documentation",
  url: "https://datahelpdesk.worldbank.org/knowledgebase/topics/125589",
  kind: "docs",
  topics: ["World Bank Open Data", "country indicators", "historical economic data", "API v2"],
  description: "Official API knowledge base. The Public APIs directory lists the World Bank API as keyless HTTPS with no CORS; use server-side only and confirm current data definitions and terms.",
};

export interface RestCountryProfileResult {
  provider: "REST Countries";
  fetchedAt: string;
  sourceUrl: string;
  apiDocsUrl: string;
  usageNote: string;
  country: {
    commonName: string;
    officialName: string;
    alpha2Code: string;
    alpha3Code: string;
    capital: string[];
    region: string;
    subregion: string;
    population: number;
    languages: string[];
    currencies: { code: string; name: string; symbol: string | null }[];
  };
}

export interface WorldBankIndicatorResult {
  provider: "World Bank Open Data";
  countryCode: string;
  indicatorId: string;
  fetchedAt: string;
  sourceUrl: string;
  apiDocsUrl: string;
  usageNote: string;
  observations: { year: string; value: number | null }[];
}

const REST_COUNTRIES_ORIGIN = "https://restcountries.com";
const WORLD_BANK_ORIGIN = "https://api.worldbank.org";
const REST_COUNTRIES_FIELDS = ["name", "cca2", "cca3", "capital", "region", "subregion", "population", "languages", "currencies"];
const PUBLIC_API_TIMEOUT_MS = 10_000;
const MAX_REST_COUNTRIES_RESPONSE_BYTES = 64 * 1024;
const MAX_WORLD_BANK_RESPONSE_BYTES = 128 * 1024;

function parseCountryCode(value: unknown): string {
  if (typeof value !== "string" || value.length > 3) throw new Error("countryCode must be a two- or three-letter ISO country code.");
  const code = value.toUpperCase();
  if (!/^[A-Z]{2,3}$/.test(code)) throw new Error("countryCode must be a two- or three-letter ISO country code.");
  return code;
}

function buildRestCountriesUrl(value: unknown): { code: string; url: string } {
  if (!isRecord(value)) throw new Error("Provide an object with countryCode.");
  const allowedKeys = new Set(["countryCode"]);
  const unexpected = Object.keys(value).find((key) => !allowedKeys.has(key));
  if (unexpected) throw new Error(`Unsupported REST Countries option: ${unexpected}`);
  const code = parseCountryCode(value.countryCode);
  const url = new URL(`/v3.1/alpha/${encodeURIComponent(code)}`, REST_COUNTRIES_ORIGIN);
  url.searchParams.set("fields", REST_COUNTRIES_FIELDS.join(","));
  return { code, url: url.toString() };
}

/** Build a keyless, fixed-host country lookup URL from an ISO-2 or ISO-3 code. */
export function buildRestCountriesProfileUrl(value: unknown): string {
  return buildRestCountriesUrl(value).url;
}

function parseIndicatorId(value: unknown): string {
  if (typeof value !== "string" || value.length > 48) {
    throw new Error("indicatorId must be a dot-separated World Bank indicator code, for example SP.POP.TOTL.");
  }
  const indicatorId = value.toUpperCase();
  if (!/^[A-Z0-9_]+(?:\.[A-Z0-9_]+)+$/.test(indicatorId)) {
    throw new Error("indicatorId must be a dot-separated World Bank indicator code, for example SP.POP.TOTL.");
  }
  return indicatorId;
}

function buildWorldBankUrl(value: unknown): { countryCode: string; indicatorId: string; observationCount: number; url: string } {
  if (!isRecord(value)) throw new Error("Provide an object with countryCode and indicatorId.");
  const allowedKeys = new Set(["countryCode", "indicatorId", "observationCount"]);
  const unexpected = Object.keys(value).find((key) => !allowedKeys.has(key));
  if (unexpected) throw new Error(`Unsupported World Bank option: ${unexpected}`);
  const countryCode = parseCountryCode(value.countryCode);
  if (countryCode.length !== 3) throw new Error("World Bank countryCode must be a three-letter ISO country code.");
  const indicatorId = parseIndicatorId(value.indicatorId);
  const observationCount = value.observationCount ?? 10;
  if (typeof observationCount !== "number" || !Number.isInteger(observationCount) || observationCount < 1 || observationCount > 20) {
    throw new Error("observationCount must be an integer between 1 and 20.");
  }
  const url = new URL(
    `/v2/country/${encodeURIComponent(countryCode)}/indicator/${encodeURIComponent(indicatorId)}`,
    WORLD_BANK_ORIGIN,
  );
  url.searchParams.set("format", "json");
  url.searchParams.set("per_page", String(observationCount));
  return { countryCode, indicatorId, observationCount, url: url.toString() };
}

/** Build a bounded, keyless World Bank indicator request for one ISO-3 country. */
export function buildWorldBankIndicatorUrl(value: unknown): string {
  return buildWorldBankUrl(value).url;
}

async function readPublicApiBody(response: Response, maxBytes: number, provider: string): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`${provider} response exceeds the ${maxBytes}-byte limit.`);
  }
  if (!response.body) throw new Error(`${provider} returned an empty response.`);
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      total += chunk.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`${provider} response exceeds the ${maxBytes}-byte limit.`);
      }
      chunks.push(chunk);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  return Buffer.concat(chunks, total).toString("utf8");
}

async function fetchPublicApiJson(
  rawUrl: string,
  expectedOrigin: string,
  provider: string,
  maxBytes: number,
  fetcher: typeof fetch,
): Promise<unknown> {
  const url = new URL(rawUrl);
  if (url.protocol !== "https:" || url.origin !== expectedOrigin) throw new Error(`${provider} request was outside its fixed HTTPS host.`);
  const response = await fetcher(url.toString(), {
    method: "GET",
    headers: { Accept: "application/json", "User-Agent": "OpenCrew-Public-API/1.0" },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(PUBLIC_API_TIMEOUT_MS),
  });
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`${provider} returned HTTP ${response.status}; no retry was attempted.`);
  }
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.includes("json")) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`${provider} returned a non-JSON response.`);
  }
  const text = await readPublicApiBody(response, maxBytes, provider);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${provider} returned invalid JSON.`);
  }
}

function stringList(value: unknown, field: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new Error(`REST Countries returned an invalid ${field} value.`);
  return value.map((entry) => {
    const label = safeLabel(entry, 100);
    if (!label) throw new Error(`REST Countries returned an invalid ${field} value.`);
    return label;
  });
}

/** Read one country profile by ISO code. Only a narrow, normalized subset of public metadata is returned. */
export async function fetchRestCountriesProfile(
  input: unknown,
  fetcher: typeof fetch = fetch,
): Promise<RestCountryProfileResult> {
  const { code, url: sourceUrl } = buildRestCountriesUrl(input);
  const payload = await fetchPublicApiJson(sourceUrl, REST_COUNTRIES_ORIGIN, "REST Countries", MAX_REST_COUNTRIES_RESPONSE_BYTES, fetcher);
  const rawCountry = Array.isArray(payload) ? payload[0] : payload;
  if (!isRecord(rawCountry) || !isRecord(rawCountry.name)) throw new Error("REST Countries returned an unexpected country profile.");
  const commonName = safeLabel(rawCountry.name.common, 120);
  const officialName = safeLabel(rawCountry.name.official, 200);
  const alpha2Code = safeLabel(rawCountry.cca2, 2);
  const alpha3Code = safeLabel(rawCountry.cca3, 3);
  const region = rawCountry.region === "" ? "" : safeLabel(rawCountry.region, 80);
  const subregion = rawCountry.subregion === "" ? "" : safeLabel(rawCountry.subregion, 80);
  const population = rawCountry.population;
  if (
    !commonName || !officialName || !alpha2Code || !/^[A-Z]{2}$/.test(alpha2Code) ||
    !alpha3Code || !/^[A-Z]{3}$/.test(alpha3Code) || region === undefined || subregion === undefined ||
    typeof population !== "number" || !Number.isSafeInteger(population) || population < 0 ||
    (code !== alpha2Code && code !== alpha3Code)
  ) {
    throw new Error("REST Countries returned invalid country metadata.");
  }
  const rawLanguages = rawCountry.languages;
  if (rawLanguages !== undefined && rawLanguages !== null && !isRecord(rawLanguages)) {
    throw new Error("REST Countries returned invalid languages.");
  }
  const languages = rawLanguages && isRecord(rawLanguages)
    ? Object.values(rawLanguages).map((language) => {
        const label = safeLabel(language, 100);
        if (!label) throw new Error("REST Countries returned invalid languages.");
        return label;
      })
    : [];
  const rawCurrencies = rawCountry.currencies;
  if (rawCurrencies !== undefined && rawCurrencies !== null && !isRecord(rawCurrencies)) {
    throw new Error("REST Countries returned invalid currencies.");
  }
  const currencies = rawCurrencies && isRecord(rawCurrencies)
    ? Object.entries(rawCurrencies).map(([currencyCode, value]) => {
        if (!/^[A-Z]{3}$/.test(currencyCode) || !isRecord(value)) throw new Error("REST Countries returned invalid currencies.");
        const name = safeLabel(value.name, 100);
        const symbol = value.symbol === null || value.symbol === undefined ? null : safeLabel(value.symbol, 16);
        if (!name || (value.symbol !== null && value.symbol !== undefined && !symbol)) throw new Error("REST Countries returned invalid currencies.");
        return { code: currencyCode, name, symbol: symbol ?? null };
      })
    : [];
  return {
    provider: "REST Countries",
    fetchedAt: new Date().toISOString(),
    sourceUrl,
    apiDocsUrl: REST_COUNTRIES_API_DOCS_SITE.url,
    usageNote: "The Public APIs directory lists REST Countries as keyless, HTTPS, and CORS-enabled. Provider quotas, terms, data licensing, privacy practices, and availability have not been independently verified here; recheck the provider before production use and avoid polling. This client makes one read-only request, sends only the country code, and does not retry, cache, or enforce a provider quota.",
    country: {
      commonName,
      officialName,
      alpha2Code,
      alpha3Code,
      capital: stringList(rawCountry.capital, "capital"),
      region,
      subregion,
      population,
      languages,
      currencies,
    },
  };
}

/** Read up to 20 dated observations for one World Bank indicator and ISO-3 country. */
export async function fetchWorldBankIndicator(
  input: unknown,
  fetcher: typeof fetch = fetch,
): Promise<WorldBankIndicatorResult> {
  const { countryCode, indicatorId, observationCount, url: sourceUrl } = buildWorldBankUrl(input);
  const payload = await fetchPublicApiJson(sourceUrl, WORLD_BANK_ORIGIN, "World Bank", MAX_WORLD_BANK_RESPONSE_BYTES, fetcher);
  if (!Array.isArray(payload) || (payload[1] !== null && !Array.isArray(payload[1]))) {
    throw new Error("World Bank returned an unexpected indicator response.");
  }
  const rawObservations = (payload[1] ?? []) as unknown[];
  if (rawObservations.length > observationCount) throw new Error("World Bank returned more observations than requested.");
  const observations = rawObservations.map((entry) => {
    if (!isRecord(entry) || typeof entry.date !== "string" || !/^\d{4}$/.test(entry.date)) {
      throw new Error("World Bank returned an invalid indicator year.");
    }
    if (entry.countryiso3code !== undefined && entry.countryiso3code !== "" && entry.countryiso3code !== countryCode) {
      throw new Error("World Bank returned a different country than requested.");
    }
    if (entry.indicator && isRecord(entry.indicator) && entry.indicator.id !== undefined && entry.indicator.id !== indicatorId) {
      throw new Error("World Bank returned a different indicator than requested.");
    }
    const value = entry.value;
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) {
      throw new Error("World Bank returned an invalid indicator value.");
    }
    return { year: entry.date, value: value as number | null };
  });
  return {
    provider: "World Bank Open Data",
    countryCode,
    indicatorId,
    fetchedAt: new Date().toISOString(),
    sourceUrl,
    apiDocsUrl: WORLD_BANK_API_DOCS_SITE.url,
    usageNote: "The Public APIs directory lists the World Bank API as keyless HTTPS and not CORS-enabled. This server-side client sends only a country code and indicator ID, requests at most 20 observations, and makes one read-only call with no retry, cache, or quota enforcement. Values may be missing or revised; verify the official indicator definition, unit, period, and current terms before analysis, and do not treat these data as financial advice.",
    observations,
  };
}
