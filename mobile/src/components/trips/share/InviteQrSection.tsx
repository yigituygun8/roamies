import { StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { useTheme } from '@/lib/theme';
import { InviteCard } from './InviteCard';

interface InviteQrSectionProps {
  inviteLink: string;
}

export function InviteQrSection({ inviteLink }: InviteQrSectionProps) {
  const theme = useTheme();

  return (
    <InviteCard title="SCAN TO JOIN">
      <View
        style={[
          styles.qrPlaceholderBox,
          {
            backgroundColor: '#FFFFFF',
            borderColor: theme.borderSubtle,
          },
        ]}
      >
        <QRCode
          value={inviteLink}
          size={152}
          color="#161B29"
          backgroundColor="#FFFFFF"
          quietZone={8}
        />
      </View>
    </InviteCard>
  );
}

const styles = StyleSheet.create({
  qrPlaceholderBox: {
    width: 176,
    height: 176,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
});