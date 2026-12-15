import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';

import { AuthLayout } from '@/components/auth/AuthLayout';
import { OAuthButtons } from '@/components/auth/OAuthButtons';
import { InlineBanner } from '@/components/ui/InlineBanner';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { TextField } from '@/components/ui/TextField';
import { signInWithEmail } from '@/lib/auth';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getEmailError(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter your email address.';
  if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email address.';
  return undefined;
}

export default function LoginScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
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
      password: password ? undefined : 'Enter your password.',
    }));
  };

  async function handleLogin() {
    const emailError = getEmailError(email);
    const passwordError = password ? undefined : 'Enter your password.';

    if (emailError || passwordError) {
      setErrors({ email: emailError, password: passwordError });
      return;
    }

    setFormError(null);
    setSubmitting(true);

    try {
      const result = await signInWithEmail(email, password);
      if (result.status === 'success') {
        if (router.canDismiss?.()) {
          router.dismissAll?.();
        }
        router.replace('/home');
      } else {
        setFormError(result.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Welcome back, Roamie."
      subtitle="Log in to continue planning with your group."
      showBackButton
    >
      {formError && <InlineBanner tone="error" message={formError} />}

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
        placeholder="Your password"
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          if (formError) setFormError(null);
          if (text) setErrors((previous) => ({ ...previous, password: undefined }));
        }}
        onBlur={validatePassword}
        error={errors.password}
        secure
        autoComplete="current-password"
        textContentType="password"
        editable={!submitting}
      />

      <View style={styles.actions}>
        <PrimaryButton
          label="Log in"
          fullWidth
          loading={submitting}
          onPress={handleLogin}
        />

        <OAuthButtons variant="outline" />

        <PrimaryButton
          label="Create an account"
          icon="person-add-outline"
          variant="outline"
          fullWidth
          disabled={submitting}
          onPress={() => router.push('/register')}
        />
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  actions: {
    marginTop: 8,
    gap: 12,
  },
});
