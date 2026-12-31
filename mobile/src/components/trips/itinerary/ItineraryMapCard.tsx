import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import {
  buildStopDirectionsUrl,
  formatDayDate,
  formatDistance,
  formatWalkDuration,
  getDayColor,
} from '@/lib/itinerary';
import { useTheme } from '@/lib/theme';
import type { ItineraryDay, ItineraryStop } from '@/types/itinerary';

type WebViewHandle = WebView<Record<string, unknown>>;

type Props = {
  days: ItineraryDay[];
  selectedDay: 'all' | number;
  selectedPlaceId: string | null;
  onSelectStop: (placeId: string | null) => void;
  onSelectDay: (day: 'all' | number) => void;
};

interface SerializedMapStop {
  placeId: string;
  order: number;
  day: number;
  color: string;
  name: string;
  category: string | null;
  lat: number;
  lng: number;
  isMust: boolean;
  reason: string;
}

interface SerializedMapLeg {
  from: [number, number];
  to: [number, number];
  color: string;
  distanceLabel: string | null;
  geometry: [number, number][] | null;
  isDashed: boolean;
}

interface MapPayload {
  stops: SerializedMapStop[];
  legs: SerializedMapLeg[];
  selectedPlaceId: string | null;
  isDark: boolean;
}

function buildLeafletHtml(initialIsDark: boolean): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="referrer" content="strict-origin-when-cross-origin" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    crossorigin=""
  />
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: ${initialIsDark ? '#080C22' : '#e6f0ed'};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    body.dark-tiles .roamies-tiles {
      filter: invert(100%) hue-rotate(180deg) brightness(92%) contrast(92%);
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      background: rgba(255, 255, 255, 0.78) !important;
      color: rgba(22, 27, 41, 0.68) !important;
      padding: 2px 6px !important;
      border-top-left-radius: 8px;
    }
    body.dark-tiles .leaflet-control-attribution {
      background: rgba(8, 12, 34, 0.76) !important;
      color: rgba(240, 240, 240, 0.72) !important;
    }
    .leaflet-control-attribution a {
      color: inherit !important;
    }
    .roamies-pin-wrap {
      background: transparent;
      border: none;
    }
    .roamies-pin {
      position: relative;
      width: 30px;
      height: 30px;
      border-radius: 15px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 13px;
      font-weight: 800;
      color: #0B1220;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.32);
      transition: transform 180ms ease, box-shadow 180ms ease;
    }
    .roamies-pin.selected {
      transform: scale(1.24);
      box-shadow: 0 0 0 6px rgba(9, 226, 161, 0.32), 0 6px 16px rgba(0, 0, 0, 0.42);
      z-index: 9999;
    }
    .roamies-must-dot {
      position: absolute;
      top: -3px;
      right: -3px;
      width: 11px;
      height: 11px;
      border-radius: 6px;
      background: #F59E0B;
      border: 2px solid #FFFFFF;
    }
    .roamies-dist-pill {
      background: ${initialIsDark ? 'rgba(22, 27, 41, 0.9)' : 'rgba(255, 255, 255, 0.94)'};
      color: ${initialIsDark ? '#F0F0F0' : '#161B29'};
      border: 1px solid ${initialIsDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(0, 0, 0, 0.1)'};
      border-radius: 999px;
      padding: 2px 7px;
      font-size: 10px;
      font-weight: 700;
      white-space: nowrap;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.18);
      transform: translate(-50%, -50%);
    }
    .roamies-arrow-wrap {
      background: transparent;
      border: none;
    }
    .roamies-arrow {
      width: 0;
      height: 0;
      border-left: 5px solid transparent;
      border-right: 5px solid transparent;
      border-bottom: 9px solid var(--arrow-color, #09E2A1);
      filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35));
      transform-origin: center center;
    }
    .roamies-user-wrap {
      background: transparent;
      border: none;
    }
    .roamies-user-marker {
      position: relative;
      width: 34px;
      height: 34px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .roamies-user-pulse {
      position: absolute;
      width: 34px;
      height: 34px;
      border-radius: 17px;
      background: rgba(56, 189, 248, 0.28);
      animation: roamiesUserPulse 2s ease-out infinite;
    }
    .roamies-user-badge {
      position: relative;
      width: 26px;
      height: 26px;
      border-radius: 13px;
      background: #0284C7;
      border: 2.5px solid #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.35);
    }
    @keyframes roamiesUserPulse {
      0% { transform: scale(0.75); opacity: 0.9; }
      100% { transform: scale(1.65); opacity: 0; }
    }
  </style>
</head>
<body class="${initialIsDark ? 'dark-tiles' : ''}">
  <div id="map"></div>
  <script
    src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
    crossorigin=""
  ></script>
  <script>
    (function () {
      var PRIMARY_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
      var FALLBACK_TILES = 'https://{s}.tile.openstreetmap.fr/hot/{z}/{x}/{y}.png';
      var ATTRIB = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

      function post(msg) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify(msg));
        }
      }

      if (typeof L === 'undefined') {
        post({ type: 'error', message: 'Leaflet failed to load.' });
        return;
      }

      var currentIsDark = ${initialIsDark ? 'true' : 'false'};
      var switchedToFallback = false;
      var map = L.map('map', {
        zoomControl: false,
        attributionControl: true,
        tap: true,
      }).setView([48.2085, 16.3731], 13);

      var tileLayer = L.tileLayer(PRIMARY_TILES, {
        attribution: ATTRIB,
        maxZoom: 19,
        className: 'roamies-tiles',
        referrerPolicy: 'strict-origin-when-cross-origin',
      }).addTo(map);

      tileLayer.on('tileerror', function () {
        if (!switchedToFallback) {
          switchedToFallback = true;
          tileLayer.setUrl(FALLBACK_TILES);
        }
      });

      var routeLayer = L.layerGroup().addTo(map);
      var markerLayer = L.layerGroup().addTo(map);
      var userLocationLayer = L.layerGroup().addTo(map);
      var markersById = {};
      var currentStops = [];
      var currentRoutePoints = [];

      map.on('click', function () {
        post({ type: 'selectStop', placeId: null });
      });

      function curvePoints(from, to) {
        var lat1 = from[0], lng1 = from[1];
        var lat2 = to[0], lng2 = to[1];
        var dLat = lat2 - lat1;
        var dLng = lng2 - lng1;
        var midLat = (lat1 + lat2) / 2 - dLng * 0.14;
        var midLng = (lng1 + lng2) / 2 + dLat * 0.14;
        var pts = [];
        var steps = 16;
        for (var i = 0; i <= steps; i++) {
          var t = i / steps;
          var inv = 1 - t;
          var lat = inv * inv * lat1 + 2 * inv * t * midLat + t * t * lat2;
          var lng = inv * inv * lng1 + 2 * inv * t * midLng + t * t * lng2;
          pts.push([lat, lng]);
        }
        return pts;
      }

      function bearingDeg(a, b) {
        var dy = b[0] - a[0];
        var dx = b[1] - a[1];
        return Math.atan2(dx, dy) * (180 / Math.PI);
      }

      function escapeHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      window.setUserLocation = function (lat, lng, shouldFly) {
        if (typeof lat !== 'number' || typeof lng !== 'number' || !isFinite(lat) || !isFinite(lng)) {
          return;
        }
        userLocationLayer.clearLayers();
        var userSvg =
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">' +
            '<circle cx="12" cy="7" r="4" fill="#FFFFFF"/>' +
            '<path d="M5 20C5 16.134 8.134 13 12 13C15.866 13 19 16.134 19 20" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>' +
          '</svg>';
        var userIcon = L.divIcon({
          className: 'roamies-user-wrap',
          html:
            '<div class="roamies-user-marker">' +
              '<span class="roamies-user-pulse"></span>' +
              '<span class="roamies-user-badge">' + userSvg + '</span>' +
            '</div>',
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        });
        L.marker([lat, lng], {
          icon: userIcon,
          interactive: false,
          zIndexOffset: 2000,
        }).addTo(userLocationLayer);
        if (shouldFly) {
          map.flyTo([lat, lng], 15, { duration: 0.65 });
        }
      };

      window.fitItineraryRoute = function () {
        if (!currentStops.length) return;
        var allPoints = currentStops.map(function (s) { return [s.lat, s.lng]; });
        for (var i = 0; i < currentRoutePoints.length; i++) {
          allPoints.push(currentRoutePoints[i]);
        }
        if (allPoints.length === 1) {
          map.flyTo(allPoints[0], 15, { duration: 0.45 });
          return;
        }
        var bounds = L.latLngBounds(allPoints);
        map.flyToBounds(bounds, { padding: [46, 46], maxZoom: 15, duration: 0.45 });
      };

      window.updateItineraryMap = function (payload, shouldFit) {
        if (!payload) return;

        if (typeof payload.isDark === 'boolean' && payload.isDark !== currentIsDark) {
          currentIsDark = payload.isDark;
          document.body.classList.toggle('dark-tiles', currentIsDark);
          document.body.style.background = currentIsDark ? '#080C22' : '#e6f0ed';
        }

        routeLayer.clearLayers();
        markerLayer.clearLayers();
        markersById = {};
        currentStops = payload.stops || [];
        currentRoutePoints = [];

        var legs = payload.legs || [];
        legs.forEach(function (leg) {
          var hasRealGeometry = leg.geometry && leg.geometry.length > 1;
          var pts = hasRealGeometry
            ? leg.geometry
            : curvePoints(leg.from, leg.to);
          if (hasRealGeometry) {
            for (var p = 0; p < pts.length; p++) {
              currentRoutePoints.push(pts[p]);
            }
          }

          // Soft dark halo so route lines pop over bright or dark map tiles
          L.polyline(pts, {
            color: currentIsDark ? 'rgba(8,12,34,0.75)' : 'rgba(255,255,255,0.9)',
            weight: 7,
            opacity: 0.85,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routeLayer);

          L.polyline(pts, {
            color: leg.color || '#09E2A1',
            weight: 3.5,
            opacity: 0.95,
            dashArray: leg.isDashed ? '7, 7' : null,
            lineCap: 'round',
            lineJoin: 'round',
          }).addTo(routeLayer);

          if (pts.length >= 2) {
            var midIdx = Math.floor(pts.length / 2);
            var prev = pts[Math.max(0, midIdx - 1)];
            var next = pts[Math.min(pts.length - 1, midIdx)];
            var angle = bearingDeg(prev, next);
            var arrowIcon = L.divIcon({
              className: 'roamies-arrow-wrap',
              html: '<div class="roamies-arrow" style="--arrow-color:' + escapeHtml(leg.color) + ';transform:rotate(' + angle.toFixed(1) + 'deg)"></div>',
              iconSize: [12, 12],
              iconAnchor: [6, 6],
            });
            L.marker(pts[midIdx], { icon: arrowIcon, interactive: false }).addTo(routeLayer);

            if (leg.distanceLabel && currentStops.length <= 12) {
              var labelPt = pts[Math.min(pts.length - 1, Math.floor(pts.length * 0.42))];
              var distIcon = L.divIcon({
                className: 'roamies-arrow-wrap',
                html: '<div class="roamies-dist-pill">' + escapeHtml(leg.distanceLabel) + '</div>',
                iconSize: [0, 0],
                iconAnchor: [0, 0],
              });
              L.marker(labelPt, { icon: distIcon, interactive: false }).addTo(routeLayer);
            }
          }
        });

        currentStops.forEach(function (stop) {
          var isSelected = payload.selectedPlaceId && stop.placeId === payload.selectedPlaceId;
          var html =
            '<div class="roamies-pin' + (isSelected ? ' selected' : '') + '" style="background:' + escapeHtml(stop.color) + '">' +
              escapeHtml(stop.order) +
              (stop.isMust ? '<span class="roamies-must-dot"></span>' : '') +
            '</div>';
          var icon = L.divIcon({
            className: 'roamies-pin-wrap',
            html: html,
            iconSize: [30, 30],
            iconAnchor: [15, 15],
          });

          var marker = L.marker([stop.lat, stop.lng], {
            icon: icon,
            zIndexOffset: isSelected ? 1000 : stop.order * 10,
          }).addTo(markerLayer);

          marker.on('click', function (ev) {
            if (ev && ev.originalEvent && ev.originalEvent.stopPropagation) {
              ev.originalEvent.stopPropagation();
            }
            post({ type: 'selectStop', placeId: stop.placeId });
          });

          markersById[stop.placeId] = marker;
        });

        if (shouldFit) {
          window.fitItineraryRoute();
        } else if (payload.selectedPlaceId && markersById[payload.selectedPlaceId]) {
          var m = markersById[payload.selectedPlaceId];
          var ll = m.getLatLng();
          map.panTo(ll, { animate: true, duration: 0.35 });
        }
      };

      post({ type: 'ready' });
    })();
  </script>
