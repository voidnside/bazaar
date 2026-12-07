'use client';

import { useActionState } from 'react';
import {
  changePasswordAction,
  type AuthFormState,
} from '@/modules/identity/actions';
import {
  renameAccountAction,
  type SettingsFormState,
} from '@/modules/merchant-accounts/actions';

function Errors({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p className="text-sm text-red-600" role="alert">
      {errors[0]}
    </p>
  );
}

function Message({ message, success }: { message?: string; success?: boolean }) {
  if (!message) return null;
  return (
    <p
      className={`text-sm ${success ? 'text-green-600' : 'text-red-600'}`}
      role={success ? 'status' : 'alert'}
    >
      {message}
    </p>
  );
}

export function RenameAccountForm({ currentName }: { currentName: string }) {
  const [state, action, pending] = useActionState<
    SettingsFormState,
    FormData
  >(renameAccountAction, null);

  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="account-name" className="text-sm font-medium">
          Merchant account name
        </label>
        <input
          id="account-name"
          name="name"
          type="text"
          required
          defaultValue={currentName}
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.name} />
      </div>
      <Message message={state?.message} success={state?.success} />
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
      >
        {pending ? 'Saving…' : 'Save name'}
      </button>
    </form>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    changePasswordAction,
    null,
  );

  return (
    <form action={action} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="current-password" className="text-sm font-medium">
          Current password
        </label>
        <input
          id="current-password"
          name="currentPassword"
          type="password"
          required
          autoComplete="current-password"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.currentPassword} />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="new-password" className="text-sm font-medium">
          New password
        </label>
        <input
          id="new-password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className="rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        <Errors errors={state?.errors?.password} />
        <p className="text-xs text-gray-500">At least 8 characters.</p>
      </div>

      <Message message={state?.message} success={state?.success} />
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
      >
        {pending ? 'Updating…' : 'Change password'}
      </button>
    </form>
  );
}
