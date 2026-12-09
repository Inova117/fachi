/**
 * Configuración pública de marca y soporte.
 */
export const BRAND_WATERMARK =
  process.env.NEXT_PUBLIC_BRAND_WATERMARK?.trim() || "fachi.app · autopsia de chats";

export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || "soporte@fachi.app";
