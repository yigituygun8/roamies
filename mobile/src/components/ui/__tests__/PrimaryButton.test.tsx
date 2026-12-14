import { render, screen, userEvent } from '@testing-library/react-native';

import { PrimaryButton } from '@/components/ui/PrimaryButton';

describe('PrimaryButton', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders label and invokes onPress when pressed', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();

    await render(<PrimaryButton label="Continue" onPress={onPress} />);

    const button = screen.getByRole('button', { name: 'Continue' });
    expect(button).toBeOnTheScreen();
    expect(button).toBeEnabled();

    await user.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('does not invoke onPress when disabled', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();

    await render(<PrimaryButton label="Continue" onPress={onPress} disabled />);

    const button = screen.getByRole('button', { name: 'Continue' });
    expect(button).toBeDisabled();

    await user.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('marks button as busy and disabled when loading', async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();

    await render(<PrimaryButton label="Saving" onPress={onPress} loading />);

    const button = screen.getByRole('button', { name: 'Saving' });
    expect(button).toBeDisabled();
    expect(button).toBeBusy();

    await user.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('uses custom accessibilityLabel when provided', async () => {
    await render(
      <PrimaryButton
        label="Go"
        accessibilityLabel="Start planning trip"
        onPress={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Start planning trip' }),
    ).toBeOnTheScreen();
  });

  it.each(['accent', 'light', 'ghost', 'outline'] as const)(
    'renders %s variant',
    async (variant) => {
      await render(<PrimaryButton label={variant} variant={variant} onPress={jest.fn()} />);
      expect(screen.getByRole('button', { name: variant })).toBeOnTheScreen();
    },
  );
});
