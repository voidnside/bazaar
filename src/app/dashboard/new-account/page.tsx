import { CreateAccountForm } from '@/components/dashboard-forms';
import { requireUser } from '@/modules/identity/session';

export default async function NewAccountPage() {
  await requireUser();

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Create another merchant account</h1>
      <CreateAccountForm />
    </section>
  );
}
