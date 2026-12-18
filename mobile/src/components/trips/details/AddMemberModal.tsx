import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { avatarColor } from '@/components/ui/AvatarStack';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { TextField } from '@/components/ui/TextField';
import { useTheme } from '@/lib/theme';
import {
  addMemberByUsername,
  searchUsersByUsername,
  type UserSearchResult,
} from '@/lib/tripMembers';

type Props = {
  visible: boolean;
  tripId: string;
  existingMemberIds: string[];
  onClose: () => void;
  onMemberAdded: () => void;
};

/**
 * Admin-only modal for searching Roamies users by `@username` and adding them
 * to the trip.
 */
export function AddMemberModal({
  visible,
  tripId,
  existingMemberIds,
  onClose,
  onMemberAdded,
}: Props) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
    >
      {visible ? (
        <AddMemberForm
          key={tripId}
          tripId={tripId}
          existingMemberIds={existingMemberIds}
          onClose={onClose}
          onMemberAdded={onMemberAdded}
        />
      ) : null}
    </Modal>
  );
}

function AddMemberForm({
  tripId,
  existingMemberIds,
  onClose,
  onMemberAdded,
}: Omit<Props, 'visible'>) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [addingUserKey, setAddingUserKey] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const searchSeqRef = useRef(0);

  const memberIdSet = useMemo(() => {
    const set = new Set(existingMemberIds);
    addedIds.forEach((id) => set.add(id));
    return set;
  }, [existingMemberIds, addedIds]);

  const cleanedQuery = query.trim().replace(/^@+/, '');

  useEffect(() => {
    if (!cleanedQuery) return;

    const seq = (searchSeqRef.current += 1);
    const timer = setTimeout(() => {
      setSearching(true);
      searchUsersByUsername(cleanedQuery)
        .then((res) => {
          if (seq !== searchSeqRef.current) return;
          if (!res.ok) {
            setError(res.error);
            setResults([]);
          } else {
            setResults(res.users);
          }
          setHasSearched(true);
        })
        .finally(() => {
          if (seq === searchSeqRef.current) {
            setSearching(false);
          }
        });
    }, 250);

    return () => clearTimeout(timer);
  }, [cleanedQuery]);

  const handleQueryChange = (text: string) => {
    setQuery(text);
    setError(null);
    setSuccess(null);
    const nextClean = text.trim().replace(/^@+/, '');
    if (!nextClean) {
      searchSeqRef.current += 1;
      setResults([]);
      setSearching(false);
      setHasSearched(false);
    }
  };

  const handleAdd = async (username: string, key: string) => {
    setError(null);
    setSuccess(null);
    setAddingUserKey(key);
    try {
      const res = await addMemberByUsername(tripId, username);
      if (!res.ok) {
        setError(res.error);
        return;
      }

      setAddedIds((prev) =>
        prev.includes(res.member.id) ? prev : [...prev, res.member.id],
      );
      setSuccess(
        res.alreadyMember
          ? `@${res.member.username ?? username} is already in this trip.`
          : `Added @${res.member.username ?? username} to the trip!`,
      );
      onMemberAdded();
    } finally {
      setAddingUserKey(null);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.header,
          {
            paddingTop: Platform.OS === 'ios' ? 16 : insets.top + 12,
            borderBottomColor: theme.borderSubtle,
          },
        ]}
      >
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close add member dialog"
        >
          <Text style={[styles.closeText, { color: theme.textMuted }]}>Done</Text>
        </Pressable>
        <Text style={[styles.headerTitle, { color: theme.text }]}>Add member</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 28 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Search for a registered Roamie by their username to add them straight to this trip.
        </Text>

        <TextField
          label="Username"
          value={query}
          onChangeText={handleQueryChange}
          placeholder="@username"
          autoCapitalize="none"
          autoComplete="username"
          returnKeyType="search"
          onSubmitEditing={() => {
            if (cleanedQuery && !addingUserKey) {
              void handleAdd(cleanedQuery, '__submit__');
            }
          }}
        />

        {error ? <InlineBanner tone="error" message={error} /> : null}
        {success ? <InlineBanner tone="info" message={success} /> : null}

        {searching ? (
          <View style={styles.searchState}>
            <RoamiesSpinner size={24} label="Searching users…" />
          </View>
        ) : null}

        {!searching && results.length > 0 ? (
          <View
            style={[
              styles.resultsCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            {results.map((user, index) => {
              const isInTrip = memberIdSet.has(user.id);
              const isBusy = addingUserKey === user.id;

              return (
                <View
                  key={user.id}
                  style={[
                    styles.resultRow,
                    index > 0 && {
                      borderTopWidth: StyleSheet.hairlineWidth,
                      borderTopColor: theme.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.resultLeft}>
                    <View
                      style={[
                        styles.avatar,
                        { backgroundColor: avatarColor(user.id) },
                      ]}
                    >
                      <Text style={styles.initials}>{user.initials}</Text>
                    </View>
                    <View style={styles.resultCopy}>
                      <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>
                        {user.fullName}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.username, { color: theme.textMuted }]}
                      >
                        @{user.username}
                      </Text>
                    </View>
                  </View>

                  {isInTrip ? (
                    <View
                      style={[
                        styles.inTripPill,
                        {
                          backgroundColor: theme.surfaceSubtle,
                          borderColor: theme.borderSubtle,
                        },
                      ]}
                    >
                      <Ionicons name="checkmark" size={14} color={theme.textMuted} />
                      <Text style={[styles.inTripText, { color: theme.textMuted }]}>
                        In trip
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={() => void handleAdd(user.username, user.id)}
                      disabled={Boolean(addingUserKey)}
                      accessibilityRole="button"
                      accessibilityLabel={`Add ${user.fullName}`}
                      style={({ pressed }) => [
                        styles.addPill,
                        {
                          backgroundColor: theme.accent,
                          opacity: isBusy || pressed ? 0.72 : 1,
                        },
                      ]}
                    >
                      <Text style={styles.addPillText}>
                        {isBusy ? 'Adding…' : 'Add'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}

        {!searching && cleanedQuery && hasSearched && results.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
            ]}
          >
            <Ionicons name="person-outline" size={22} color={theme.textMuted} />
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No users found matching @{cleanedQuery}.
            </Text>
          </View>
        ) : null}

        {cleanedQuery ? (
          <PrimaryButton
            label={
              addingUserKey === '__submit__'
                ? 'Adding…'
                : `Add @${cleanedQuery}`
            }
            loading={addingUserKey === '__submit__'}
            disabled={Boolean(addingUserKey)}
            onPress={() => void handleAdd(cleanedQuery, '__submit__')}
            fullWidth
            marginBottom={0}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  closeText: {
    fontSize: 16,
    fontWeight: '600',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 44,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 16,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  searchState: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  resultsCard: {
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  resultLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    minWidth: 0,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    color: '#0B1220',
    fontSize: 12,
    fontWeight: '700',
  },
  resultCopy: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
  },
  username: {
    fontSize: 13,
    fontWeight: '500',
  },
  inTripPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  inTripText: {
    fontSize: 12,
    fontWeight: '600',
  },
  addPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  addPillText: {
    color: '#0B1220',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    alignItems: 'center',
    gap: 8,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
