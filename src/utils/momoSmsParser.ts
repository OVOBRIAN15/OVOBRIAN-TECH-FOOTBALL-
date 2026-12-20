export interface ParsedMomoSms {
  transactionId: string;
  amountUgx: number | null;
  phone: string;
  network: 'mtn' | 'airtel' | null;
}

/**
 * Extracts Transaction ID, amount (UGX), phone number, and likely network
 * from pasted MTN MoMo Uganda or Airtel Money confirmation SMS messages.
 */
export function parseUgandaMomoSms(rawText: string): ParsedMomoSms {
  const text = String(rawText || '').trim();
  if (!text) {
    return { transactionId: '', amountUgx: null, phone: '', network: null };
  }

  // Detect network
  let network: 'mtn' | 'airtel' | null = null;
  if (/\bairtel\b/i.test(text) || /\bTID\b/i.test(text)) {
    network = 'airtel';
  } else if (/\bmtn\b|\bmomo\b|\bFinancial Transaction Id\b|\bTrans ID\b/i.test(text)) {
    network = 'mtn';
  }

  // Extract Transaction ID (MTN: Financial Transaction Id: 12345678901 | ID: 12345 | Airtel: TID: 12345678901 | Trans ID: ...)
  let transactionId = '';
  const txPatterns = [
    /(?:Financial\s+Transaction\s+Id|Transaction\s+ID|Trans\s*ID|Txn\s*ID|TID|Ref(?:erence)?\s*(?:No|ID|#)?)[\s:#\-]*([A-Z0-9]{6,24})/i,
    /\bID[\s:#\-]+([A-Z0-9]{6,24})/i,
  ];
  for (const pat of txPatterns) {
    const m = pat.exec(text);
    if (m?.[1]) {
      transactionId = m[1].trim().toUpperCase().slice(0, 64);
      break;
    }
  }

  // Extract Amount (UGX 10,000 / 10000 UGX / Ush 10,000)
  let amountUgx: number | null = null;
  const amtPatterns = [
    /(?:UGX|Ush|UShs?)\.?\s*([\d,]+(?:\.\d{1,2})?)/i,
    /([\d,]+(?:\.\d{1,2})?)\s*(?:UGX|Ush)/i,
  ];
  for (const pat of amtPatterns) {
    const m = pat.exec(text);
    if (m?.[1]) {
      const num = Math.round(parseFloat(m[1].replace(/,/g, '')));
      if (Number.isFinite(num) && num >= 500 && num <= 50_000_000) {
        amountUgx = num;
        break;
      }
    }
  }

  // Extract Ugandan phone number (2567xxxxxxxx or 07xxxxxxxx)
  let phone = '';
  const phoneMatch = /(?:\+?256|0)(7[0-9]{8})\b/.exec(text);
  if (phoneMatch?.[1]) {
    phone = `0${phoneMatch[1]}`;
    if (!network) {
      const prefix = phoneMatch[1].slice(0, 2);
      if (prefix === '77' || prefix === '78' || prefix === '76') network = 'mtn';
      if (prefix === '75' || prefix === '70' || prefix === '74') network = 'airtel';
    }
  }

  return { transactionId, amountUgx, phone, network };
}
