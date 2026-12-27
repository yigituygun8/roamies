import { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { onPhoto, useTheme } from '@/lib/theme';
import { addMemberFromQr, parseRoamieQrUserId, useTrip } from '@/lib/trips';

type ScanFeedback =
  | { kind: 'idle' }
  | { kind: 'processing' }
  | { kind: 'success'; message: string }
  | { kind: 'error'; message: string };

/**
 * Full-screen QR scanner for adding a friend directly to a trip from their
 * Profile QR (`roamies://user/<id>`).
 */
export default function ScanMemberQrScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const tripId = Array.isArray(id) ? id[0] : id;

  const { status: tripStatus, isAdmin, trip } = useTrip(tripId);
  const isPast = trip?.status === 'past';
  const [permission, requestPermission] = useCameraPermissions();
  const [feedback, setFeedback] = useState<ScanFeedback>({ kind: 'idle' });
  const lockedRef = useRef(false);

  const handleClose = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (tripId) {
      router.replace({ pathname: '/trips/[id]', params: { id: tripId } });
    } else {
      router.replace('/home');
    }
  };

  const resetScanner = () => {
    lockedRef.current = false;
    setFeedback({ kind: 'idle' });
  };

  const handleBarcodeScanned = async (event: BarcodeScanningResult) => {
    if (lockedRef.current || !tripId) return;
    lockedRef.current = true;

    const userId = parseRoamieQrUserId(event.data);
    if (!userId) {
      setFeedback({
        kind: 'error',
        message: "That isn't a Roamie profile QR code.",
      });
      return;
    }

    setFeedback({ kind: 'processing' });
    const result = await addMemberFromQr(tripId, userId);

    if (!result.ok) {
      setFeedback({ kind: 'error', message: result.error });
      return;
    }

    setFeedback({
      kind: 'success',
      message: result.alreadyMember
        ? `${result.member.name} is already in this trip.`
        : `Added ${result.member.name} to the trip.`,
    });

    setTimeout(() => {
      handleClose();
    }, 900);
  };

  if (isPast || (tripStatus === 'ready' && !isAdmin)) {
    return (
      <View
        style={[
          styles.permissionContainer,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 24,
          },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

        <Pressable
          onPress={handleClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close scanner"
          style={[
            styles.permissionClose,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="close" size={20} color={theme.text} />
        </Pressable>

        <View style={styles.permissionBody}>
          <View
            style={[
              styles.permissionIcon,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <Ionicons name="shield-outline" size={30} color={theme.textMuted} />
          </View>
          <Text style={[styles.permissionTitle, { color: theme.text }]}>
            {isPast ? 'Trip ended' : 'Admin only'}
          </Text>
          <Text style={[styles.permissionCopy, { color: theme.textMuted }]}>
            {isPast
              ? 'This trip has already ended. New members cannot be added.'
              : 'Only trip admins can add members via QR code. Ask the trip creator for admin permissions or share the invite code instead.'}
          </Text>
          <PrimaryButton
            label="Back to trip"
            onPress={handleClose}
            fullWidth
            marginBottom={0}
          />
        </View>
      </View>
    );
  }

  if (!permission) {
    return <View style={[styles.container, { backgroundColor: '#080C22' }]} />;
  }

  if (!permission.granted) {
    return (
      <View
        style={[
          styles.permissionContainer,
          {
            backgroundColor: theme.background,
            paddingTop: insets.top + 16,
            paddingBottom: insets.bottom + 24,
          },
        ]}
      >
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

        <Pressable
          onPress={handleClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close scanner"
          style={[
            styles.permissionClose,
            { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
          ]}
        >
          <Ionicons name="close" size={20} color={theme.text} />
        </Pressable>

        <View style={styles.permissionBody}>
          <View
            style={[
              styles.permissionIcon,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <Ionicons name="qr-code-outline" size={30} color={theme.accentText} />
          </View>
          <Text style={[styles.permissionTitle, { color: theme.text }]}>
            Camera access needed
          </Text>
          <Text style={[styles.permissionCopy, { color: theme.textMuted }]}>
            Allow camera access to scan a friend&apos;s Roamie QR code and add them to this trip.
          </Text>
          <PrimaryButton
            label="Allow camera"
            onPress={requestPermission}
            fullWidth
            marginBottom={12}
          />
          <PrimaryButton
            label="Not now"
            variant="outline"
            onPress={handleClose}
            fullWidth
            marginBottom={0}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={feedback.kind === 'idle' ? handleBarcodeScanned : undefined}
      />

      <View
        style={[
          styles.overlay,
          { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 },
        ]}
      >
        <View style={styles.topBar}>
          <Pressable
            onPress={handleClose}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Close scanner"
            style={styles.closeButton}
          >
            <Ionicons name="close" size={20} color={onPhoto.text} />
          </Pressable>

          <View style={styles.titlePill}>
            <Text style={styles.titlePillText}>Scan Roamie QR</Text>
          </View>

          <View style={styles.topSpacer} />
        </View>

        <View style={styles.reticleWrap}>
          <View style={styles.reticle}>
            <View style={[styles.corner, styles.cornerTL, { borderColor: theme.accent }]} />
            <View style={[styles.corner, styles.cornerTR, { borderColor: theme.accent }]} />
            <View style={[styles.corner, styles.cornerBL, { borderColor: theme.accent }]} />
            <View style={[styles.corner, styles.cornerBR, { borderColor: theme.accent }]} />
          </View>
        </View>

        <View style={styles.bottomCard}>
          {feedback.kind === 'idle' ? (
            <Text style={styles.hintText}>
              Point your camera at a friend&apos;s QR code in their Profile tab.
            </Text>
          ) : null}

          {feedback.kind === 'processing' ? (
            <Text style={styles.hintText}>Adding friend to trip...</Text>
          ) : null}

          {feedback.kind === 'success' ? (
            <View style={styles.feedbackRow}>
              <Ionicons name="checkmark-circle" size={20} color={theme.accent} />
              <Text style={styles.hintText}>{feedback.message}</Text>
            </View>
          ) : null}

          {feedback.kind === 'error' ? (
            <View style={styles.errorWrap}>
              <Text style={styles.errorText}>{feedback.message}</Text>
              <Pressable
                onPress={resetScanner}
                accessibilityRole="button"
                style={[styles.retryPill, { backgroundColor: theme.accent }]}
              >
                <Text style={styles.retryPillText}>Scan again</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const RETICLE_SIZE = 236;
const CORNER_SIZE = 28;
const CORNER_THICKNESS = 4;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#080C22',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `rgba(${onPhoto.scrimRgb}, 0.6)`,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: onPhoto.glassBorder,
  },
  titlePill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: `rgba(${onPhoto.scrimRgb}, 0.6)`,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: onPhoto.glassBorder,
  },
  titlePillText: {
    color: onPhoto.text,
    fontSize: 13,
    fontWeight: '600',
  },
  topSpacer: {
    width: 40,
  },
  reticleWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  reticle: {
    width: RETICLE_SIZE,
    height: RETICLE_SIZE,
    position: 'relative',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 18,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 18,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 18,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 18,
  },
  bottomCard: {
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingVertical: 16,
    backgroundColor: `rgba(${onPhoto.scrimRgb}, 0.72)`,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: onPhoto.glassBorder,
  },
  hintText: {
    color: onPhoto.text,
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 20,
    flexShrink: 1,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  errorWrap: {
    alignItems: 'center',
    gap: 12,
  },
  errorText: {
    color: '#FFB4AE',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  retryPill: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
  },
  retryPillText: {
    color: onPhoto.ink,
    fontSize: 13,
    fontWeight: '700',
  },
  permissionContainer: {
    flex: 1,
    paddingHorizontal: 20,
  },
  permissionClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  permissionBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 40,
  },
  permissionIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  permissionTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 8,
    textAlign: 'center',
  },
  permissionCopy: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 24,
  },
});
