import React, { useState, useMemo, useRef, useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';
import { ShieldAlert, Crosshair, Eye, Search, Flame, ArrowLeft, Globe, MapPin, Navigation } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { RARITY_CONFIG } from '../../utils/rarity';
import type { CarCard, Hunt } from '../../types/apex';
import { CitySearchModal } from './CitySearchModal';
import type { CityLocation } from './CitySearchModal';
import { Gta5SatelliteHud } from './Gta5SatelliteHud';
import { sounds } from '../../utils/audio';
import { requestRealLocationPermission, watchUserLocation } from '../../utils/geolocation';
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { THEME, getRarityToken } from '../../utils/designTokens';
import { isNewUiEnabled } from '../../ui/flags';
import { sharingCopy, useLocationSharing } from '../../features/privacy/locationSharing';
import { useOwnSpots } from '../../features/privacy/ownSpots';
import { loadFriendCard, loadFriendSpots, useFriendSpots, type FriendSpot } from '../../features/map/friendSpots';
import { ModerationModal } from '../moderation/ModerationModal';
import { huntsEnabled, visibleHunts } from '../../features/hunts/huntsFlag';
import MapPinSheet from '../../features/map/MapPinSheet';
import { useStreetGround } from '../../ui/useStreetGround';
import './mapStreet.css';

// D54 (navigation map): the new UI's Map is "My map" (the World toggle waits for Update 2), city search top right,
// a pin opens a bottom sheet, "Hunts nearby" floats only while Hunts are on. No "coming soon" anywhere.
const mapCopy = { title: 'My map', search: 'Search a city', hunts: 'Hunts nearby' } as const;
import { mapTiles } from '../../features/map/mapProvider';

const TILES = mapTiles();

// NEW_UI: the draggable "Nearby cars" sheet (item 8b, F08, DECISIONS D18) replaces the "Found nearby" panel and the
// hunt banner; lazy so the old UI does not load it.
const NearbySheet = React.lazy(() => import('../../features/map/NearbySheet'));

function useCountdown(expiresAt: string): string {
  const [label, setLabel] = useState('--:--');
  useEffect(() => {
    const target = new Date(expiresAt).getTime();
    const tick = () => {
      const remaining = Math.max(0, Math.floor((target - Date.now()) / 1000));
      const m = Math.floor(remaining / 60);
      const s = remaining % 60;
      setLabel(`${m}:${s < 10 ? '0' : ''}${s}`);
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [expiresAt]);
  return label;
}

// Cache for Leaflet DivIcons to prevent garbage collection churn and re-creation
const pinIconCache = new Map<string, L.DivIcon>();

const getCachedPinIcon = (color: string, imageUrl?: string): L.DivIcon => {
  const safeImg = imageUrl || '';
  const key = `${color}_${safeImg}`;
  const existing = pinIconCache.get(key);
  if (existing) return existing;

  const icon = L.divIcon({
    className: 'custom-pin',
    html: `
      <div style="
        width: 50px; height: 62px; position: relative; cursor: pointer;
      ">
        <div style="
          width: 50px; height: 46px; border-radius: 9px;
          background: #111111; border: 2px solid ${color};
          overflow: hidden; position: relative;
        ">
          ${safeImg ? `<img src="${safeImg}" style="width:100%;height:34px;object-fit:cover;border-radius:6px 6px 0 0;" onerror="this.style.display='none'" />` : '<div style="width:100%;height:34px;background:#1A1A1A;display:flex;align-items:center;justify-content:center;"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/></svg></div>'}
          <div style="height:4px;width:100%;background:${color};position:absolute;bottom:0;left:0;"></div>
        </div>
        <div style="
          width: 0; height: 0;
          border-left: 7px solid transparent; border-right: 7px solid transparent;
          border-top: 11px solid ${color};
          margin: 0 auto; position: relative; top: -1px;
        "></div>
      </div>
    `,
    iconSize: [50, 62],
    iconAnchor: [25, 62],
    popupAnchor: [0, -62]
  });

  pinIconCache.set(key, icon);
  return icon;
};

// User Live GPS Icon (Exact Mode); plain, no pulse (D49)
const userGpsIcon = L.divIcon({
  className: 'custom-user-gps-marker',
  html: `
    <div style="position: relative; width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;">
      <div style="position: absolute; width: 32px; height: 32px; border-radius: 50%; background: rgba(17,17,17,0.12);"></div>
      <div style="position: absolute; width: 18px; height: 18px; border-radius: 50%; background: rgba(17,17,17,0.18); border: 1.5px solid rgba(17,17,17,0.5);"></div>
      <div style="width: 10px; height: 10px; border-radius: 50%; background: #111111; border: 2px solid #FFFFFF; z-index: 2;"></div>
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

// GTA V Camera Controller sub-component using useMap
interface GtaCameraControllerProps {
  targetCity: CityLocation | null;
  onAnimationPhaseChange: (phase: 'ascent' | 'pan' | 'descent' | null) => void;
}

const GtaCameraController: React.FC<GtaCameraControllerProps> = ({ targetCity, onAnimationPhaseChange }) => {
  const map = useMap();
  const lastCityRef = useRef<string | null>(null);

  useEffect(() => {
    if (!targetCity) return;
    if (lastCityRef.current === targetCity.name) return;

    lastCityRef.current = targetCity.name;
    const currentCenter = map.getCenter();
    const targetCoords: [number, number] = [targetCity.lat, targetCity.lng];

    sounds.playTargetLock();
    onAnimationPhaseChange('ascent');

    map.flyTo(currentCenter, 4, {
      duration: 1.5,
      easeLinearity: 0.25
    });

    const panTimer = setTimeout(() => {
      onAnimationPhaseChange('pan');
      map.flyTo(targetCoords, 4, {
        duration: 2.0,
        easeLinearity: 0.25
      });
    }, 1500);

    const descentTimer = setTimeout(() => {
      onAnimationPhaseChange('descent');
      map.flyTo(targetCoords, 13, {
        duration: 1.8,
        easeLinearity: 0.25
      });
    }, 3500);

    const completeTimer = setTimeout(() => {
      onAnimationPhaseChange(null);
    }, 5300);

    return () => {
      clearTimeout(panTimer);
      clearTimeout(descentTimer);
      clearTimeout(completeTimer);
    };
  }, [targetCity, map, onAnimationPhaseChange]);

  return null;
};

// Navigation controller for programmatic flyTo actions
const MapNavigationController: React.FC<{
  recenterTarget: { lat: number; lng: number; zoom?: number; timestamp: number } | null;
}> = ({ recenterTarget }) => {
  const map = useMap();
  useEffect(() => {
    if (!recenterTarget) return;
    map.flyTo([recenterTarget.lat, recenterTarget.lng], recenterTarget.zoom || 15, {
      duration: 1.2,
      easeLinearity: 0.25
    });
  }, [recenterTarget, map]);
  return null;
};

// Helper component to trigger Leaflet map invalidateSize once upon mounting
const MapInvalidator: React.FC = () => {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    const t = setTimeout(() => map.invalidateSize(), 150);

    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);

    return () => {
      clearTimeout(t);
      window.removeEventListener('resize', onResize);
    };
  }, [map]);
  return null;
};

export interface MapSpotPin extends CarCard {
  lat: number;
  lng: number;
  city: string;
  distance: string;
  /** your own card (drawn at your recorded position, without the public "area" ring) */
  isOwn?: boolean;
  /** a friend's scan (D36): their handle, shown in the popup */
  friendName?: string;
  /** whose card it is, when known (friend spots): lets you report the spot (legal sprint A2) */
  ownerId?: string;
}

const ActiveHuntCard: React.FC<{
  hunt: Hunt;
  rConf: typeof RARITY_CONFIG[keyof typeof RARITY_CONFIG];
  isCreator: boolean;
  onOpen: () => void;
}> = ({ hunt, rConf, isCreator, onOpen }) => {
  const countdown = useCountdown(hunt.expiresAt);
  const optimizedThumb = hunt.imageUrl ? getOptimizedImageUrl(hunt.imageUrl, 'thumbnail') : '';

  return (
    <div className="absolute bottom-24 left-4 right-4 z-30 max-w-md mx-auto bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-2xl p-3 pointer-events-auto flex items-center gap-3">
      <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-[var(--apex-bg)] border border-[var(--apex-line)]">
        {optimizedThumb ? (
          <img src={optimizedThumb} alt={hunt.carName} className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-[var(--apex-muted)]" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0">
        <span className="text-[10px] font-label font-bold" style={{ color: rConf.color }}>
          {isCreator ? 'YOUR BROADCAST' : 'LAST SPOTTED'} · {rConf.label.toUpperCase()}
        </span>
        <h4 className="font-display italic text-lg text-[var(--apex-text)] leading-tight truncate">{hunt.carName}</h4>
        <p className="text-[11px] text-[var(--apex-muted)] font-data truncate">
          {isCreator ? `Broadcasting to nearby spotters` : `Hunt open. First to verify earns +300 XP.`}
        </p>
      </div>

      <button
        onClick={onOpen}
        className="shrink-0 flex flex-col items-center justify-center px-3.5 py-2 rounded-xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-xs tracking-wider"
      >
        <span>{isCreator ? 'VIEW' : 'JOIN HUNT'}</span>
        <span className="font-data text-[10px] opacity-80">{countdown}</span>
      </button>
    </div>
  );
};

export const MapScreen: React.FC = () => {
  const { 
    garage, 
    feedPosts, 
    activeHunts: storeHunts, 
    user,
    updateUserProfile,
    setSelectedCardForDetail, 
    setActiveTab, 
    openHuntModal 
  } = useApexStore();
  // legal sprint A4: no Hunt pins, banners or rows while Hunts are off (they are simulated)
  const activeHunts = visibleHunts(storeHunts);
  // A2 (D19 A, D22): the switch is the sharing setting saved on the server; your own cards use your own positions
  const sharing = useLocationSharing();
  const ownPositions = useOwnSpots(s => s.positions);
  // D36: friends' recent scans (their public, approximate point only); reloaded every 2 minutes while the map is open
  const friendSpots = useFriendSpots(s => s.spots);
  const meId = user?.id;
  useEffect(() => {
    void loadFriendSpots(meId);
    const t = window.setInterval(() => void loadFriendSpots(meId), 120000);
    return () => window.clearInterval(t);
  }, [meId]);
  const [selectedPin, setSelectedPin] = useState<MapSpotPin | null>(null);
  const [reportPin, setReportPin] = useState<MapSpotPin | null>(null);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [huntsRequest, setHuntsRequest] = useState(0);
  const newUi = isNewUiEnabled();
  useStreetGround(newUi);
  const [selectedCity, setSelectedCity] = useState<CityLocation | null>(null);
  const [gtaAnimationPhase, setGtaAnimationPhase] = useState<'ascent' | 'pan' | 'descent' | null>(null);
  const [recenterTarget, setRecenterTarget] = useState<{ lat: number; lng: number; zoom?: number; timestamp: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [liveAccuracyMeters, setLiveAccuracyMeters] = useState<number | null>(null);

  // No fake "spawn city" fallback: while we don't have a real coordinate yet, the
  // map sits at a neutral zoomed-out world view and locationStatus drives a loading
  // / permission-denied overlay instead of silently pinning the user somewhere wrong.
  const hasKnownUserCoords = Boolean(user.latitude && user.longitude);
  const [locationStatus, setLocationStatus] = useState<'resolving' | 'ready' | 'denied'>(
    hasKnownUserCoords ? 'ready' : 'resolving'
  );
  const [liveCoords, setLiveCoords] = useState<{ latitude: number; longitude: number }>(() => ({
    latitude: user.latitude || 20,
    longitude: user.longitude || 0
  }));

  const resolveRealLocation = async () => {
    setLocationStatus((prev) => (prev === 'ready' ? prev : 'resolving'));
    try {
      const res = await requestRealLocationPermission();
      if (res.latitude !== 0 || res.longitude !== 0) {
        setLiveCoords({ latitude: res.latitude, longitude: res.longitude });
        updateUserProfile({
          latitude: res.latitude,
          longitude: res.longitude,
          city: res.city,
          country: res.country
        });
        if (res.accuracyMeters) setLiveAccuracyMeters(res.accuracyMeters);
        setRecenterTarget({ lat: res.latitude, lng: res.longitude, zoom: 14, timestamp: Date.now() });
        setLocationStatus('ready');
      } else {
        setLocationStatus('denied');
      }
    } catch (err) {
      console.warn('Location fetch in MapScreen:', err);
      setLocationStatus('denied');
    }
  };

  // 1. Initial Real Location fetch on mount if user coordinates not fully established
  useEffect(() => {
    if (!hasKnownUserCoords) {
      resolveRealLocation();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Active Live GPS Watcher: Updates only local map marker (0 store persistence writes)
  useEffect(() => {
    const unwatch = watchUserLocation(
      (pos) => {
        setLiveCoords({
          latitude: pos.latitude,
          longitude: pos.longitude
        });
        setLiveAccuracyMeters(pos.accuracyMeters);
      },
      (err) => console.warn('Watch location notice:', err)
    );

    return () => unwatch();
  }, []);

  const defaultCenter: [number, number] = [liveCoords.latitude, liveCoords.longitude];

  const mapSpots = useMemo<MapSpotPin[]>(() => {
    const cardMap = new Map<string, CarCard>();
    const ownIds = new Set<string>();
    const hasPoint = (lat?: number, lng?: number) => Boolean(lat && lng && lat !== 0 && lng !== 0);

    // Your own cards first, Hidden ones included (only you see them): at the position recorded for them on the
    // server (spot_locations, owner-only), else this phone's copy. The public columns hold only the public point.
    garage.forEach(card => {
      ownIds.add(card.id);
      const own = ownPositions[card.id];
      const lat = own?.lat ?? card.latApprox;
      const lng = own?.lng ?? card.lngApprox;
      if (hasPoint(lat, lng)) cardMap.set(card.id, { ...card, latApprox: lat, lngApprox: lng });
    });

    // Other people's cards: only what the server published (its public point).
    feedPosts.forEach(post => {
      const c = post.card;
      if (!c || ownIds.has(c.id) || c.isPublic === false || c.privacyLevel === 'no_hunt_private') return;
      if (hasPoint(c.latApprox, c.lngApprox)) cardMap.set(c.id, c);
    });

    // Friends' recent scans (D36): their public point, like any other spot, labelled with the friend's name.
    friendSpots.forEach(c => {
      if (ownIds.has(c.id) || !hasPoint(c.latApprox, c.lngApprox)) return;
      cardMap.set(c.id, c);
    });

    const allCards = Array.from(cardMap.values());
    const userLat = liveCoords.latitude;
    const userLng = liveCoords.longitude;

    return allCards.map((card) => {
      const lat = card.latApprox;
      const lng = card.lngApprox;

      let distanceStr = '';
      if (userLat && userLng && lat && lng && userLat !== 0 && userLng !== 0) {
        const latRad = ((lat + userLat) / 2) * (Math.PI / 180);
        const dx = (lng - userLng) * Math.cos(latRad) * 111.32;
        const dy = (lat - userLat) * 110.54;
        const distKm = Math.sqrt(dx * dx + dy * dy);
        distanceStr = distKm < 0.1 ? 'Right here' : `${distKm.toFixed(1)} km away`;
      } else {
        distanceStr = card.city && card.city !== 'Location Unavailable' ? card.city : 'Spotted';
      }

      return {
        ...card,
        id: `map-spot-${card.id}`,
        lat,
        lng,
        city: card.city || 'Radar Sector',
        distance: distanceStr,
        isOwn: ownIds.has(card.id),
        friendName: (card as Partial<FriendSpot>).ownerName,
        ownerId: (card as Partial<FriendSpot>).ownerId
      };
    });
  }, [garage, feedPosts, friendSpots, ownPositions, liveCoords.latitude, liveCoords.longitude]);

  const activeMatchingHunt = useMemo(() => {
    if (!selectedPin) return null;
    return activeHunts.find(h => 
      h.carName.toLowerCase().includes(selectedPin.model.toLowerCase()) || 
      selectedPin.model.toLowerCase().includes(h.carName.toLowerCase())
    ) || null;
  }, [selectedPin, activeHunts]);

  const handleOpenSpotCard = (spot: CarCard) => {
    // a friend's pin carries no photo (D36): open the card once its full row (with the photo) has arrived
    const pin = spot as MapSpotPin;
    if (pin.friendName && !spot.imageUrl) {
      const realId = String(spot.id).replace(/^map-spot-/, '');
      void loadFriendCard(realId).then(full => {
        if (full?.imageUrl) setSelectedCardForDetail({ ...full, id: spot.id });
      });
      return;
    }
    setSelectedCardForDetail(spot);
  };

  const handleSelectCity = (city: CityLocation) => {
    setSelectedCity(city);
    updateUserProfile({ city: city.name, country: city.country });
    setSearchModalOpen(false);
  };

  const handleRecenterGps = async () => {
    sounds.playTargetLock();
    setSelectedPin(null);
    setSelectedCity(null);

    setIsLocating(true);
    try {
      const res = await requestRealLocationPermission();
      if (res.latitude !== 0 || res.longitude !== 0) {
        setLiveCoords({ latitude: res.latitude, longitude: res.longitude });
        updateUserProfile({
          latitude: res.latitude,
          longitude: res.longitude,
          city: res.city,
          country: res.country
        });
        if (res.accuracyMeters) setLiveAccuracyMeters(res.accuracyMeters);
        setRecenterTarget({ lat: res.latitude, lng: res.longitude, zoom: 15, timestamp: Date.now() });
        setLocationStatus('ready');
      } else if (hasKnownUserCoords) {
        setRecenterTarget({ lat: liveCoords.latitude, lng: liveCoords.longitude, zoom: 15, timestamp: Date.now() });
      } else {
        setLocationStatus('denied');
      }
    } catch (e) {
      console.warn('Recenter GPS error:', e);
      if (hasKnownUserCoords) {
        setRecenterTarget({ lat: liveCoords.latitude, lng: liveCoords.longitude, zoom: 15, timestamp: Date.now() });
      } else {
        setLocationStatus('denied');
      }
    } finally {
      setIsLocating(false);
    }
  };

  return (
    <div className="relative w-full h-[calc(100dvh-130px)] bg-[var(--apex-surface)] overflow-hidden select-none font-apex-ui">
      {/* D71: the strip under the map, behind the tab bar, in the street colour */}
      {newUi && <div className="street"><div className="sk-base" aria-hidden="true" /></div>}
      {/* ─── 1. FULL-VIEWPORT LEAFLET ROADMAP CANVAS ─── */}
      <div className="absolute inset-0 z-0 dark-tiles">
        <MapContainer
          center={defaultCenter}
          zoom={locationStatus === 'ready' ? 14 : 2.5}
          minZoom={2.5}
          maxBounds={[[-85, -180], [85, 180]]}
          maxBoundsViscosity={1.0}
          worldCopyJump={false}
          scrollWheelZoom={true}
          preferCanvas={true}
          className="w-full h-full"
          zoomControl={false}
          attributionControl={false}
          style={{ width: '100%', height: '100%', backgroundColor: '#080808' }}
        >
          {/* legal sprint A6: Leaflet's own credit box sat under the Nearby sheet; the credit is drawn in the top
              overlay instead (data-testid="map-credit") */}
          <MapInvalidator />
          <MapNavigationController recenterTarget={recenterTarget} />

          {/* High-Contrast Cyber Dark Inverted Roadmap Tile Layer.
              NOTE: this is plain (non-retina) OSM raster tiles, so on any
              devicePixelRatio>1 screen the browser upscales 256px tiles, which
              is the root cause of the reported blur. Every genuinely sharp
              alternative (CARTO, Stadia/Stamen, MapTiler, Mapbox) now requires
              a free-tier API key — CARTO's "free, no key" tiles turned out to
              render a watermark over the map for unauthenticated requests
              (confirmed live), so it was reverted rather than shipped. Wiring
              up a real retina provider needs an API key from the project owner. */}
          {/* legal sprint A6: the provider comes from one place (features/map/mapProvider.ts; env to switch) */}
          <TileLayer
            attribution={TILES.attribution}
            url={TILES.url}
            subdomains={TILES.subdomains}
            maxZoom={TILES.maxZoom}
            noWrap={true}
          />

          {/* Your live position: drawn for you only (it never leaves the phone), so always the real GPS pin. The
              switch above is who can see your SPOTS (D22); it no longer changes how you see yourself. */}
          {liveCoords.latitude && liveCoords.longitude && (
            <>
              {/* Real accuracy radius ring if available */}
              {liveAccuracyMeters && liveAccuracyMeters > 15 && (
                <Circle
                  center={[liveCoords.latitude, liveCoords.longitude]}
                  radius={liveAccuracyMeters}
                  pathOptions={{
                    color: '#111111',
                    fillColor: '#111111',
                    fillOpacity: 0.06,
                    weight: 1,
                    dashArray: '3 3'
                  }}
                />
              )}
              <Marker
                position={[liveCoords.latitude, liveCoords.longitude]}
                icon={userGpsIcon}
                interactive={false}
              />
            </>
          )}

          {/* GTA V Camera Controller */}
          <GtaCameraController
            targetCity={selectedCity}
            onAnimationPhaseChange={setGtaAnimationPhase}
          />

          {/* Active Hunt Zone */}
          {activeHunts.map((hunt) => (
            <React.Fragment key={hunt.id}>
              <Circle
                center={[hunt.latApprox, hunt.lngApprox]}
                radius={2000}
                pathOptions={{ color: '#111111', fillColor: '#111111', fillOpacity: 0.08, weight: 1.5, dashArray: '6 4' }}
              />
            </React.Fragment>
          ))}

          {/* Spot Markers */}
          {mapSpots.map((spot) => {
            const conf = RARITY_CONFIG[spot.rarity];
            const icon = getCachedPinIcon(conf.color, spot.imageUrl);
            // others' spots are the centre of a ~1.5 km grid cell (D56): the ring marks the area, not a place
            const isApprox = !spot.isOwn;

            return (
              <React.Fragment key={spot.id}>
                {/* Approximate area: 1.06 km reaches the corners of the ~1.5 km cell */}
                {isApprox && (
                  <Circle
                    center={[spot.lat, spot.lng]}
                    radius={1060}
                    pathOptions={{
                      color: conf.color,
                      fillColor: conf.color,
                      fillOpacity: 0.08,
                      weight: 1.2,
                      dashArray: '5 5'
                    }}
                    eventHandlers={{
                      click: () => setSelectedPin(spot)
                    }}
                  />
                )}

                {/* Spot Card Marker Pin */}
                <Marker
                  position={[spot.lat, spot.lng]}
                  icon={icon}
                  eventHandlers={{
                    click: () => {
                      setSelectedPin(spot);
                    }
                  }}
                >
                  {/* new UI: the pin opens MapPinSheet instead of this popup */}
                  {!newUi && <Popup className="dark-popup">
                    <div
                      onClick={() => handleOpenSpotCard(spot)}
                      className="p-2.5 text-[#080808] font-apex-ui cursor-pointer hover:bg-[#F0EBE3] rounded-lg transition-colors"
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[9px] font-data font-semibold px-1.5 py-0.5 rounded border ${conf.badgeBg}`}>
                          {conf.label}
                        </span>
                        <span className="text-[10px] font-data text-[var(--apex-muted)]">TAP TO VIEW CARD →</span>
                      </div>
                      <strong className="text-sm block leading-tight text-[#080808] font-display">{spot.make} {spot.model}</strong>
                      <span className="text-xs text-[var(--apex-text)] font-semibold">
                        {spot.friendName ? `@${spot.friendName.replace(/^@/, '')} · ` : ''}Spotted in {spot.city} · {spot.isOwn ? 'your spot' : 'approx. area'}
                      </span>
                    </div>
                  </Popup>}
                </Marker>
              </React.Fragment>
            );
          })}
        </MapContainer>
      </div>

      {/* ─── Location resolving / denied overlay — replaces the old hardcoded
          Kanpur fallback that silently painted the wrong city forever ─── */}
      {locationStatus !== 'ready' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--apex-bg)]/60 pointer-events-none">
          <div className="rounded-2xl bg-[var(--apex-card)] border border-[var(--apex-line)] px-6 py-5 max-w-xs text-center pointer-events-auto">
            {locationStatus === 'resolving' ? (
              <>
                <div className="w-8 h-8 mx-auto mb-3 rounded-full border-2 border-[var(--apex-line)] border-t-[var(--apex-text)] animate-spin" />
                <p className="text-[var(--apex-text)] font-display text-sm tracking-wide">Finding your location…</p>
              </>
            ) : (
              <>
                <MapPin className="w-7 h-7 mx-auto mb-3 text-[var(--apex-text)]" />
                <p className="text-[var(--apex-text)] font-display text-sm tracking-wide mb-1">Location unavailable</p>
                <p className="text-[var(--apex-muted)] text-xs mb-4">Enable location access to see nearby spots on the map.</p>
                <button
                  onClick={handleRecenterGps}
                  className="px-4 py-2 rounded-lg bg-[var(--apex-primary)] text-[var(--apex-on-primary)] text-xs font-semibold"
                >
                  Try Again
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Top Search & Back Button Bar */}
      <div className={`${newUi ? 'street ms-top ' : ''}absolute top-[52px] left-4 right-4 z-40 max-w-md mx-auto flex flex-col gap-2.5 pointer-events-auto font-apex-ui`}>
        {newUi ? (
          // a tab: no back button; title left, the screen's action (city search) top right; same 48 px row height
          <div className="flex items-center gap-2 h-12" data-testid="map-header">
            <div className="ms-place flex-1 min-w-0 flex flex-col justify-center px-5 h-12 rounded-full self-start" style={{ background: 'var(--apex-card)', border: `2px solid ${THEME.line}`, maxWidth: 'calc(100% - 56px)', width: 'fit-content' }}>
              <h1 data-testid="map-title" className="text-[16px] font-semibold leading-tight truncate" style={{ color: THEME.text }}>{mapCopy.title}</h1>
              <span data-testid="map-place" className="text-[12px] leading-tight truncate" style={{ color: THEME.muted }}>
                {selectedCity ? selectedCity.name : (user.city || '')}
              </span>
            </div>
            <span className="flex-1" />
            <button
              type="button"
              data-testid="map-search"
              aria-label={mapCopy.search}
              onClick={() => {
                sounds.playTargetLock();
                setSearchModalOpen(true);
              }}
              className="w-12 h-12 rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
              style={{ background: 'var(--apex-card)', border: `2px solid ${THEME.line}`, color: THEME.text }}
            >
              <Search className="w-[18px] h-[18px]" />
            </button>
          </div>
        ) : (
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              sounds.playTargetLock();
              setActiveTab('home');
            }}
            className="h-12 px-3.5 rounded-full flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform cursor-pointer"
            style={{ background: 'var(--apex-card)', border: `1px solid ${THEME.line}`, color: THEME.text }}
            title="Back to Home"
          >
            <ArrowLeft className="w-[18px] h-[18px]" />
          </button>

          <button
            onClick={() => {
              sounds.playTargetLock();
              setSearchModalOpen(true);
            }}
            className="flex-1 h-12 px-4 rounded-full flex items-center gap-2.5 active:scale-95 transition-transform cursor-pointer"
            style={{ background: 'var(--apex-card)', border: `1px solid ${THEME.line}`, color: THEME.text }}
          >
            <Search className="w-[18px] h-[18px]" style={{ color: THEME.muted }} />
            <span className="truncate text-[16px]" style={{ color: THEME.muted }}>
              {selectedCity ? selectedCity.name : (user.city || 'Search a place')}
            </span>
          </button>
        </div>
        )}

        {/* Location sharing switch (A2; D19 A, D22): who can see where you spotted a car, saved on your account and
            applied by the server (migration 2026-11-20_location_sharing.sql). Exact is not offered (D19). */}
        {/* one row (the nearby sheet's full snap starts 164 px below the Map top): "Approx." + its detail reads as
            the label "Approx. · ~1.5 km area, after 5 min" */}
        <div className="self-start flex flex-wrap items-center gap-x-1.5 gap-y-1 max-w-full">
          <div
            role="group"
            aria-label={sharingCopy.title}
            className="self-start flex gap-0.5 rounded-full p-[3px] box-border"
            style={{ background: 'var(--apex-card)', border: `${newUi ? 2 : 1}px solid ${THEME.line}` }}
          >
            {([
              { id: 'approx' as const, label: sharingCopy.approxShort, describe: `${sharingCopy.approx}. ${sharingCopy.approxDesc}` },
              { id: 'hidden' as const, label: sharingCopy.hidden, describe: `${sharingCopy.hidden}. ${sharingCopy.hiddenDesc}` },
            ]).map((opt) => {
              const isActive = sharing.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => { sounds.playTargetLock(); void sharing.setMode(opt.id); }}
                  aria-pressed={isActive}
                  aria-label={opt.describe}
                  title={opt.describe}
                  data-testid={`loc-${opt.id}`}
                  className="h-8 px-3.5 rounded-full text-[13px] cursor-pointer transition-colors"
                  style={isActive ? { background: THEME.primary, color: THEME.onPrimary, fontWeight: 700 } : { color: 'var(--apex-muted)', fontWeight: 500 }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <span
            data-testid="loc-caption"
            role={sharing.error ? 'alert' : undefined}
            className="px-2.5 py-1 rounded-full text-[11px] leading-tight"
            style={{ background: 'var(--apex-card)', color: sharing.error ? (newUi ? 'var(--danger)' : '#ff8a80') : THEME.muted }}
          >
            {sharing.error ?? (sharing.saving ? sharingCopy.saving : sharing.mode === 'hidden' ? sharingCopy.hiddenDetail : sharingCopy.approxDetail)}
          </span>
        </div>
        {/* legal sprint A6: the map credit (OpenStreetMap policy: shown clearly, never hidden beneath UI). It lives
            in this overlay, under the chips and left-aligned, so the Nearby sheet and the right-hand map buttons
            never cover it. Text is our own constant or the provider's env value (features/map/mapProvider.ts). */}
        <div
          data-testid="map-credit"
          className="apex-map-credit self-start"
          dangerouslySetInnerHTML={{ __html: TILES.attribution }}
        />
      </div>

      {/* GTA V Satellite HUD Overlay during camera transit */}
      {gtaAnimationPhase && (
        <Gta5SatelliteHud
          cityName={selectedCity?.name || user.city || 'Sector Map'}
          countryName={selectedCity?.country || user.country || 'Global'}
          phase={gtaAnimationPhase}
        />
      )}

      {/* City Search Modal */}
      <CitySearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onSelectCity={handleSelectCity}
      />

      {/* BUTTON 1: Location Radar / City Search Modal Button (old UI; the new UI's search is top right) */}
      {newUi && huntsEnabled() && (
        <button
          type="button"
          data-testid="map-hunts"
          onClick={() => { sounds.playTargetLock(); setSelectedPin(null); setHuntsRequest(n => n + 1); }}
          className="street absolute z-30 h-12 px-4 rounded-full flex items-center gap-2 pointer-events-auto active:scale-95 transition-transform cursor-pointer text-[14px] font-semibold"
          style={{ bottom: 272, right: 16, background: 'var(--apex-card)', border: `2px solid ${THEME.line}`, color: THEME.text }}
        >
          <Flame className="w-[18px] h-[18px]" />
          {mapCopy.hunts}
          {activeHunts.length > 0 && <span data-testid="map-hunts-count" style={{ color: THEME.muted }}>{activeHunts.length}</span>}
        </button>
      )}
      {!newUi && <button
        onClick={() => {
          sounds.playTargetLock();
          setSearchModalOpen(true);
        }}
        className="absolute z-30 w-12 h-12 rounded-full flex items-center justify-center pointer-events-auto active:scale-90 transition-transform cursor-pointer"
        style={{ bottom: 272, right: 16, background: 'var(--apex-card)', border: `1px solid ${THEME.line}` }}
        title="Search Global Cities & Radars"
      >
        <Globe className="w-5 h-5" style={{ color: THEME.text }} />
      </button>}

      {/* BUTTON 2: Recenter GPS Live Location Button */}
      <button
        onClick={handleRecenterGps}
        className={`${newUi ? 'street ' : ''}absolute z-30 w-12 h-12 rounded-full flex items-center justify-center pointer-events-auto active:scale-90 transition-transform cursor-pointer`}
        style={{ bottom: 212, right: 16, background: 'var(--apex-card)', border: `${newUi ? 2 : 1}px solid ${THEME.line}` }}
        title="Recenter on Device GPS Location"
      >
        {isLocating ? (
          <Navigation className="w-5 h-5 animate-spin" style={{ color: THEME.text }} />
        ) : (
          <Crosshair className="w-5 h-5" style={{ color: THEME.text }} />
        )}
      </button>

      {reportPin && reportPin.ownerId && (
        <ModerationModal
          look={newUi ? 'street' : undefined}
          isOpen
          targetType="spot"
          targetId={reportPin.id.replace(/^map-spot-/, '')}
          targetUserId={reportPin.ownerId}
          targetUsername={(reportPin.friendName || 'spotter').replace(/^@/, '')}
          onClose={() => setReportPin(null)}
          onActionComplete={() => { setReportPin(null); setSelectedPin(null); }}
        />
      )}

      {/* D54: the new UI's pin preview is a real bottom sheet (drag handle, Escape / back) */}
      {newUi && (
        <MapPinSheet
          pin={selectedPin}
          onClose={() => setSelectedPin(null)}
          onOpen={() => {
            if (!selectedPin) return;
            handleOpenSpotCard(selectedPin);
            setSelectedPin(null);
          }}
          onReport={selectedPin && !selectedPin.isOwn && selectedPin.ownerId ? () => setReportPin(selectedPin) : undefined}
          hunt={activeMatchingHunt ? {
            mine: Boolean(activeMatchingHunt.creatorId === user.id || garage.some(c => c.id === activeMatchingHunt.cardId)),
            onOpen: () => { setSelectedPin(null); openHuntModal(activeMatchingHunt); },
          } : null}
        />
      )}

      {/* Pin Tap Detail Bottom Sheet (old UI) */}
      {!newUi && selectedPin && (
        <div className="absolute bottom-20 left-4 right-4 z-40 max-w-md mx-auto bg-[var(--apex-surface)]/95 border border-[var(--apex-line)] hover:border-[var(--apex-text)] rounded-xl p-4 transition-all pointer-events-auto">
          <div
            onClick={() => {
              if (!activeMatchingHunt) {
                handleOpenSpotCard(selectedPin);
              }
            }}
            className="flex gap-4 cursor-pointer group"
          >
            <div className="relative overflow-hidden rounded-lg border border-[var(--apex-line)] shrink-0 bg-[var(--apex-surface)]">
              {selectedPin.imageUrl
                ? <img src={selectedPin.imageUrl} alt={selectedPin.model} className="w-24 h-24 object-cover group-hover:scale-110 transition-transform duration-300" />
                : <div aria-hidden="true" className="w-24 h-24" />}
            </div>

            <div className="flex-1 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className={`text-[10px] font-data font-semibold px-2 py-0.5 rounded border ${RARITY_CONFIG[selectedPin.rarity].badgeBg}`}>
                    {RARITY_CONFIG[selectedPin.rarity].label}
                  </span>
                  <span className="text-[10px] font-data text-[var(--apex-muted)]">{selectedPin.distance}</span>
                </div>
                <h3 className="font-display text-2xl text-[var(--apex-text)] mt-1 leading-none transition-colors">{selectedPin.make} {selectedPin.model}</h3>
                <p className="text-xs text-[var(--apex-muted)] font-data mt-0.5">Spotted in {selectedPin.city} · Tap card to view</p>
              </div>

              <div className="flex gap-2 pt-2" onClick={e => e.stopPropagation()}>
                {activeMatchingHunt ? (() => {
                  const isCreatorOfMatch = Boolean(
                    activeMatchingHunt.creatorId === user.id ||
                    garage.some(c => c.id === activeMatchingHunt.cardId)
                  );
                  return (
                    <button
                      onClick={() => {
                        setSelectedPin(null);
                        openHuntModal(activeMatchingHunt);
                      }}
                      className="flex-1 py-2.5 rounded-lg bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-sm tracking-wider flex items-center justify-center gap-1.5"
                    >
                      <Flame className="w-4 h-4 fill-black" /> {isCreatorOfMatch ? 'VIEW YOUR BROADCAST' : 'JOIN HUNT'}
                    </button>
                  );
                })() : (
                  <button
                    onClick={() => {
                      handleOpenSpotCard(selectedPin);
                      setSelectedPin(null);
                    }}
                    className="flex-1 py-2.5 rounded-lg bg-[var(--apex-primary)] text-[var(--apex-on-primary)] font-display text-sm tracking-wider flex items-center justify-center gap-1.5 border border-black/10"
                  >
                    <Eye className="w-4 h-4 text-black" /> VIEW 3D CARD
                  </button>
                )}

                {!selectedPin.isOwn && selectedPin.ownerId && (
                  <button
                    data-testid="map-report-spot"
                    aria-label="Report this spot"
                    onClick={() => setReportPin(selectedPin)}
                    className="px-3 py-2 rounded-lg bg-[var(--apex-surface)] text-[var(--apex-text)] font-display text-sm hover:bg-[var(--apex-surface)] border border-[var(--apex-line)]"
                  >
                    <ShieldAlert className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setSelectedPin(null)}
                  className="px-3 py-2 rounded-lg bg-[var(--apex-surface)] text-[var(--apex-text)] font-display text-sm hover:bg-[var(--apex-surface)] border border-[var(--apex-line)]"
                >
                  CLOSE
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* NEW_UI: Nearby cars sheet (hunts are its first rows); hidden while a spot card is open */}
      {isNewUiEnabled() && !selectedPin && (
        <React.Suspense fallback={null}>
          <NearbySheet
            spots={mapSpots}
            hunts={activeHunts}
            // a searched city is the reference point (owner 2026-11-20); otherwise your live position
            me={selectedCity ? { lat: selectedCity.lat, lng: selectedCity.lng } : liveCoords.latitude && liveCoords.longitude ? { lat: liveCoords.latitude, lng: liveCoords.longitude } : null}
            place={selectedCity?.name ?? null}
            onSelectSpot={spot => {
              const pin = spot as MapSpotPin; // React.lazy drops the generic: the sheet hands back what it was given
              setSelectedPin(pin);
              if (pin.lat && pin.lng) setRecenterTarget({ lat: pin.lat, lng: pin.lng, zoom: 16, timestamp: Date.now() });
            }}
            onOpenHunt={hunt => openHuntModal(hunt)}
            huntsRequest={huntsRequest}
          />
        </React.Suspense>
      )}

      {/* Active Hunt Banner — persistent "last spotted" card (old UI) */}
      {!isNewUiEnabled() && activeHunts.length > 0 && (() => {
        const hunt = activeHunts[0];
        const isCreator = Boolean(
          hunt.creatorId === user.id ||
          garage.some(c => c.id === hunt.cardId)
        );
        const rConf = RARITY_CONFIG[hunt.rarity];
        return <ActiveHuntCard hunt={hunt} rConf={rConf} isCreator={isCreator} onOpen={() => openHuntModal(hunt)} />;
      })()}

      {/* Found Nearby — persistent sheet of real nearby/garage spots */}
      {!isNewUiEnabled() && !selectedPin && activeHunts.length === 0 && mapSpots.length > 0 && (
        <section
          aria-label="Cards found in this area"
          className="absolute left-0 right-0 bottom-0 z-30 flex flex-col gap-3 pointer-events-auto font-apex-ui"
          style={{ background: THEME.surface, borderTop: `1px solid ${THEME.line}`, borderRadius: '24px 24px 0 0', padding: '10px 20px 14px 20px' }}
        >
          <div className="w-9 h-1 rounded-full self-center" style={{ background: THEME.line }} />
          <div className="flex items-baseline justify-between">
            <h2 className="font-apex-heading text-[17px]">Found nearby</h2>
            <span className="text-[13px]" style={{ color: THEME.muted }}>
              {mapSpots.length} {mapSpots.length === 1 ? 'card' : 'cards'} nearby
            </span>
          </div>
          <div className="flex flex-col">
            {mapSpots.slice(0, 3).map((spot, i) => {
              const token = getRarityToken(spot.rarity);
              return (
                <button
                  key={spot.id}
                  onClick={() => { sounds.playTargetLock(); handleOpenSpotCard(spot); }}
                  className="flex items-center gap-3 py-2 text-left cursor-pointer"
                  style={{ borderBottom: i < Math.min(2, mapSpots.length - 1) ? `1px solid ${THEME.line}` : 'none' }}
                >
                  {spot.imageUrl ? (
                    <img
                      src={getOptimizedImageUrl(spot.imageUrl, 'thumbnail')}
                      alt=""
                      className="w-9 h-12 rounded-md object-cover shrink-0"
                      style={{ outline: `1.5px solid ${token.color}` }}
                    />
                  ) : (
                    <span aria-hidden="true" className="w-9 h-12 rounded-md shrink-0" style={{ outline: `1.5px solid ${token.color}` }} />
                  )}
                  <span className="flex-1 flex flex-col gap-0.5 min-w-0">
                    <span className="text-[15px] font-semibold truncate" style={{ color: THEME.text }}>{spot.make} {spot.model}</span>
                    <span className="text-[13px]" style={{ color: THEME.muted }}>{spot.distance}</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] font-bold shrink-0" style={{ letterSpacing: '0.12em', color: token.textColor }}>
                    <span className="w-1.5 h-1.5 rotate-45" style={{ background: token.color }} />
                    {spot.rarity.toUpperCase()}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
