import { useCallback, useMemo } from 'react';
import { ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { InviteCodeSection } from '@/components/trips/share/InviteCodeSection';
import { InviteLinkSection } from '@/components/trips/share/InviteLinkSection';
import { InviteQrSection } from '@/components/trips/share/InviteQrSection';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { useTheme } from '@/lib/theme';

/**
 * Join a trip with an invite code.
 *
 * The screen exists so the empty state's second call to action has a real
 * destination and back navigation works. The code itself needs the trips and
 * invites tables, which are not designed yet, so the form is not built.
 */

function generateSixDigitCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function normalizeSixDigitCode(raw?: string): string {
  const digits = (raw ?? '').replace(/\D/g, '').slice(0, 6);
  return digits.length === 6 ? digits : generateSixDigitCode();
}

function buildTripInviteLink(tripId: string, inviteCode: string): string {
  const encodedTripId = encodeURIComponent(tripId);
  const encodedCode = encodeURIComponent(inviteCode);
  return `roamies://trip/join?tripId=${encodedTripId}&code=${encodedCode}`;
}

export default function JoinTripScreen() {
  const theme = useTheme();
  const router = useRouter();

  const { tripId, code, title } = useLocalSearchParams<{
    tripId?: string;
    code?: string;
    title?: string;
  }>();

  const resolvedTripId = (tripId ?? 'trip-venice-june').trim() || 'trip-venice-june';
  const inviteCode = useMemo(() => normalizeSixDigitCode(code), [code]);
  const inviteLink = useMemo(
    () => buildTripInviteLink(resolvedTripId, inviteCode),
    [resolvedTripId, inviteCode]
  );

  const handleShareLink = useCallback(async () => {
    try {
      const tripLabel = title ? `"${title}"` : 'our trip';
      await Share.share({
        title: `Join ${tripLabel}`,
        message: `Join ${tripLabel} on Roamies! Use code ${inviteCode} or open: ${inviteLink}`,
        url: inviteLink,
      });
    } catch {
      // Keep silent if the user dismisses the native share sheet
    }
  }, [inviteCode, inviteLink, title]);

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={['top', 'bottom']}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: theme.surfaceLight ?? '#161B29',
                  borderColor: theme.borderSubtle,
                },
              ]}
            >
              <Ionicons name="key-outline" size={22} color={theme.accent} />
            </View>

            <Text style={[styles.title, { color: theme.text }]}>
              Invite roamies to trip
            </Text>
          </View>

          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Scan the QR code from another device, enter the 6-digit code, or share the trip link to join the group.
          </Text>
        </View>

        {/* QR CODE CARD */}
        <InviteQrSection inviteLink={inviteLink} />

        {/* 6-DIGIT CODE + SHARE LINK CARD */}
        <InviteCodeSection code={inviteCode} />

        {/* SHARE LINK BUTTON */}
        <InviteLinkSection onShare={handleShareLink} />

        {/* Go to Trip Details*/}
        <View style={styles.footerButton}>
          <PrimaryButton
            label="Go to trip details"
            onPress={() => router.push(`/trips/${resolvedTripId}`)}
            icon="arrow-forward"
            iconPosition="right"
            fullWidth
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 32,
    paddingBottom: 24,
    gap: 18,
  },
  header: {
    gap: 12,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    flex: 1,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  footerButton: {
    marginTop: 'auto',
  },
});