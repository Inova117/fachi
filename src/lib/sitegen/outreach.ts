// ============================================================================
// Mensajes de WhatsApp para enviar la web de muestra al negocio. PURO.
// Tono: cercano, corto, sin presión. El link va en su propia línea para que
// WhatsApp arme la tarjeta con la foto del negocio.
// ============================================================================
import { displayName, phoneDigits } from './render';

export type WebStatus = 'own' | 'profile' | 'none';

export interface OutreachInput {
  business: string;
  city?: string | null;
  sellerName?: string | null;
  link: string;
  webStatus?: WebStatus | null;
}

function firstName(name: string | null | undefined): string | null {
  const n = String(name ?? '').trim().split(/\s+/)[0];
  return n && n.length >= 2 ? n : null;
}

export function outreachMessage(i: OutreachInput): string {
  const biz = displayName(i.business, i.city ?? '');
  const me = firstName(i.sellerName);
  const hello = `Hola 👋 ¿hablo con ${biz}?${me ? ` Soy ${me}.` : ''}`;
  const why = i.webStatus === 'own'
    ? 'Les preparé una propuesta de página web renovada, con su información de Google, para que vean cómo podría verse:'
    : i.webStatus === 'profile'
      ? 'Vi que hoy los clientes solo los encuentran por redes sociales, así que les armé una página web de muestra con su información de Google:'
      : 'Vi que todavía no tienen página web, así que les armé una de muestra con su información de Google:';
  return `${hello} ${why}\n\n${i.link}\n\n¿Les gustaría tenerla funcionando con su propio dominio? Sin compromiso 🙂`;
}

export function followUpMessage(i: OutreachInput): string {
  const biz = displayName(i.business, i.city ?? '');
  return `Hola 👋 ¿pudieron ver la página que les preparé para ${biz}?\n\n${i.link}\n\nSi quieren le hago cambios (colores, fotos, textos) sin costo antes de decidir.`;
}

/** Link de WhatsApp con el mensaje listo; null si el número no sirve. */
export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  const d = phoneDigits(phone);
  return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : null;
}
