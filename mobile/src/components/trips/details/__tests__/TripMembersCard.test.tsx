import { fireEvent, render, screen } from '@testing-library/react-native';

import { TripMembersCard } from '@/components/trips/details/TripMembersCard';
import type { TripMember } from '@/types/trip';

const CREATOR: TripMember = {
  id: 'creator-id',
  name: 'Ada Creator',
  username: 'ada',
  initials: 'AC',
  role: 'admin',
  finishedVoting: true,
};

const PROMOTED_ADMIN: TripMember = {
  id: 'admin-id',
  name: 'Mia Admin',
  username: 'mia',
  initials: 'MA',
  role: 'admin',
  finishedVoting: false,
};

const REGULAR_MEMBER: TripMember = {
  id: 'member-id',
  name: 'Jonas Member',
  username: 'jonas',
  initials: 'JM',
  role: 'member',
  finishedVoting: false,
};

const MEMBERS = [CREATOR, PROMOTED_ADMIN, REGULAR_MEMBER];

describe('TripMembersCard', () => {
  it('hides Add and QR buttons and disables row presses for regular members', async () => {
    const onScanInvite = jest.fn();
    const onAddByUsername = jest.fn();
    const onSelectMember = jest.fn();

    await render(
      <TripMembersCard
        members={MEMBERS}
        adminId={CREATOR.id}
        isAdmin={false}
        isCreator={false}
        currentUserId={REGULAR_MEMBER.id}
        onScanInvite={onScanInvite}
        onAddByUsername={onAddByUsername}
        onSelectMember={onSelectMember}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Add member by username' })).not.toBeOnTheScreen();
    expect(
      screen.queryByRole('button', { name: 'Scan Roamie QR code to add a member' }),
    ).not.toBeOnTheScreen();
    expect(screen.getByText('Creator')).toBeOnTheScreen();
    expect(screen.getByText('Admin')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /Manage / })).not.toBeOnTheScreen();
  });

  it('lets promoted admins manage regular members but not the creator or other admins', async () => {
    const onScanInvite = jest.fn();
    const onAddByUsername = jest.fn();
    const onSelectMember = jest.fn();

    await render(
      <TripMembersCard
        members={MEMBERS}
        adminId={CREATOR.id}
        isAdmin
        isCreator={false}
        currentUserId={PROMOTED_ADMIN.id}
        onScanInvite={onScanInvite}
        onAddByUsername={onAddByUsername}
        onSelectMember={onSelectMember}
      />,
    );

    expect(screen.getByRole('button', { name: 'Add member by username' })).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'Scan Roamie QR code to add a member' }),
    ).toBeOnTheScreen();

    expect(screen.queryByRole('button', { name: 'Manage Ada Creator' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Manage Mia Admin' })).not.toBeOnTheScreen();

    fireEvent.press(screen.getByRole('button', { name: 'Manage Jonas Member' }));
    expect(onSelectMember).toHaveBeenCalledWith(REGULAR_MEMBER);
  });

  it('lets the creator manage both promoted admins and regular members (not themselves)', async () => {
    const onSelectMember = jest.fn();

    await render(
      <TripMembersCard
        members={MEMBERS}
        adminId={CREATOR.id}
        isAdmin
        isCreator
        currentUserId={CREATOR.id}
        onScanInvite={jest.fn()}
        onAddByUsername={jest.fn()}
        onSelectMember={onSelectMember}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Manage Ada Creator' })).not.toBeOnTheScreen();

    fireEvent.press(screen.getByRole('button', { name: 'Manage Mia Admin' }));
    expect(onSelectMember).toHaveBeenCalledWith(PROMOTED_ADMIN);

    fireEvent.press(screen.getByRole('button', { name: 'Manage Jonas Member' }));
    expect(onSelectMember).toHaveBeenCalledWith(REGULAR_MEMBER);
  });
});
