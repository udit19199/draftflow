'use client';

import type { User } from '@draftflow/shared';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/react/menu';

export interface AccountSwitcherProps {
  currentUser: User | null;
  users: User[];
  switching?: boolean;
  onSwitch: (userId: string) => void | Promise<void>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

export function AccountSwitcher({
  currentUser,
  users,
  switching = false,
  onSwitch,
}: AccountSwitcherProps) {
  return (
    <Menu>
      <MenuTrigger
        aria-label="Switch demo account"
        data-testid="account-switcher"
        disabled={switching || !currentUser}
        className="inline-flex items-center gap-2.5 rounded-full border-0 bg-transparent py-1 pl-1.5 pr-3 text-left shadow-none transition-colors hover:bg-[#F1F3F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1A73E8] disabled:opacity-60"
      >
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
          style={{ backgroundColor: currentUser?.avatarColor ?? '#1A73E8' }}
          aria-hidden="true"
        >
          {currentUser ? getInitials(currentUser.name) : '...'}
        </span>
        <span className="hidden min-w-0 flex-col leading-tight sm:flex">
          <span className="truncate text-[13px] font-medium text-[#1F1F1F]">
            {currentUser?.name ?? 'Loading account'}
          </span>
          <span className="truncate text-[11px] text-[#5F6368]">
            {currentUser?.email ?? ''}
          </span>
        </span>
        <svg
          className="h-4 w-4 shrink-0 text-[#5F6368]"
          viewBox="0 0 20 20"
          fill="currentColor"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
            clipRule="evenodd"
          />
        </svg>
      </MenuTrigger>

      <MenuContent className="z-50 min-w-[270px] rounded-xl border border-[#DADCE0] bg-white p-1.5 shadow-lg">
        <div className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wide text-[#5F6368]">
          Demo accounts
        </div>
        {users.map((user) => {
          const isActive = currentUser?.id === user.id;
          return (
            <MenuItem
              key={user.id}
              data-testid={`switch-user-${user.id}`}
              onClick={() => {
                if (!isActive) {
                  void onSwitch(user.id);
                }
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left shadow-none transition-colors hover:bg-[#F1F3F4] focus:bg-[#EDF2FA]"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                style={{ backgroundColor: user.avatarColor }}
                aria-hidden="true"
              >
                {getInitials(user.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-[#1F1F1F]">
                  {user.name}
                </span>
                <span className="block truncate text-[12px] text-[#5F6368]">
                  {user.email}
                </span>
              </span>
              {isActive ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#EDF2FA] px-2 py-0.5 text-[11px] font-medium text-[#1A73E8]">
                  <svg
                    className="h-3.5 w-3.5"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      fillRule="evenodd"
                      d="M16.704 5.29a1 1 0 010 1.414l-7.25 7.25a1 1 0 01-1.414 0l-3.25-3.25a1 1 0 111.414-1.414l2.543 2.543 6.543-6.543a1 1 0 011.414 0z"
                      clipRule="evenodd"
                    />
                  </svg>
                  Active
                </span>
              ) : null}
            </MenuItem>
          );
        })}
      </MenuContent>
    </Menu>
  );
}
