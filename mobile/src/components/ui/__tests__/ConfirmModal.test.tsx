import { fireEvent, render, screen } from '@testing-library/react-native';

import { ConfirmModal } from '@/components/ui/ConfirmModal';

describe('ConfirmModal', () => {
  it('dismisses when tapping the backdrop', async () => {
    const onCancel = jest.fn();

    await render(
      <ConfirmModal
        visible
        title="Leave trip?"
        message="Are you sure?"
        confirmLabel="Leave trip"
        cancelLabel="Cancel"
        isDestructive
        onCancel={onCancel}
        onConfirm={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId('confirm-modal-backdrop'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('does not dismiss on backdrop tap while loading', async () => {
    const onCancel = jest.fn();

    await render(
      <ConfirmModal
        visible
        title="Leave trip?"
        message="Are you sure?"
        confirmLabel="Leave trip"
        cancelLabel="Cancel"
        isDestructive
        loading
        onCancel={onCancel}
        onConfirm={jest.fn()}
      />,
    );

    fireEvent.press(screen.getByTestId('confirm-modal-backdrop'));
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('renders an inline error banner when error is provided', async () => {
    await render(
      <ConfirmModal
        visible
        title="Leave trip?"
        message="Are you sure?"
        error="Could not leave this trip."
        onCancel={jest.fn()}
        onConfirm={jest.fn()}
      />,
    );

    expect(screen.getByText('Could not leave this trip.')).toBeOnTheScreen();
  });
});
