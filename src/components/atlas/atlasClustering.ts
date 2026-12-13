import type {
  AtlasMarkerKind,
  CivilizationLayerId,
  ScriptLayerId,
  SiteProfileRecord,
} from "@/data/algeriaAtlasData";
import type { FieldRecord, ScanRecord } from "@/lib/firestoreStore";

export interface AtlasMarkerItem {
  uid: string;
  kind: AtlasMarkerKind;
  isPrivateUserItem: boolean;
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  civilizations: CivilizationLayerId[];
  scripts: ScriptLayerId[];
  siteSlug: string | null;
  siteRecord?: SiteProfileRecord;
  fieldRecord?: FieldRecord;
  scanRecord?: ScanRecord;
  updatedAt: string;
}

export interface AtlasClusterNode {
  clusterId: string;
  lat: number;
  lng: number;
  items: AtlasMarkerItem[];
}

/**
 * Deterministic spatial clustering by zoom level (no third-party CJS Leaflet plugin issues).
 * Splits close markers cleanly when zoom increases >= 11 or inside sparse areas.
 */
export function clusterAtlasMarkers(
  markers: AtlasMarkerItem[],
  zoom: number,
): AtlasClusterNode[] {
  if (markers.length === 0) return [];
  if (zoom >= 11) {
    return markers.map((m) => ({
      clusterId: m.uid,
      lat: m.lat,
      lng: m.lng,
      items: [m],
    }));
  }

  // Approximate degree grid size tuned to zoom level 5..10
  const gridDeg = zoom <= 5 ? 1.8 : zoom === 6 ? 1.0 : zoom === 7 ? 0.55 : zoom === 8 ? 0.28 : zoom === 9 ? 0.14 : 0.06;
  const buckets = new Map<string, AtlasMarkerItem[]>();

  for (const item of markers) {
    const gx = Math.floor(item.lat / gridDeg);
    const gy = Math.floor(item.lng / gridDeg);
    const key = `${gx}:${gy}`;
    const list = buckets.get(key);
    if (list) list.push(item);
    else buckets.set(key, [item]);
  }

  const clusters: AtlasClusterNode[] = [];
  for (const [key, group] of buckets.entries()) {
    const avgLat = group.reduce((acc, g) => acc + g.lat, 0) / group.length;
    const avgLng = group.reduce((acc, g) => acc + g.lng, 0) / group.length;
    clusters.push({
      clusterId: group.length === 1 ? group[0].uid : `cluster-${key}`,
      lat: Number(avgLat.toFixed(6)),
      lng: Number(avgLng.toFixed(6)),
      items: group,
    });
  }
  return clusters;
}
