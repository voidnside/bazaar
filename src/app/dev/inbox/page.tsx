import type { Metadata } from 'next';
import { desc } from 'drizzle-orm';
import { db } from '@/db/client';
import { sentEmail } from '@/db/schema';
import { getEmailProvider } from '@/modules/email/provider';
import { notFound } from 'next/navigation';

export const metadata: Metadata = { title: 'Dev inbox · Bazaar' };
export const instant = false;

/** Extracts URLs from an email body so they render as clickable links. */
function withLinks(text: string): { text: string; href: string | null }[] {
  const parts: { text: string; href: string | null }[] = [];
  const pattern = /(https?:\/\/[^\s]+|\/[a-z0-9/_?=&.%-]+)/gi;
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), href: null });
    }
    parts.push({ text: match[0], href: match[0] });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), href: null });
  }
  return parts;
}

/**
 * Local-development inbox: the dev email transport records messages here so
 * verification and password-reset links are clickable without Resend.
 */
export default async function DevInboxPage() {
  if (getEmailProvider().name !== 'dev') notFound();

  const emails = await db
    .select()
    .from(sentEmail)
    .orderBy(desc(sentEmail.createdAt))
    .limit(50);

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <h1 className="text-xl font-semibold">Dev inbox</h1>
      <p className="mb-6 text-sm text-gray-500">
        Last {emails.length} emails from the dev transport (no provider
        configured — set <code>RESEND_API_KEY</code> to send for real).
      </p>

      {emails.length === 0 && (
        <p className="rounded-md border border-dashed border-gray-300 p-6 text-sm text-gray-600">
          No emails yet.
        </p>
      )}

      <ul className="flex flex-col gap-4">
        {emails.map((mail) => (
          <li
            key={mail.id}
            className="rounded-md border border-gray-200 bg-white p-4"
          >
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">{mail.subject}</span>
              <span className="text-xs text-gray-500">
                {mail.recipient} · {new Date(mail.createdAt).toLocaleString()}
              </span>
            </div>
            <div className="mt-2 whitespace-pre-wrap text-sm text-gray-600">
              {withLinks(mail.body).map((part, index) =>
                part.href ? (
                  <a
                    key={index}
                    href={part.href}
                    className="break-all text-blue-600 hover:underline"
                  >
                    {part.text}
                  </a>
                ) : (
                  <span key={index}>{part.text}</span>
                ),
              )}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
