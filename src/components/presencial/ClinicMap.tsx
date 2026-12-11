import { useEffect } from "react";
import { MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, ZoomControl, useMap } from "react-leaflet";
import { Link } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { PartnerClinic } from "@/data/partner-clinics";
import type { ClinicRoute } from "@/lib/clinic-route";

const BRAZIL: L.LatLngBoundsExpression = [[-33.8, -73.9], [5.3, -34.8]];

const clinicIcon = (active: boolean) =>
  L.divIcon({
    className: "",
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<span class="relative flex h-9 w-9 items-center justify-center">
      <span class="absolute h-9 w-9 rounded-full bg-emerald-400/70 animate-ping motion-reduce:animate-none"></span>
      <span class="absolute h-7 w-7 rounded-full bg-emerald-400/40"></span>
      <span class="relative rounded-full border-2 border-white bg-emerald-500 shadow-lg ${active ? "h-6 w-6" : "h-4 w-4"}"></span>
    </span>`,
  });

const originIcon = L.divIcon({
  className: "",
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  html: '<span class="block h-[18px] w-[18px] rounded-full border-[3px] border-white bg-sky-500 shadow-lg"></span>',
});

function Camera({ selected, route, home }: { selected: PartnerClinic | null; route: ClinicRoute | null; home?: PartnerClinic }) {
  const map = useMap();

  useEffect(() => {
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(map.getContainer());
    return () => ro.disconnect();
  }, [map]);

  useEffect(() => {
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (route && route.line.length > 1) map.fitBounds(L.latLngBounds(route.line), { padding: [48, 48], animate });
    else if (selected) map.flyTo([selected.latitude, selected.longitude], 17, { animate, duration: 1.5 });
    else if (home) map.setView([home.latitude, home.longitude], 13, { animate: false });
    else map.fitBounds(BRAZIL, { animate });
  }, [map, selected, route, home]);

  return null;
}

interface Props {
  clinics: PartnerClinic[];
  selected: PartnerClinic | null;
  route: ClinicRoute | null;
  /** Sem ele, o ponto abre um balão com o link da clínica. */
  onSelect?: (c: PartnerClinic) => void;
  /** Clínica em que o mapa abre, com zoom de cidade; sem ela, abre no Brasil inteiro. */
  home?: PartnerClinic;
  /** Falso dentro de página rolável, para a roda do mouse não prender no mapa. */
  scrollZoom?: boolean;
}

// Mesmas camadas de satélite do mapa de /profissionais (Esri).
export default function ClinicMap({ clinics, selected, route, onSelect, home, scrollZoom = true }: Props) {
  return (
    <MapContainer scrollWheelZoom={scrollZoom} bounds={BRAZIL} zoomControl={false} minZoom={3} maxZoom={18} className="h-full w-full" style={{ background: "#0a0f14" }}>
      <ZoomControl position="topleft" />
      <TileLayer
        attribution="Imagens &copy; Esri, Maxar, Earthstar Geographics | Busca e rotas &copy; OpenStreetMap, OSRM"
        url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
      />
      <TileLayer
        url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
        opacity={0.85}
      />
      <Camera selected={selected} route={route} home={home} />
      {route && (
        <>
          <Polyline positions={route.line} pathOptions={{ color: "#052e16", weight: 10, opacity: 0.6 }} />
          <Polyline
            positions={route.line}
            pathOptions={{ color: "#22c55e", weight: 5, dashArray: route.minutes === null ? "8 10" : undefined }}
          />
          <Marker position={[route.origin.lat, route.origin.lng]} icon={originIcon} alt="Seu ponto de partida" />
        </>
      )}
      {clinics.map((c) => (
        <Marker
          key={c.id}
          position={[c.latitude, c.longitude]}
          icon={clinicIcon(c.id === selected?.id)}
          alt={`Abrir ${c.name}`}
          eventHandlers={onSelect && { click: () => onSelect(c) }}
        >
          {onSelect
            ? <Tooltip direction="top" offset={[0, -16]}>{c.name}</Tooltip>
            : <Popup offset={[0, -8]} closeButton={false}><strong>{c.name.split(/[(—]/)[0].trim()} — {c.city}</strong><br /><Link to={`/presencial/${c.slug}`} className="inline-block py-2 font-semibold underline">Ver clínica e agendar</Link></Popup>}
        </Marker>
      ))}
    </MapContainer>
  );
}
