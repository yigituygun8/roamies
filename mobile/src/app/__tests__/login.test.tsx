import { act, fireEvent, render, screen, userEvent } from '@testing-library/react-native';
import { useRouter } from 'expo-router';

import LoginScreen from '@/app/login';

describe('LoginScreen', () => {
  const mockReplace = jest.fn();
  const mockPush = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({
      replace: mockReplace,
      push: mockPush,
      back: jest.fn(),
    });
  });

  it('shows validation errors on blur when fields are empty and clears them when filled', async () => {
    const user = userEvent.setup();

    await render(<LoginScreen />);

    const emailInput = screen.getByLabelText('Email');
    const passwordInput = screen.getByLabelText('Password');

    await act(async () => {
      fireEvent(emailInput, 'blur');
      fireEvent(passwordInput, 'blur');
    });

    expect(screen.getByText('Enter your email address.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your password.')).toBeOnTheScreen();

    await user.type(emailInput, 'roamie@email.com');
    await user.type(passwordInput, 'password123');

    expect(screen.queryByText('Enter your email address.')).not.toBeOnTheScreen();
    expect(screen.queryByText('Enter your password.')).not.toBeOnTheScreen();
  });

  it('navigates to /home on Log in and /register on Create an account', async () => {
    const user = userEvent.setup();

    await render(<LoginScreen />);

    await user.press(screen.getByLabelText('Log in'));
    expect(mockReplace).toHaveBeenCalledWith('/home');

    await user.press(screen.getByLabelText('Create an account'));
    expect(mockPush).toHaveBeenCalledWith('/register');
  });
});
