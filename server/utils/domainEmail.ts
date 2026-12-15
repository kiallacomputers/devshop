import { getAdminSupabase } from "~~/server/utils/adminAuth";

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
  creditId?:string;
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
  const config=useRuntimeConfig();
  if(String(config.public.supabaseUrl || process.env.SUPABASE_URL || "").replace(/\/+$/,"")!=="https://jwnpjwgjmufxipttjqdp.supabase.co") throw new Error("DevKC outbox isolation check failed.");
  const subject=String(options.subject||"").toLowerCase();
  const category=/password|reset|mfa|verification|security|authenticat/.test(subject)?"authentication":/invoice/.test(subject)?"invoice":/dispatch|shipping|shipped/.test(subject)?"shipping":/order/.test(subject)?"order":"other";
  const db=getAdminSupabase();
  const row={category,recipient_count:(Array.isArray(options.to)?options.to:[options.to]).filter(r=>r?.address).length,attachment_count:options.attachments?.length||0}
  const {error}=options.creditId
   ? await db.from("devkc_email_outbox").upsert({...row,credit_id:options.creditId},{onConflict:'credit_id',ignoreDuplicates:true})
   : await db.from("devkc_email_outbox").insert(row)
  if(error) throw new Error("DevKC email interception failed.");
  return {sent:true,senderEmail:"sandbox@example.invalid"};
}
