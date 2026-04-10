import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { COURT_HIERARCHY, type AppellateCourt, type CourtCategory, generateCourtSlug } from '@/lib/court-mapping';
import DirectionsButton from '@/components/DirectionsButton';
import { Badge } from '@/components/ui/badge';
import { ExternalLink } from 'lucide-react';

const MOROCCO_CENTER: [number, number] = [31.7917, -7.0926];
const MOROCCO_ZOOM = 6;

const MARKER_COLORS: Record<CourtCategory, string> = {
  civil: '#3b82f6',
  commercial: '#f59e0b',
  administrative: '#10b981',
};

const CASSATION_COLOR = '#ef4444';

function createCourtIcon(color: string, size: number = 12): L.DivIcon {
  return L.divIcon({
    className: 'custom-court-marker',
    html: `<div style="
      width: ${size}px; height: ${size}px;
      background: ${color};
      border: 2px solid white;
      border-radius: 50%;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    "></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2)],
  });
}

function createClusterIcon(cluster: any): L.DivIcon {
  const count = cluster.getChildCount();
  const size = count < 10 ? 36 : count < 50 ? 44 : 52;
  return L.divIcon({
    html: `<div style="
      width: ${size}px; height: ${size}px;
      background: rgba(59,130,246,0.8);
      border: 3px solid white;
      border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      color: white; font-weight: bold; font-size: 13px;
      box-shadow: 0 3px 10px rgba(0,0,0,0.3);
    ">${count}</div>`,
    className: 'custom-cluster-icon',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

interface MapMarkerData {
  lat: number;
  lng: number;
  label: string;
  address: string;
  city: string;
  category: CourtCategory;
  level: 'appel' | 'première instance' | 'cassation';
  slug: string;
  parentLabel?: string;
  childCount?: number;
  portalLabel: string;
}

function buildMarkers(
  categoryFilter: string,
  cityFilter: string,
  searchQuery: string
): MapMarkerData[] {
  const markers: MapMarkerData[] = [];
  const q = searchQuery.trim().toLowerCase();

  if (categoryFilter === 'all' || categoryFilter === 'civil') {
    if (!q && !cityFilter) {
      markers.push({
        lat: 34.0181, lng: -6.8326,
        label: 'Cour de Cassation', address: 'Avenue Al Nakhil, Hay Riad, Rabat',
        city: 'Rabat', category: 'civil', level: 'cassation',
        slug: 'محكمة-النقض', portalLabel: 'Cassation',
      });
    }
  }

  for (const ac of COURT_HIERARCHY) {
    if (categoryFilter !== 'all' && ac.category !== categoryFilter) continue;

    const acCity = ac.city;
    const matchesCity = !cityFilter || acCity === cityFilter || ac.primaryCourts.some(pc => pc.city === cityFilter);
    if (!matchesCity) continue;

    const matchesSearch = !q ||
      ac.label.toLowerCase().includes(q) ||
      ac.portalLabel.toLowerCase().includes(q) ||
      ac.primaryCourts.some(pc => pc.label.toLowerCase().includes(q));
    if (!matchesSearch) continue;

    if (!cityFilter || acCity === cityFilter || (!q)) {
      markers.push({
        lat: ac.lat, lng: ac.lng,
        label: ac.label, address: ac.address, city: acCity,
        category: ac.category, level: 'appel',
        slug: generateCourtSlug(ac.label),
        childCount: ac.primaryCourts.length,
        portalLabel: ac.portalLabel,
      });
    }

    for (const pc of ac.primaryCourts) {
      const pcMatchesCity = !cityFilter || pc.city === cityFilter;
      const pcMatchesSearch = !q || pc.label.toLowerCase().includes(q) || pc.portalLabel.toLowerCase().includes(q);
      if (!pcMatchesCity && cityFilter) continue;
      if (!pcMatchesSearch && q && !ac.label.toLowerCase().includes(q)) continue;

      markers.push({
        lat: pc.lat, lng: pc.lng,
        label: pc.label, address: pc.address, city: pc.city,
        category: ac.category, level: 'première instance',
        slug: generateCourtSlug(pc.label),
        parentLabel: ac.label,
        portalLabel: pc.portalLabel,
      });
    }
  }

  return markers;
}

function FitBounds({ markers }: { markers: MapMarkerData[] }) {
  const map = useMap();
  const prevLen = useRef(0);

  useEffect(() => {
    if (markers.length === 0) return;
    if (markers.length === prevLen.current) return;
    prevLen.current = markers.length;

    if (markers.length === 1) {
      map.setView([markers[0].lat, markers[0].lng], 12);
    } else {
      const bounds = L.latLngBounds(markers.map(m => [m.lat, m.lng]));
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 12 });
    }
  }, [markers, map]);

  return null;
}

const categoryLabels: Record<CourtCategory, string> = {
  civil: 'Civil', commercial: 'Commercial', administrative: 'Administratif',
};

interface InteractiveCourtMapProps {
  categoryFilter: string;
  cityFilter: string;
  searchQuery: string;
  height?: string;
}

const InteractiveCourtMap = ({
  categoryFilter,
  cityFilter,
  searchQuery,
  height = '600px',
}: InteractiveCourtMapProps) => {
  const markers = useMemo(
    () => buildMarkers(categoryFilter, cityFilter, searchQuery),
    [categoryFilter, cityFilter, searchQuery]
  );

  return (
    <div className="rounded-xl overflow-hidden border border-border/30 shadow-lg" style={{ height }}>
      <MapContainer
        center={MOROCCO_CENTER}
        zoom={MOROCCO_ZOOM}
        style={{ width: '100%', height: '100%' }}
        scrollWheelZoom={true}
        zoomControl={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds markers={markers} />

        <MarkerClusterGroup
          chunkedLoading
          iconCreateFunction={createClusterIcon}
          maxClusterRadius={40}
          spiderfyOnMaxZoom
          showCoverageOnHover={false}
        >
          {markers.map((m, i) => (
            <Marker
              key={`${m.slug}-${i}`}
              position={[m.lat, m.lng]}
              icon={createCourtIcon(
                m.level === 'cassation' ? CASSATION_COLOR : MARKER_COLORS[m.category],
                m.level === 'cassation' ? 18 : m.level === 'appel' ? 14 : 10
              )}
            >
              <Popup maxWidth={320} minWidth={250}>
                <div className="text-left" dir="ltr" style={{ fontFamily: 'inherit' }}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="text-sm font-bold text-gray-900 leading-relaxed">{m.label}</h3>
                    <span className="shrink-0 text-[10px] px-2 py-0.5 rounded-full"
                      style={{
                        background: m.level === 'cassation' ? '#fef2f2' : m.category === 'civil' ? '#eff6ff' : m.category === 'commercial' ? '#fffbeb' : '#ecfdf5',
                        color: m.level === 'cassation' ? '#dc2626' : m.category === 'civil' ? '#2563eb' : m.category === 'commercial' ? '#d97706' : '#059669',
                      }}>
                      {m.level === 'cassation' ? 'Cassation' : categoryLabels[m.category]}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 mb-1">{m.address}</p>
                  {m.parentLabel && (
                    <p className="text-[11px] text-gray-500 mb-2">Rattaché à : {m.parentLabel}</p>
                  )}
                  {m.childCount !== undefined && (
                    <p className="text-[11px] text-gray-500 mb-2">{m.childCount} tribunal(aux) de première instance rattaché(s)</p>
                  )}
                  <div className="flex items-center gap-2 mt-3 flex-wrap">
                    <DirectionsButton
                      lat={m.lat} lng={m.lng}
                      label={m.label} address={m.address}
                      size="sm" showCopy={false}
                    />
                    <Link
                      to={`/court-map/${m.slug}`}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Détails
                    </Link>
                  </div>
                </div>
              </Popup>
            </Marker>
          ))}
        </MarkerClusterGroup>
      </MapContainer>
    </div>
  );
};

export default InteractiveCourtMap;
