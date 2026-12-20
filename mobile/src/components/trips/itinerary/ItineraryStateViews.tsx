import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { useTheme } from '@/lib/theme';

const BUILDING_MESSAGES = [
  'Balancing everyone’s votes…',
  'Optimizing daily walking routes…',
  'Writing your group summary…',
];

type NotReadyProps = {
  onBackToLobby: () => void;
};

export function ItineraryNotReadyView({ onBackToLobby }: NotReadyProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: theme.surfaceSubtle }]}>
        <Ionicons name="people-outline" size={28} color={theme.accentText} />
      </View>
      <Text style={[styles.title, { color: theme.text }]}>
        Waiting for everyone to vote
      </Text>
      <Text style={[styles.copy, { color: theme.textMuted }]}>
        Every Roamie needs to finish swiping before we generate a fair route for the whole group.
      </Text>
      <PrimaryButton
        label="Back to voting lobby"
        variant="accent"
        icon="arrow-back"
        fullWidth
        marginBottom={0}
        onPress={onBackToLobby}
      />
    </View>
  );
}

type IdleProps = {
  isAdmin: boolean;
  isPreview: boolean;
  generating: boolean;
  onGenerate: () => void;
};

export function ItineraryIdleView({
  isAdmin,
  isPreview,
  generating,
  onGenerate,
}: IdleProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={[styles.iconCircle, { backgroundColor: theme.surfaceSubtle }]}>
        <Ionicons name="sparkles-outline" size={28} color={theme.accentText} />
      </View>
      <Text style={[styles.title, { color: theme.text }]}>
        Everyone&apos;s votes are in
      </Text>
      <Text style={[styles.copy, { color: theme.textMuted }]}>
        {isAdmin
          ? 'Ready to combine the group’s votes with least-misery fairness and build a day-by-day walking route.'
          : 'All votes are counted! Waiting for a trip admin to generate your group itinerary. Pull down to check again.'}
      </Text>

      {isPreview ? (
        <View style={[styles.previewNote, { backgroundColor: theme.surfaceSubtle }]}>
          <Ionicons name="information-circle-outline" size={15} color={theme.accentText} />
          <Text style={[styles.previewNoteText, { color: theme.textMuted }]}>
            Preview mode: backend URL is not configured yet, so generation uses your trip&apos;s real places &amp; votes locally.
          </Text>
        </View>
      ) : null}

      {isAdmin ? (
        <PrimaryButton
          label="Generate Itinerary"
          variant="accent"
          icon="sparkles"
          iconPosition="left"
          loading={generating}
          fullWidth
          marginBottom={0}
          onPress={onGenerate}
        />
      ) : null}
    </View>
  );
}

export function ItineraryBuildingView() {
  const theme = useTheme();
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setStepIndex((prev) => (prev + 1) % BUILDING_MESSAGES.length);
    }, 2600);
    return () => clearInterval(interval);
  }, []);

  return (
    <View
      style={[
        styles.card,
        styles.buildingCard,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <RoamiesSpinner size={56} label={BUILDING_MESSAGES[stepIndex]} />
      <Text style={[styles.buildingSub, { color: theme.textMuted }]}>
        This usually takes a few seconds. You can pull down anytime to refresh.
      </Text>
    </View>
  );
}

type ErrorProps = {
  message: string;
  isConflict?: boolean;
  isAdmin?: boolean;
  onRetry: () => void;
  onBackToLobby?: () => void;
};

export function ItineraryErrorView({
  message,
  isConflict = false,
  isAdmin = false,
  onRetry,
  onBackToLobby,
}: ErrorProps) {
  return (
    <View style={styles.errorWrap}>
      <InlineBanner
        tone={isConflict ? 'info' : 'error'}
        message={message}
        actionLabel={isConflict ? undefined : 'Retry'}
        onAction={isConflict ? undefined : onRetry}
      />
      {isConflict && onBackToLobby ? (
        <PrimaryButton
          label="Back to voting lobby"
          variant="outline"
          icon="arrow-back"
          fullWidth
          marginBottom={0}
          onPress={onBackToLobby}
        />
      ) : null}
      {!isConflict && isAdmin ? (
        <PrimaryButton
          label="Try generating again"
          variant="accent"
          icon="refresh"
          fullWidth
          marginBottom={0}
          onPress={onRetry}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 24,
    alignItems: 'center',
    gap: 14,
  },
  buildingCard: {
    paddingVertical: 40,
    gap: 16,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
  copy: {
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 320,
  },
  previewNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: '100%',
  },
  previewNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  buildingSub: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    maxWidth: 260,
  },
  errorWrap: {
    gap: 12,
  },
});
