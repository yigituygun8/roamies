import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { InviteCard } from './InviteCard';

interface InviteCodeSectionProps {
  code: string;
}

export function InviteCodeSection({ code }: InviteCodeSectionProps) {
  const theme = useTheme();
  const codeDigits = code.split('');

  return (
    <InviteCard title="6-DIGIT INVITE CODE">
      <View style={styles.codeBoxesRow}>
        {codeDigits.map((digit, index) => (
          <View
            key={index}
            style={[
              styles.codeBox,
              {
                backgroundColor: theme.background,
                borderColor: theme.borderSubtle,
              },
            ]}
          >
            <Text style={[styles.codeDigit, { color: theme.text }]}>{digit}</Text>
          </View>
        ))}
      </View>
    </InviteCard>
  );
}

const styles = StyleSheet.create({
  codeBoxesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  codeBox: {
    width: 42,
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  codeDigit: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});