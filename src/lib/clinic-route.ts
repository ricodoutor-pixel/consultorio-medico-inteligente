/** Rota até a clínica: endereço/CEP -> coordenada (ViaCEP + OpenStreetMap) -> trajeto de carro (OSRM). */
export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface ClinicRoute {
  origin: GeoPoint;
  line: [number, number][];
  km: number;
  /** null quando o serviço de rotas falhou e a distância é em linha reta. */
  minutes: number | null;
}

async function getJson(url: string): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

export function distanceKm(a: GeoPoint, b: GeoPoint): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const s =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(s));
}

async function searchPlace(q: string): Promise<GeoPoint | null> {
  const data = await getJson(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=1&countrycodes=br`,
  );
  const hit = Array.isArray(data) ? data[0] : null;
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

/** Devolve null quando o endereço não foi encontrado. */
export async function geocodeBrazil(text: string): Promise<GeoPoint | null> {
  const query = text.trim();
  const cep = query.match(/^(\d{5})-?(\d{3})$/);
  if (!cep) return searchPlace(query);
  const v = await getJson(`https://viacep.com.br/ws/${cep[1]}${cep[2]}/json/`).catch(() => null);
  if (!v || v.erro) return searchPlace(query);
  const city = `${v.localidade}, ${v.uf}`;
  return (v.logradouro ? await searchPlace(`${v.logradouro}, ${city}`) : null) ?? searchPlace(city);
}

export async function routeByCar(origin: GeoPoint, dest: GeoPoint): Promise<ClinicRoute> {
  try {
    const data = await getJson(
      `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`,
    );
    const r = data?.routes?.[0];
    if (!r) throw new Error("sem rota");
    return {
      origin,
      line: r.geometry.coordinates.map(([lng, lat]: [number, number]) => [lat, lng]),
      km: r.distance / 1000,
      minutes: Math.max(1, Math.round(r.duration / 60)),
    };
  } catch {
    return {
      origin,
      line: [[origin.lat, origin.lng], [dest.lat, dest.lng]],
      km: distanceKm(origin, dest),
      minutes: null,
    };
  }
}

export const formatKm = (km: number) =>
  `${km.toLocaleString("pt-BR", { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;

export const formatMinutes = (min: number) =>
  min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;

export function googleMapsLink(address: string, origin?: GeoPoint | null): string {
  const p = new URLSearchParams({ api: "1", destination: address, travelmode: "driving" });
  if (origin) p.set("origin", `${origin.lat},${origin.lng}`);
  return `https://www.google.com/maps/dir/?${p}`;
}

export const wazeLink = (address: string) => `https://waze.com/ul?q=${encodeURIComponent(address)}&navigate=yes`;

/** Nome em formato de endereço de página. */
export const slugify = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

export const UFS = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
