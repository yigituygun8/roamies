import { render, screen, userEvent } from '@testing-library/react-native';

import { TextField } from '@/components/ui/TextField';

describe('TextField', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders label, placeholder, and current value', async () => {
    await render(
      <TextField
        label="Email"
        placeholder="roamie@email.com"
        value="ada@roamies.app"
        onChangeText={jest.fn()}
      />,
    );

    expect(screen.getByText('Email')).toBeOnTheScreen();
    const input = screen.getByLabelText('Email');
    expect(input).toHaveDisplayValue('ada@roamies.app');
    expect(screen.getByPlaceholderText('roamie@email.com')).toBeOnTheScreen();
  });

  it('calls onChangeText when typing and onBlur when leaving the field', async () => {
    const onChangeText = jest.fn();
    const onBlur = jest.fn();
    const user = userEvent.setup();

    await render(
      <TextField
        label="City"
        value=""
        onChangeText={onChangeText}
        onBlur={onBlur}
      />,
    );

    const input = screen.getByLabelText('City');
    await user.type(input, 'Vienna');
    expect(onChangeText).toHaveBeenCalled();
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('toggles password visibility when secure is enabled', async () => {
    const user = userEvent.setup();

    await render(
      <TextField
        label="Password"
        value="secret123"
        onChangeText={jest.fn()}
        secure
      />,
    );

    const input = screen.getByLabelText('Password');
    expect(input).toHaveProp('secureTextEntry', true);

    await user.press(screen.getByRole('button', { name: 'Show password' }));
    expect(input).toHaveProp('secureTextEntry', false);

    await user.press(screen.getByRole('button', { name: 'Hide password' }));
    expect(input).toHaveProp('secureTextEntry', true);
  });

  it('renders an alert message when error is provided', async () => {
    await render(
      <TextField
        label="Email"
        value=""
        onChangeText={jest.fn()}
        error="Enter your email address."
      />,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Enter your email address.');
  });
});