</body>
</html>`;
}

function summarizeVisibleDays(days: ItineraryDay[], selectedDay: 'all' | number) {
  const visible =
    selectedDay === 'all' ? days : days.filter((day) => day.day === selectedDay);
  const stopCount = visible.reduce((sum, day) => sum + day.stops.length, 0);
  const hasNullDist = visible.some((day) => day.totalDistanceMeters === null);
  const totalDistance = hasNullDist
    ? null
    : visible.reduce((sum, day) => sum + (day.totalDistanceMeters ?? 0), 0);
  const hasNullDuration = visible.some((day) => day.totalDurationSeconds === null);
  const totalDuration = hasNullDuration
    ? null
    : visible.reduce((sum, day) => sum + (day.totalDurationSeconds ?? 0), 0);

  return { visible, stopCount, totalDistance, totalDuration };
}

function buildMapPayload(
  days: ItineraryDay[],
  selectedDay: 'all' | number,
  selectedPlaceId: string | null,
  isDark: boolean,
): { payload: MapPayload; selectedStop: (ItineraryStop & { day: number; color: string }) | null } {
  const isSingleDay = selectedDay !== 'all';
  const visible = isSingleDay ? days.filter((d) => d.day === selectedDay) : days;
  const stops: SerializedMapStop[] = [];
  const legs: SerializedMapLeg[] = [];
  let selectedStop: (ItineraryStop & { day: number; color: string }) | null = null;

  for (const day of visible) {
    const color = getDayColor(day.day, isSingleDay);
    const stopById = new Map<string, ItineraryStop>();

    for (const stop of day.stops) {
      stopById.set(stop.placeId, stop);
      stops.push({
        placeId: stop.placeId,
        order: stop.order,
        day: day.day,
        color,
        name: stop.name,
        category: stop.category,
        lat: stop.lat,
        lng: stop.lng,
        isMust: stop.isMust,
        reason: stop.reason,
      });

      if (selectedPlaceId && stop.placeId === selectedPlaceId) {
        selectedStop = { ...stop, day: day.day, color };
      }
    }

    for (const leg of day.legs) {
      const from = stopById.get(leg.fromPlaceId);
      const to = stopById.get(leg.toPlaceId);
      if (!from || !to) continue;
      legs.push({
        from: [from.lat, from.lng],
        to: [to.lat, to.lng],
        color,
        distanceLabel: leg.distanceMeters !== null ? formatDistance(leg.distanceMeters) : null,
        geometry: leg.geometry ?? null,
        isDashed: !leg.geometry || leg.geometry.length < 2,
      });
    }
  }

  return {
    payload: { stops, legs, selectedPlaceId, isDark },
    selectedStop,
  };
}

/**
 * Interactive Leaflet + Carto/OpenStreetMap route map rendered inside a WebView.
 *
 * Shows numbered stops in visiting order, route polylines with directional arrows,
 * distance pills, adaptive dark/light tiles, tap-to-select stop previews, and a
 * fullscreen modal view.
 */
export function ItineraryMapCard({
  days,
  selectedDay,
  selectedPlaceId,
  onSelectStop,
  onSelectDay,
}: Props) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  const insets = useSafeAreaInsets();

  const inlineWebViewRef = useRef<WebViewHandle>(null);
  const modalWebViewRef = useRef<WebViewHandle>(null);
  const [inlineReady, setInlineReady] = useState(false);
  const [modalReady, setModalReady] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const lastDayRef = useRef<'all' | number>(selectedDay);
  const locatingRef = useRef(false);
  const userLocationRef = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  const initialHtml = useMemo(() => buildLeafletHtml(isDark), []); // eslint-disable-line react-hooks/exhaustive-deps
  const { stopCount, totalDistance, totalDuration } = useMemo(
    () => summarizeVisibleDays(days, selectedDay),
    [days, selectedDay],
  );
  const { payload, selectedStop } = useMemo(
    () => buildMapPayload(days, selectedDay, selectedPlaceId, isDark),
    [days, selectedDay, selectedPlaceId, isDark],
  );

  const pushToWebView = useCallback(
    (ref: React.RefObject<WebViewHandle | null>, shouldFit: boolean) => {
      const serialized = JSON.stringify(payload);
      ref.current?.injectJavaScript(
        `window.updateItineraryMap && window.updateItineraryMap(${serialized}, ${shouldFit ? 'true' : 'false'}); true;`,
      );
    },
    [payload],
  );

  useEffect(() => {
    const dayChanged = lastDayRef.current !== selectedDay;
    lastDayRef.current = selectedDay;
    if (inlineReady) {
      pushToWebView(inlineWebViewRef, dayChanged);
    }
    if (fullscreen && modalReady) {
      pushToWebView(modalWebViewRef, dayChanged);
    }
  }, [fullscreen, inlineReady, modalReady, pushToWebView, selectedDay]);

  const pushUserLocation = useCallback(
    (
      ref: React.RefObject<WebViewHandle | null>,
      coords: { lat: number; lng: number },
      shouldFly: boolean,
    ) => {
      ref.current?.injectJavaScript(
        `window.setUserLocation && window.setUserLocation(${coords.lat}, ${coords.lng}, ${shouldFly ? 'true' : 'false'}); true;`,
      );
    },
    [],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent, target: 'inline' | 'modal') => {
      try {
        const msg = JSON.parse(event.nativeEvent.data) as {
          type?: string;
          placeId?: string | null;
        };
        if (msg.type === 'ready') {
          if (target === 'inline') setInlineReady(true);
          else setModalReady(true);
          const ref = target === 'inline' ? inlineWebViewRef : modalWebViewRef;
          setTimeout(() => {
            pushToWebView(ref, true);
            if (userLocationRef.current) {
              pushUserLocation(ref, userLocationRef.current, false);
            }
          }, 40);
        } else if (msg.type === 'selectStop') {
          onSelectStop(msg.placeId ?? null);
        } else if (msg.type === 'error') {
          setMapError(true);
        }
      } catch {
        // Ignore unexpected WebView messages
      }
    },
    [onSelectStop, pushToWebView, pushUserLocation],
  );

  const handleLocateUser = useCallback(
    async (target: 'inline' | 'modal') => {
      if (locatingRef.current) return;
      locatingRef.current = true;
      setLocating(true);
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') {
          Alert.alert(
            'Location permission needed',
            'Enable location access in Settings to see where you are on the map.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => void Linking.openSettings() },
            ],
          );
          return;
        }

        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        setUserLocation(coords);
        const activeRef = target === 'inline' ? inlineWebViewRef : modalWebViewRef;
        const otherRef = target === 'inline' ? modalWebViewRef : inlineWebViewRef;
        pushUserLocation(activeRef, coords, true);
        if (target === 'inline' ? modalReady : inlineReady) {
          pushUserLocation(otherRef, coords, false);
        }
      } catch {
        Alert.alert(
          'Location unavailable',
          'Could not get your current location. Make sure Location Services are enabled and try again.',
        );
      } finally {
        locatingRef.current = false;
        setLocating(false);
      }
    },
    [inlineReady, modalReady, pushUserLocation],
  );

  const handleFitRoute = useCallback((target: 'inline' | 'modal') => {
    const ref = target === 'inline' ? inlineWebViewRef : modalWebViewRef;
    ref.current?.injectJavaScript('window.fitItineraryRoute && window.fitItineraryRoute(); true;');
  }, []);

  const statsParts: string[] = [
    `${stopCount} ${stopCount === 1 ? 'stop' : 'stops'}`,
  ];
  if (totalDistance !== null && totalDistance > 0) {
    statsParts.push(formatDistance(totalDistance));
    const walkLabel = formatWalkDuration(totalDuration, totalDistance);
    if (walkLabel) statsParts.push(`~${walkLabel}`);
  }
  const statsLabel = statsParts.join(' · ');

  const openSelectedDirections = () => {
    if (!selectedStop) return;
    void Linking.openURL(buildStopDirectionsUrl(selectedStop));
  };

  if (stopCount === 0) {
    return (
      <View
        style={[
          styles.emptyMapCard,
          { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
        ]}
      >
        <Ionicons name="map-outline" size={26} color={theme.textMuted} />
        <Text style={[styles.emptyMapTitle, { color: theme.text }]}>
          No stops scheduled for this day
        </Text>
        <Text style={[styles.emptyMapCopy, { color: theme.textMuted }]}>
          Pick another day or view All Days to inspect the route on the map.
        </Text>
      </View>
    );
  }

  return (
    <>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
        ]}
      >
        <View style={styles.mapWrap}>
          {mapError ? (
            <View style={[styles.mapFallback, { backgroundColor: theme.surfaceLight }]}>
              <Ionicons name="cloud-offline-outline" size={28} color={theme.textMuted} />
              <Text style={[styles.emptyMapTitle, { color: theme.text }]}>
                Map unavailable offline
              </Text>
              <Text style={[styles.emptyMapCopy, { color: theme.textMuted }]}>
                You can still follow the day timeline and open routes in Maps below.
              </Text>
            </View>
          ) : (
            <WebView<Record<string, unknown>>
              ref={inlineWebViewRef}
              testID="itinerary-map-webview"
              source={{ html: initialHtml, baseUrl: 'https://roamies.app' }}
              applicationNameForUserAgent="Roamies/1.0"
              originWhitelist={['*']}
              javaScriptEnabled
              domStorageEnabled
              scrollEnabled={false}
              nestedScrollEnabled
              onMessage={(e) => handleMessage(e, 'inline')}
              onError={() => setMapError(true)}
              style={styles.webview}
            />
          )}

          <View
            style={[
              styles.statsPill,
              {
                backgroundColor: isDark
                  ? 'rgba(22, 27, 41, 0.90)'
                  : 'rgba(255, 255, 255, 0.94)',
                borderColor: theme.borderSubtle,
              },
            ]}
          >
            <Ionicons name="walk-outline" size={14} color={theme.accentText} />
            <Text style={[styles.statsText, { color: theme.text }]}>{statsLabel}</Text>
          </View>

          <View style={styles.controlsTopRight}>
            <Pressable
              onPress={() => void handleLocateUser('inline')}
              disabled={locating}
              accessibilityRole="button"
              accessibilityLabel="Show my current location"
              accessibilityState={{ disabled: locating, busy: locating }}
              hitSlop={6}
              style={({ pressed }) => [
                styles.controlBtn,
                {
                  backgroundColor: isDark
                    ? 'rgba(22, 27, 41, 0.90)'
                    : 'rgba(255, 255, 255, 0.94)',
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              {locating ? (
                <ActivityIndicator size="small" color={theme.accentText} />
              ) : (
                <Ionicons
                  name="locate-outline"
                  size={18}
                  color={userLocation ? theme.accentText : theme.text}
                />
              )}
            </Pressable>
            <Pressable
              onPress={() => handleFitRoute('inline')}
              accessibilityRole="button"
              accessibilityLabel="Fit route on map"
              hitSlop={6}
              style={({ pressed }) => [
                styles.controlBtn,
                {
                  backgroundColor: isDark
                    ? 'rgba(22, 27, 41, 0.90)'
                    : 'rgba(255, 255, 255, 0.94)',
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="scan-outline" size={18} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={() => setFullscreen(true)}
              accessibilityRole="button"
              accessibilityLabel="Expand map fullscreen"
              hitSlop={6}
              style={({ pressed }) => [
                styles.controlBtn,
                {
                  backgroundColor: isDark
                    ? 'rgba(22, 27, 41, 0.90)'
                    : 'rgba(255, 255, 255, 0.94)',
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="expand-outline" size={18} color={theme.text} />
            </Pressable>
          </View>

          {selectedStop ? (
            <View
              style={[
                styles.previewBar,
                {
                  backgroundColor: isDark
                    ? 'rgba(22, 27, 41, 0.95)'
                    : 'rgba(255, 255, 255, 0.97)',
                  borderColor: theme.borderSubtle,
                },
              ]}
            >
              <View style={[styles.previewBadge, { backgroundColor: selectedStop.color }]}>
                <Text style={styles.previewBadgeText}>{selectedStop.order}</Text>
              </View>
              <View style={styles.previewText}>
                <Text numberOfLines={1} style={[styles.previewName, { color: theme.text }]}>
                  {selectedStop.name}
                </Text>
                <Text
                  numberOfLines={1}
                  style={[styles.previewReason, { color: theme.textMuted }]}
                >
                  Day {selectedStop.day} · {selectedStop.reason}
                </Text>
              </View>
              <Pressable
                onPress={openSelectedDirections}
                accessibilityRole="button"
                accessibilityLabel={`Directions to ${selectedStop.name}`}
                style={({ pressed }) => [
                  styles.previewAction,
                  { backgroundColor: theme.accent, opacity: pressed ? 0.78 : 1 },
                ]}
              >
                <Ionicons name="navigate" size={14} color="#0B1220" />
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>

      <Modal
        visible={fullscreen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => {
          setModalReady(false);
          setFullscreen(false);
        }}
      >
        <View style={[styles.modalRoot, { backgroundColor: theme.background }]}>
          <WebView<Record<string, unknown>>
            ref={modalWebViewRef}
            testID="itinerary-map-fullscreen-webview"
            source={{ html: initialHtml, baseUrl: 'https://roamies.app' }}
            applicationNameForUserAgent="Roamies/1.0"
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            onMessage={(e) => handleMessage(e, 'modal')}
            style={styles.webview}
          />

          <View
            style={[
              styles.modalTopBar,
              { top: insets.top + 10 },
            ]}
          >
            <Pressable
              onPress={() => {
                setModalReady(false);
                setFullscreen(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="Close fullscreen map"
              style={({ pressed }) => [
                styles.controlBtn,
                {
                  backgroundColor: isDark
                    ? 'rgba(22, 27, 41, 0.92)'
                    : 'rgba(255, 255, 255, 0.95)',
                  borderColor: theme.borderSubtle,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Ionicons name="close" size={20} color={theme.text} />
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.modalDayPills}
            >
              <Pressable
                onPress={() => onSelectDay('all')}
                style={[
                  styles.modalDayPill,
                  {
                    backgroundColor:
                      selectedDay === 'all'
                        ? theme.accent
                        : isDark
                          ? 'rgba(22, 27, 41, 0.90)'
                          : 'rgba(255, 255, 255, 0.94)',
                    borderColor: selectedDay === 'all' ? theme.accent : theme.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modalDayLabel,
                    { color: selectedDay === 'all' ? '#0B1220' : theme.text },
                  ]}
                >
                  All Days
                </Text>
              </Pressable>
              {days.map((day) => {
                const active = selectedDay === day.day;
                const shortDate = formatDayDate(day.date);
                return (
                  <Pressable
                    key={day.day}
                    onPress={() => onSelectDay(day.day)}
                    style={[
                      styles.modalDayPill,
                      {
                        backgroundColor: active
                          ? theme.accent
                          : isDark
                            ? 'rgba(22, 27, 41, 0.90)'
                            : 'rgba(255, 255, 255, 0.94)',
                        borderColor: active ? theme.accent : theme.borderSubtle,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.dayDot,
                        { backgroundColor: active ? '#0B1220' : getDayColor(day.day, false) },
                      ]}
                    />
                    <Text
                      style={[
                        styles.modalDayLabel,
                        { color: active ? '#0B1220' : theme.text },
                      ]}
                    >
                      Day {day.day}
                      {shortDate ? ` · ${shortDate.split(', ')[1] ?? shortDate}` : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.modalRightControls}>
              <Pressable
                onPress={() => void handleLocateUser('modal')}
                disabled={locating}
                accessibilityRole="button"
                accessibilityLabel="Show my current location"
                accessibilityState={{ disabled: locating, busy: locating }}
                style={({ pressed }) => [
                  styles.controlBtn,
                  {
                    backgroundColor: isDark
                      ? 'rgba(22, 27, 41, 0.92)'
                      : 'rgba(255, 255, 255, 0.95)',
                    borderColor: theme.borderSubtle,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                {locating ? (
                  <ActivityIndicator size="small" color={theme.accentText} />
                ) : (
                  <Ionicons
                    name="locate-outline"
                    size={18}
                    color={userLocation ? theme.accentText : theme.text}
                  />
                )}
              </Pressable>
              <Pressable
                onPress={() => handleFitRoute('modal')}
                accessibilityRole="button"
                accessibilityLabel="Fit route on map"
                style={({ pressed }) => [
                  styles.controlBtn,
                  {
                    backgroundColor: isDark
                      ? 'rgba(22, 27, 41, 0.92)'
                      : 'rgba(255, 255, 255, 0.95)',
                    borderColor: theme.borderSubtle,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Ionicons name="scan-outline" size={18} color={theme.text} />
              </Pressable>
            </View>
          </View>

          {selectedStop ? (
            <View
              style={[
                styles.modalPreviewBar,
                {
                  bottom: insets.bottom + 18,
                  backgroundColor: isDark
                    ? 'rgba(22, 27, 41, 0.96)'
                    : 'rgba(255, 255, 255, 0.98)',
                  borderColor: theme.borderSubtle,
                },
              ]}
            >
              <View style={[styles.previewBadge, { backgroundColor: selectedStop.color }]}>
                <Text style={styles.previewBadgeText}>{selectedStop.order}</Text>
              </View>
              <View style={styles.previewText}>
                <Text numberOfLines={1} style={[styles.previewName, { color: theme.text }]}>
                  {selectedStop.name}
                </Text>
                <Text
                  numberOfLines={2}
                  style={[styles.previewReason, { color: theme.textMuted }]}
                >
                  Day {selectedStop.day} · {selectedStop.reason}
                </Text>
              </View>
              <Pressable
                onPress={openSelectedDirections}
                accessibilityRole="button"
                accessibilityLabel={`Directions to ${selectedStop.name}`}
                style={({ pressed }) => [
                  styles.modalDirButton,
                  { backgroundColor: theme.accent, opacity: pressed ? 0.78 : 1 },
                ]}
              >
                <Ionicons name="navigate" size={14} color="#0B1220" />
                <Text style={styles.modalDirText}>Go</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  mapWrap: {
    height: 276,
    width: '100%',
    position: 'relative',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  mapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyMapCard: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyMapTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyMapCopy: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  statsPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  statsText: {
    fontSize: 12,
    fontWeight: '700',
  },
  controlsTopRight: {
    position: 'absolute',
    top: 12,
    right: 12,
    gap: 8,
  },
  controlBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  previewBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 24,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  previewBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0B1220',
  },
  previewText: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  previewName: {
    fontSize: 14,
    fontWeight: '700',
  },
  previewReason: {
    fontSize: 12,
    fontWeight: '500',
  },
  previewAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalRoot: {
    flex: 1,
  },
  modalTopBar: {
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalDayPills: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 2,
  },
  modalDayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  modalDayLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  dayDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  modalPreviewBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  modalDirButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  modalDirText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0B1220',
  },
});
