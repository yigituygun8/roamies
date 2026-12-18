import { Modal, StyleSheet, Text, View, Pressable, useColorScheme } from 'react-native';

import { InlineBanner } from '@/components/ui/InlineBanner';
import { RoamiesSpinner } from '@/components/ui/RoamiesSpinner';
import { useTheme } from '@/lib/theme';

export interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  isDestructive?: boolean;
  loading?: boolean;
  error?: string | null;
  onConfirm?: () => void;
  onCancel: () => void;
}

/**
 * Reusable confirmation dialog modal with backdrop blur/darkening and theme awareness.
 * Used for actions like Sign Out, Delete Trip, Leave Trip, Discard Changes, etc.
 */
export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDestructive = false,
  loading = false,
  error = null,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const theme = useTheme();
  const isDark = useColorScheme() === 'dark';
  const neutralFill = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(22,27,41,0.06)';
  const neutralPressed = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(22,27,41,0.11)';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!loading) onCancel();
      }}
    >
      <View style={styles.modalOverlay}>
        <Pressable
          style={[StyleSheet.absoluteFill, styles.backdrop]}
          onPress={onCancel}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Close dialog"
          testID="confirm-modal-backdrop"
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
          <Text style={[styles.modalTitle, { color: theme.text }]}>{title}</Text>
          <Text style={[styles.modalMessage, { color: theme.textMuted }]}>
            {message}
          </Text>

          {error ? (
            <View style={styles.errorWrap}>
              <InlineBanner tone="error" message={error} />
            </View>
          ) : null}

          <View style={styles.modalActions}>
            <Pressable
              style={({ pressed }) => [
                styles.modalButton,
                {
                  backgroundColor: pressed ? neutralPressed : neutralFill,
                  opacity: loading ? 0.6 : 1,
                },
              ]}
              onPress={onCancel}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
            >
              <Text style={[styles.cancelButtonText, { color: theme.text }]}>
                {cancelLabel}
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.modalButton,
                {
                  backgroundColor: isDestructive ? '#E5484D' : theme.accent,
                  opacity: loading ? 0.75 : 1,
                },
              ]}
              onPress={onConfirm}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
            >
              {loading ? (
                <RoamiesSpinner
                  size={18}
                  tone={isDestructive ? 'onPhoto' : 'default'}
                  accessibilityLabel={confirmLabel}
                />
              ) : (
                <Text
                  style={[
                    styles.confirmButtonText,
                    { color: isDestructive ? '#FFFFFF' : '#0B1220' },
                  ]}
                >
                  {confirmLabel}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  backdrop: {
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 24,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center',
  },
  modalMessage: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 24,
  },
  errorWrap: {
    width: '100%',
    marginBottom: 16,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  modalButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  confirmButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
