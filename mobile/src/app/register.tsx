import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AuthLayout } from '@/components/auth/AuthLayout';
import { OAuthButtons } from '@/components/auth/OAuthButtons';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { TextField } from '@/components/ui/TextField';
import { signUpWithEmail } from '@/lib/auth';
import { useTheme } from '@/lib/theme';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

function getEmailError(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter your email address.';
  if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address.';
  return undefined;
}

function getPasswordError(value: string): string | undefined {
  if (!value) return 'Choose a password.';
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return undefined;
}

function getConfirmPasswordError(
  password: string,
  confirmPassword: string,
): string | undefined {
  if (!confirmPassword) return 'Re-enter your password.';
  if (confirmPassword !== password) return 'Passwords do not match.';
  return undefined;
}

export default function RegisterScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmInfo, setConfirmInfo] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const validateEmail = () => {
    setErrors((previous) => ({
      ...previous,
      email: getEmailError(email),
    }));
  };

  const validatePassword = () => {
    setErrors((previous) => ({
      ...previous,
      password: getPasswordError(password),
    }));
  };

  const validateConfirmPassword = () => {
    setErrors((previous) => ({
      ...previous,
      confirmPassword: getConfirmPasswordError(password, confirmPassword),
    }));
  };

  async function handleRegister() {
    const emailError = getEmailError(email);
    const passwordError = getPasswordError(password);
    const confirmError = getConfirmPasswordError(password, confirmPassword);

    if (emailError || passwordError || confirmError) {
      setErrors({
        email: emailError,
        password: passwordError,
        confirmPassword: confirmError,
      });
      return;
    }

    setFormError(null);
    setConfirmInfo(null);
    setSubmitting(true);

    try {
      const result = await signUpWithEmail(email, password);
      if (result.status === 'success') {
        if (router.canDismiss?.()) {
          router.dismissAll?.();
        }
        router.replace('/home');
      } else if (result.status === 'confirm_email') {
        setConfirmInfo(result.message);
      } else {
        setFormError(result.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Become a Roamie."
      subtitle="Create an account and start planning your next adventure with Roamies."
      showBackButton
    >
      {formError && <InlineBanner tone="error" message={formError} />}
      {confirmInfo && (
        <InlineBanner
          tone="info"
          message={confirmInfo}
          actionLabel="Log in"
          onAction={() => router.replace('/login')}
        />
      )}

      <TextField
        label="Email"
        placeholder="roamie@email.com"
        value={email}
        onChangeText={(text) => {
          setEmail(text);
          if (formError) setFormError(null);
          if (errors.email && !getEmailError(text)) {
            setErrors((previous) => ({ ...previous, email: undefined }));
          }
        }}
        onBlur={validateEmail}
        error={errors.email}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        editable={!submitting}
      />
      <TextField
        label="Password"
        placeholder="At least 8 characters"
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          if (formError) setFormError(null);
          if (errors.password && !getPasswordError(text)) {
            setErrors((previous) => ({ ...previous, password: undefined }));
          }
        }}
        onBlur={validatePassword}
        error={errors.password}
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        editable={!submitting}
      />
      <TextField
        label="Confirm password"
        placeholder="Repeat your password"
        value={confirmPassword}
        onChangeText={(text) => {
          setConfirmPassword(text);
          if (formError) setFormError(null);
          if (errors.confirmPassword && !getConfirmPasswordError(password, text)) {
            setErrors((previous) => ({ ...previous, confirmPassword: undefined }));
          }
        }}
        onBlur={validateConfirmPassword}
        error={errors.confirmPassword}
        secure
        autoComplete="new-password"
        textContentType="newPassword"
        editable={!submitting}
      />

      <View style={styles.actions}>
        <PrimaryButton
          label="Create account"
          fullWidth
          marginBottom={12}
          loading={submitting}
          onPress={handleRegister}
        />

        <OAuthButtons variant="outline" />
      </View>

      <Pressable
        onPress={() => router.replace('/login')}
        style={styles.footer}
        accessibilityRole="button"
        accessibilityLabel="Go to login"
      >
        <Text style={[styles.footerText, { color: theme.textMuted }]}>
          Already have an account?{' '}
          <Text style={{ color: theme.accentText, fontWeight: '700' }}>Log in</Text>
        </Text>
      </Pressable>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  actions: {
    marginTop: 8,
  },
  footer: {
    marginTop: 28,
    alignItems: 'center',
  },
  footerText: {
    fontSize: 15,
  },
});
