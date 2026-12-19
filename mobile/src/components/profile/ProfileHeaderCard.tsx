import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type ImageProps } from 'expo-image';
import { useTheme } from '@/lib/theme';
import { UserAvatar } from '@/components/ui/UserAvatar';

export interface ProfileHeaderCardProps {
  name: string;
  username: string;
  avatar?: ImageProps['source'] | string | null;
  onPress: () => void;
}

/**
 * Top summary card showing the user's avatar, display name, and handle.
 */
export function ProfileHeaderCard({
  name,
  username,
  avatar,
  onPress,
}: ProfileHeaderCardProps) {
  const theme = useTheme();

  return (
    <Pressable
      style={[
        styles.profileCard,
        {
          backgroundColor: theme.surfaceLight,
          borderColor: theme.borderSubtle,
        },
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="View and edit your profile details"
    >
      <UserAvatar source={avatar} name={name} size={64} />

      <View style={styles.userInfo}>
        <Text style={[styles.userName, { color: theme.text }]}>{name}</Text>
        <Text style={[styles.userHandle, { color: theme.accent }]}>{username}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
    gap: 16,
  },
  userInfo: {
    flex: 1,
    gap: 2,
  },
  userName: {
    fontSize: 18,
    fontWeight: '700',
  },
  userHandle: {
    fontSize: 14,
    fontWeight: '600',
  },
});
