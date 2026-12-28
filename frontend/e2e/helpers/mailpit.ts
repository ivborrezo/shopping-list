import { expect } from '@playwright/test';

const MAILPIT_API = 'http://127.0.0.1:8025/api/v1';

interface MailpitAddress {
  Address?: string;
}

interface MailpitMessageSummary {
  ID?: string;
  To?: MailpitAddress[] | null;
}

interface MailpitMessagesResponse {
  messages?: MailpitMessageSummary[];
}

interface MailpitMessageDetail {
  Text?: string;
  HTML?: string;
}

function extractActionLink(message: MailpitMessageDetail): string | null {
  const bodies = [message.Text ?? '', message.HTML ?? ''];
  for (const body of bodies) {
    const normalized = body.replace(/&amp;/g, '&');
    const match = normalized.match(/https?:\/\/localhost:8083\/realms\/[^\s"'<>]+/);
    if (match) {
      return match[0];
    }
  }
  return null;
}

export async function clearMailpit(): Promise<void> {
  const response = await fetch(`${MAILPIT_API}/messages`, { method: 'DELETE' });
  if (!response.ok) {
    throw new Error(`No se pudo vaciar Mailpit: ${response.status}`);
  }
}

export async function waitForRecoveryLink(email: string): Promise<string> {
  let link = '';
  await expect
    .poll(
      async () => {
        const response = await fetch(`${MAILPIT_API}/messages`);
        if (!response.ok) {
          return '';
        }
        const data = (await response.json()) as MailpitMessagesResponse;
        const message = (data.messages ?? []).find((item) =>
          (item.To ?? []).some(
            (recipient) => recipient.Address?.toLowerCase() === email.toLowerCase(),
          ),
        );
        if (!message?.ID) {
          link = '';
          return '';
        }
        const detailResponse = await fetch(
          `${MAILPIT_API}/message/${encodeURIComponent(message.ID)}`,
        );
        if (!detailResponse.ok) {
          return '';
        }
        const detail = (await detailResponse.json()) as MailpitMessageDetail;
        link = extractActionLink(detail) ?? '';
        return link;
      },
      { timeout: 15_000, intervals: [250, 500, 1000] },
    )
    .not.toBe('');
  return link;
}
