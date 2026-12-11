
type EmailRecipient = {
  address: string;
  name?: string | null;
};

type EmailAttachment = {
  name: string;
  contentType: string;
  content: Buffer | Uint8Array | string;
};

type SendDomainEmailOptions = {
  to: EmailRecipient | EmailRecipient[];
  subject: string;
  html: string;
  replyTo?: EmailRecipient[];
  attachments?: EmailAttachment[];
};

const escapeHtml = (value: unknown) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

export { escapeHtml };

export async function sendDomainEmail(options: SendDomainEmailOptions): Promise<{sent:boolean;senderEmail:string}> {
  // Fail closed until the durable sandbox outbox is available.
  // Never send, log or persist message bodies, reset tokens or attachments here.
  void options;
  throw new Error("DevKC external email delivery is disabled pending sandbox outbox configuration.");
}
