import crypto from 'crypto';

export interface WhatsAppOtpResult {
  delivered: boolean;
  previewOtp?: string;
  detail: string;
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
    process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() &&
    process.env.WHATSAPP_TEMPLATE_NAME?.trim() &&
    process.env.WHATSAPP_GRAPH_API_VERSION?.trim()
  );
}

export async function sendWhatsAppOtp(recipient: string, code: string): Promise<WhatsAppOtpResult> {
  const testPreviewAllowed =
    process.env.NODE_ENV !== 'production' &&
    process.env.BARHAMTOSH_ALLOW_PREVIEW_OTP === 'true';

  if (!isWhatsAppConfigured()) {
    return testPreviewAllowed
      ? { delivered: true, previewOtp: code, detail: 'Test-only OTP preview; WhatsApp is not configured' }
      : { delivered: false, detail: 'WhatsApp Cloud API credentials or approved template are missing' };
  }

  const configuredSender = (process.env.WHATSAPP_BUSINESS_NUMBER || '01551081494').replace(/\\D/g, '');
  if (configuredSender !== '01551081494' && configuredSender !== '201551081494') {
    return { delivered: false, detail: 'Configured WhatsApp sender does not match the approved BARHAMTOSH sender number' };
  }

  const version = process.env.WHATSAPP_GRAPH_API_VERSION!.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID!.trim();
  const url = `https://graph.facebook.com/${version}/${phoneNumberId}/messages`;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN!.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient.replace(/^\\+/, ''),
        type: 'template',
        template: {
          name: process.env.WHATSAPP_TEMPLATE_NAME!.trim(),
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || 'ar' },
          components: [{
            type: 'body',
            parameters: [{ type: 'text', text: code }],
          }],
        },
      }),
      signal: AbortSignal.timeout(12000),
    });
    const payload = await response.json().catch(() => ({})) as { error?: { message?: string } };
    if (!response.ok) {
      return { delivered: false, detail: payload.error?.message || `WhatsApp API HTTP ${response.status}` };
    }
    return { delivered: true, detail: 'WhatsApp template accepted by Meta' };
  } catch (error) {
    return { delivered: false, detail: error instanceof Error ? error.message : 'WhatsApp delivery failed' };
  }
}

export function createOtpCode(): string {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}
