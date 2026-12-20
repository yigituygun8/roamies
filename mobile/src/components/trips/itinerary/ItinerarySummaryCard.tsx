import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import type { FairnessSummary } from '@/types/itinerary';

type Props = {
  explanation: string | null;
  fairnessSummary: FairnessSummary | null;
};

/**
 * Displays the LLM's plain-language itinerary summary plus an expandable
 * fairness breakdown showing how well every member's likes are represented.
 */
export function ItinerarySummaryCard({ explanation, fairnessSummary }: Props) {
  const theme = useTheme();
  const [expanded, setExpanded] = useState(false);

  if (!explanation && !fairnessSummary) return null;

  const minPct =
    fairnessSummary?.minSatisfaction !== null &&
    fairnessSummary?.minSatisfaction !== undefined
      ? Math.round(fairnessSummary.minSatisfaction * 100)
      : null;
  const majPct =
    fairnessSummary?.majorityMinSatisfaction !== null &&
    fairnessSummary?.majorityMinSatisfaction !== undefined
      ? Math.round(fairnessSummary.majorityMinSatisfaction * 100)
      : null;
  const beatsMajority = minPct !== null && majPct !== null && minPct > majPct;
  const hasBreakdown = Boolean(fairnessSummary && fairnessSummary.memberScores.length > 0);

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.borderSubtle },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.iconCircle, { backgroundColor: theme.surfaceSubtle }]}>
          <Ionicons name="sparkles" size={16} color={theme.accentText} />
        </View>
        <Text style={[styles.title, { color: theme.text }]}>Why this route works</Text>
      </View>

      {explanation ? (
        <Text style={[styles.copy, { color: theme.text }]}>{explanation}</Text>
      ) : null}

      {hasBreakdown && fairnessSummary ? (
        <View style={[styles.breakdownWrap, { borderTopColor: theme.borderSubtle }]}>
          <Pressable
            onPress={() => setExpanded((prev) => !prev)}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel="Toggle fairness breakdown"
            style={({ pressed }) => [styles.toggleRow, { opacity: pressed ? 0.72 : 1 }]}
          >
            <View style={styles.toggleTextWrap}>
              <Text style={[styles.toggleTitle, { color: theme.accentText }]}>
                {minPct !== null
                  ? `Fairness score: ≥${minPct}% for every Roamie`
                  : 'Fairness breakdown'}
              </Text>
              {beatsMajority ? (
                <Text style={[styles.toggleSub, { color: theme.textMuted }]}>
                  Up from {majPct}% under plain majority voting
                </Text>
              ) : null}
            </View>
            <Ionicons
              name={expanded ? 'chevron-up' : 'chevron-down'}
              size={18}
              color={theme.textMuted}
            />
          </Pressable>

          {expanded ? (
            <View style={styles.scoresList}>
              {fairnessSummary.memberScores.map((score) => {
                const ratio =
                  score.likedCount > 0
                    ? Math.min(1, score.includedCount / score.likedCount)
                    : 1;
                const pct = Math.round(ratio * 100);
                return (
                  <View key={score.userId} style={styles.scoreRow}>
                    <View style={styles.scoreTop}>
                      <Text numberOfLines={1} style={[styles.scoreName, { color: theme.text }]}>
                        {score.name}
                      </Text>
                      <Text style={[styles.scoreMeta, { color: theme.textMuted }]}>
                        {score.likedCount === 0
                          ? 'No likes yet'
                          : `${score.includedCount}/${score.likedCount} picks (${pct}%)`}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.track,
                        { backgroundColor: theme.borderSubtle },
                      ]}
                    >
                      <View
                        style={[
                          styles.fill,
                          {
                            backgroundColor: theme.accent,
                            width: `${score.likedCount === 0 ? 0 : Math.max(6, pct)}%`,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  copy: {
    fontSize: 14,
    lineHeight: 21,
  },
  breakdownWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 12,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  toggleTextWrap: {
    flex: 1,
    gap: 2,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  toggleSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  scoresList: {
    gap: 10,
  },
  scoreRow: {
    gap: 5,
  },
  scoreTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  scoreName: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  scoreMeta: {
    fontSize: 12,
    fontWeight: '500',
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
});
