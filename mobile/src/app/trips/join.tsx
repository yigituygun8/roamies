import { useCallback, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { TextField } from '@/components/ui/TextField';
import { onPhoto, useTheme } from '@/lib/theme';
import { joinTripByCode, parseTripInviteCode } from '@/lib/trips';

/**
 * Join a trip using a 6-character invite code or by scanning a friend's Trip QR
 * code from their Trip Details screen (`roamies://trips/join?code=<CODE>`).
 */
export default function JoinTripScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { code: codeParam } = useLocalSearchParams<{ code?: string | string[] }>();

  const initialCode = Array.isArray(codeParam) ? codeParam[0] : codeParam;
  const normalizedInitialCode = (initialCode ?? '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6);
  const [prevInitialCode, setPrevInitialCode] = useState(normalizedInitialCode);
  const [code, setCode] = useState(normalizedInitialCode);
  if (normalizedInitialCode && normalizedInitialCode !== prevInitialCode) {
    setPrevInitialCode(normalizedInitialCode);
    setCode(normalizedInitialCode);
  }
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLockedRef = useRef(false);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/home');
    }
  };

  const submitCode = useCallback(
    async (rawCode: string) => {
      const normalized = rawCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
      if (normalized.length !== 6) {
        setError('Enter a valid 6-character invite code.');
        return;
      }

      setError(null);
      setSubmitting(true);
      try {
        const result = await joinTripByCode(normalized);
        if (!result.ok) {
          let message = result.error;
          if (/invalid code/i.test(result.error)) {
            message = 'No trip found for that invite code. Double-check and try again.';
          } else if (/past trip/i.test(result.error)) {
            message = 'You cannot join a past trip.';
          }
          setError(message);
          return;
        }

        router.replace({ pathname: '/trips/[id]', params: { id: result.tripId } });
      } finally {
        setSubmitting(false);
      }
    },
    [router],
  );

  const handleOpenScanner = async () => {
    setScanError(null);
    scanLockedRef.current = false;
    if (!permission?.granted) {
      const next = await requestPermission();
      if (!next.granted) {
        setError('Camera permission is required to scan a Trip QR code.');
        return;
      }
    }
    setScannerOpen(true);
  };

  const handleBarcodeScanned = (event: BarcodeScanningResult) => {
    if (scanLockedRef.current) return;
    scanLockedRef.current = true;

    const parsed = parseTripInviteCode(event.data);
    if (!parsed) {
      setScanError("That doesn't look like a Roamies trip QR code.");
      return;
    }

    setCode(parsed);
    setScannerOpen(false);
    void submitCode(parsed);
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={['top', 'bottom']}
    >
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={handleBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={[
              styles.backButton,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <Ionicons name="arrow-back" size={20} color={theme.text} />
          </Pressable>

          <View style={styles.header}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
              ]}
            >
              <Ionicons name="key-outline" size={22} color={theme.accentText} />
            </View>
            <Text style={[styles.title, { color: theme.text }]}>Join a trip</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Enter the 6-character invite code from a friend, or scan the Trip QR on their Trip Details screen.
            </Text>
          </View>

          {error ? <InlineBanner tone="error" message={error} /> : null}

          <View
            style={[
              styles.formCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <TextField
              label="Invite code"
              placeholder="e.g. DOLO27"
              value={code}
              onChangeText={(text) => {
                setCode(text.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6));
                if (error) setError(null);
              }}
              autoCapitalize="characters"
              editable={!submitting}
              returnKeyType="done"
              onSubmitEditing={() => void submitCode(code)}
            />

            <PrimaryButton
              label={submitting ? 'Joining trip...' : 'Join trip'}
              onPress={() => void submitCode(code)}
              loading={submitting}
              disabled={submitting || code.trim().length < 6}
              fullWidth
              marginBottom={0}
            />
          </View>

          <View style={styles.dividerRow}>
            <View style={[styles.dividerLine, { backgroundColor: theme.borderSubtle }]} />
            <Text style={[styles.dividerText, { color: theme.textMuted }]}>or</Text>
            <View style={[styles.dividerLine, { backgroundColor: theme.borderSubtle }]} />
          </View>

          <Pressable
            onPress={() => void handleOpenScanner()}
            disabled={submitting}
            accessibilityRole="button"
            accessibilityLabel="Scan Trip QR code"
            style={({ pressed }) => [
              styles.scanCard,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderSubtle,
                opacity: pressed ? 0.8 : 1,
              },
            ]}
          >
            <View
              style={[
                styles.scanIcon,
                { backgroundColor: theme.surfaceSubtle, borderColor: theme.borderSubtle },
              ]}
            >
              <Ionicons name="qr-code-outline" size={20} color={theme.accentText} />
            </View>
            <View style={styles.scanCopy}>
              <Text style={[styles.scanTitle, { color: theme.text }]}>
                Scan Trip QR
              </Text>
              <Text style={[styles.scanSubtitle, { color: theme.textMuted }]}>
                Point your camera at your friend&apos;s Trip Details screen
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={scannerOpen}
        animationType="slide"
        onRequestClose={() => setScannerOpen(false)}
      >
        <View style={styles.scannerRoot}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />

          <View style={[styles.scannerTopBar, { paddingTop: insets.top + 12 }]}>
            <Pressable
              onPress={() => setScannerOpen(false)}
              accessibilityRole="button"
              accessibilityLabel="Close QR scanner"
              style={styles.scannerClose}
            >
              <Ionicons name="close" size={22} color={onPhoto.text} />
            </Pressable>
            <Text style={styles.scannerTitle}>Scan Trip QR</Text>
            <View style={styles.scannerSpacer} />
          </View>

          <View style={styles.scannerFrameWrap} pointerEvents="none">
            <View style={styles.scannerFrame} />
            <Text style={styles.scannerHint}>
              Align the Trip QR code inside the frame
            </Text>
          </View>

          {scanError ? (
            <View style={[styles.scannerFooter, { paddingBottom: insets.bottom + 24 }]}>
              <Text style={styles.scannerError}>{scanError}</Text>
              <PrimaryButton
                label="Scan again"
                variant="light"
                onPress={() => {
                  setScanError(null);
                  scanLockedRef.current = false;
                }}
                marginBottom={0}
              />
            </View>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 18,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    gap: 8,
  },
  iconBadge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  formCard: {
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 14,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  scanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
  },
  scanIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanCopy: {
    flex: 1,
  },
  scanTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  scanSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  scannerRoot: {
    flex: 1,
    backgroundColor: '#080C22',
  },
  scannerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    zIndex: 2,
  },
  scannerClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scannerTitle: {
    color: onPhoto.text,
    fontSize: 17,
    fontWeight: '700',
  },
  scannerSpacer: {
    width: 40,
  },
  scannerFrameWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  scannerFrame: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: 'transparent',
  },
  scannerHint: {
    color: onPhoto.text,
    fontSize: 14,
    fontWeight: '600',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  scannerFooter: {
    paddingHorizontal: 24,
    gap: 12,
    backgroundColor: 'rgba(8,12,34,0.88)',
    paddingTop: 18,
  },
  scannerError: {
    color: '#FF9A9A',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
});
