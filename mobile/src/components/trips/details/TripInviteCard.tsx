import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useTheme } from '@/lib/theme';
import { buildTripInviteLink } from '@/lib/trips';

type Props = {
  tripCity: string;
  inviteCode: string;
};

/**
 * Invite card on Trip Details showing the 6-character invite code (with copy),
 * scannable Trip QR code, and native Share Link action.
 */
export function TripInviteCard({ tripCity, inviteCode }: Props) {
  const theme = useTheme();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const normalizedCode = inviteCode.trim().toUpperCase();
  const inviteLink = buildTripInviteLink(normalizedCode);
  const codeChars = normalizedCode.split('');

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopyCode = async () => {
    await Clipboard.setStringAsync(normalizedCode);
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 2000);
  };

  const handleShareLink = async () => {
    try {
      await Share.share({
        title: `Join my ${tripCity} trip on Roamies`,
        message: `Join our ${tripCity} trip on Roamies! Use invite code ${normalizedCode} or open: ${inviteLink}`,
        url: inviteLink,
      });
    } catch {
      // User dismissed native share sheet.
    }
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>Invite friends</Text>

        <Pressable
          onPress={handleCopyCode}
          accessibilityRole="button"
          accessibilityLabel={copied ? 'Invite code copied' : 'Copy invite code'}
          hitSlop={8}
          style={({ pressed }) => [
            styles.copyButton,
            {
              backgroundColor: theme.surfaceSubtle,
              borderColor: theme.borderSubtle,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Ionicons
            name={copied ? 'checkmark' : 'copy-outline'}
            size={14}
            color={theme.accentText}
          />
          <Text style={[styles.copyLabel, { color: theme.accentText }]}>
            {copied ? 'Copied' : 'Copy code'}
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
        INVITE CODE
      </Text>
      <View style={styles.codeRow} accessible accessibilityLabel={`Invite code ${normalizedCode}`}>
        {codeChars.map((char, index) => (
          <View
            key={`${char}-${index}`}
            style={[
              styles.codeBox,
              {
                backgroundColor: theme.background,
                borderColor: theme.borderSubtle,
              },
            ]}
          >
            <Text style={[styles.codeChar, { color: theme.text }]}>{char}</Text>
          </View>
        ))}
      </View>

      <View style={styles.qrSection}>
        <View
          style={[
            styles.qrWrapper,
            { borderColor: theme.borderSubtle },
          ]}
        >
          <QRCode
            value={inviteLink}
            size={148}
            color="#161B29"
            backgroundColor="#FFFFFF"
            quietZone={8}
          />
        </View>
        <Text style={[styles.qrCaption, { color: theme.textMuted }]}>
          Friends can scan this QR from &ldquo;Join a trip&rdquo; on their Home screen
        </Text>
      </View>

      <Pressable
        onPress={handleShareLink}
        accessibilityRole="button"
        accessibilityLabel="Share trip invite link"
        style={({ pressed }) => [
          styles.shareButton,
          {
            backgroundColor: theme.background,
            borderColor: theme.accent,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <Ionicons name="share-social-outline" size={18} color={theme.accentText} />
        <Text style={[styles.shareLabel, { color: theme.text }]}>
          Share invite link
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingVertical: 18,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  copyLabel: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.9,
  },
  codeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  codeBox: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeChar: {
    fontSize: 19,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  qrSection: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
  },
  qrWrapper: {
    width: 172,
    height: 172,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCaption: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    paddingHorizontal: 12,
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
  },
  shareLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
});
