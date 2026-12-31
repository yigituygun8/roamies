import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, useColorScheme } from 'react-native';

import { useTheme } from '@/lib/theme';
import type { FairnessSummary } from '@/types/itinerary';

type Props = {
  explanation: string | null;
  fairnessSummary: FairnessSummary | null;
};

/**
 * Compact clickable trigger for the itinerary explanation and fairness
 * breakdown. Tapping opens a centered modal with the concise summary and
 * per-member satisfaction bars so the main screen stays uncluttered.
 */
export function ItinerarySummaryCard({ explanation, fairnessSummary }: Props) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const [modalVisible, setModalVisible] = useState(false);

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

  const compactSubtitle =
    minPct !== null && beatsMajority
      ? `Fairness ≥${minPct}% · Up from ${majPct}% majority`
      : minPct !== null
        ? `Fairness ≥${minPct}% for every Roamie`
        : 'Route balance & summary';

  const neutralFill = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(22,27,41,0.06)';

  return (
    <>
      <Pressable
        onPress={() => setModalVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Why this route works"
        style={({ pressed }) => [
          styles.triggerBar,
          {
            backgroundColor: theme.surface,
            borderColor: theme.borderSubtle,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <View style={[styles.iconCircle, { backgroundColor: theme.surfaceSubtle }]}>
          <Ionicons name="sparkles" size={15} color={theme.accentText} />
        </View>
        <View style={styles.triggerTextWrap}>
          <Text numberOfLines={1} style={[styles.triggerTitle, { color: theme.text }]}>
            Why this route works
          </Text>
          <Text numberOfLines={1} style={[styles.triggerSub, { color: theme.textMuted }]}>
            {compactSubtitle}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={theme.textMuted} />
      </Pressable>

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.overlay}>
          <Pressable
            style={[StyleSheet.absoluteFill, styles.backdrop]}
            onPress={() => setModalVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close route summary"
            testID="route-summary-backdrop"
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surfaceLight,
                borderColor: theme.borderSubtle,
              },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalHeaderLeft}>
                <View style={[styles.iconCircle, { backgroundColor: theme.surfaceSubtle }]}>
                  <Ionicons name="sparkles" size={15} color={theme.accentText} />
                </View>
                <Text style={[styles.modalTitle, { color: theme.text }]}>
                  Why this route works
                </Text>
              </View>
              <Pressable
                onPress={() => setModalVisible(false)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => [
                  styles.closeBtn,
                  { backgroundColor: neutralFill, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Ionicons name="close" size={17} color={theme.text} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalBody}
            >
              {explanation ? (
                <Text style={[styles.copy, { color: theme.text }]}>{explanation}</Text>
              ) : null}

              {hasBreakdown && fairnessSummary ? (
                <View style={[styles.breakdownWrap, { borderTopColor: theme.borderSubtle }]}>
                  <View style={styles.breakdownHeader}>
                    <Text style={[styles.breakdownTitle, { color: theme.accentText }]}>
                      {minPct !== null
                        ? `Fairness score: ≥${minPct}% for every Roamie`
                        : 'Fairness breakdown'}
                    </Text>
                    {beatsMajority ? (
                      <Text style={[styles.breakdownSub, { color: theme.textMuted }]}>
                        Up from {majPct}% under plain majority voting
                      </Text>
                    ) : null}
                  </View>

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
                </View>
              ) : null}
            </ScrollView>

            <Pressable
              onPress={() => setModalVisible(false)}
              accessibilityRole="button"
              accessibilityLabel="Done"
              style={({ pressed }) => [
                styles.doneButton,
                { backgroundColor: neutralFill, opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Text style={[styles.doneText, { color: theme.text }]}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  triggerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  iconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  triggerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  triggerTitle: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  triggerSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    maxHeight: '78%',
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  modalHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    gap: 14,
  },
  copy: {
    fontSize: 14,
    lineHeight: 21,
  },
  breakdownWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    gap: 12,
  },
  breakdownHeader: {
    gap: 2,
  },
  breakdownTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  breakdownSub: {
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
  doneButton: {
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },
  doneText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
