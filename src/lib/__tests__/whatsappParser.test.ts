import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { extractChatText, parseWhatsAppText, ChatParseError } from "@/lib/whatsappParser";

const at = (y: number, mo: number, d: number, h: number, mi: number, s = 0) =>
  new Date(y, mo - 1, d, h, mi, s).getTime();

describe("formato iOS", () => {
  it("lee español 12h con espacios invisibles y segundos", () => {
    const raw =
      "‎[9/12/26, 11:04:21 p. m.] Carla: hola\n" +
      "[9/12/26, 11:05:02 p. m.] Diego Pérez: qué tal\n" +
      "[10/12/26, 12:00:09 a. m.] Carla: ya es medianoche";
    const chat = parseWhatsAppText(raw);
    expect(chat.format).toBe("ios");
    expect(chat.messages).toHaveLength(3);
    expect(chat.messages[0]).toMatchObject({ author: "Carla", text: "hola", ts: at(2026, 12, 9, 23, 4, 21) });
    expect(chat.messages[1].author).toBe("Diego Pérez");
    expect(chat.messages[2].ts).toBe(at(2026, 12, 10, 0, 0, 9));
  });

  it("lee 24h con año de 4 dígitos", () => {
    const chat = parseWhatsAppText("[09/12/2026, 22:45:12] Ana: listo\n[13/12/2026, 08:01:00] Luis: ok");
    expect(chat.dateOrder).toBe("DMY");
    expect(chat.messages[0].ts).toBe(at(2026, 12, 9, 22, 45, 12));
    expect(chat.messages[1].ts).toBe(at(2026, 12, 13, 8, 1, 0));
  });

  it("lee inglés con AM/PM y mes primero", () => {
    const chat = parseWhatsAppText("[12/25/26, 9:15:00 PM] Sam: merry xmas\n[12/26/26, 10:02:11 AM] Alex: haha thanks");
    expect(chat.dateOrder).toBe("MDY");
    expect(chat.messages[0].ts).toBe(at(2026, 12, 25, 21, 15, 0));
  });
});

describe("formato Android", () => {
  it("lee español 12h con guion", () => {
    const raw =
      "9/12/2026, 11:04 p. m. - Carla: hola\n" + "9/12/2026, 11:06 p. m. - Diego: qué haces\n" + "10/12/2026, 9:30 a. m. - Carla: nada";
    const chat = parseWhatsAppText(raw);
    expect(chat.format).toBe("android");
    expect(chat.messages.map((m) => m.ts)).toEqual([
      at(2026, 12, 9, 23, 4),
      at(2026, 12, 9, 23, 6),
      at(2026, 12, 10, 9, 30),
    ]);
  });

  it("lee 24h sin coma, año corto y separadores con punto o guion", () => {
    const chat = parseWhatsAppText("9/12/26 22:45 - Ana: uno\n13.12.26, 07:05 - Luis: dos\n14-12-2026 18:30 - Ana: tres");
    expect(chat.messages).toHaveLength(3);
    expect(chat.messages[0].ts).toBe(at(2026, 12, 9, 22, 45));
    expect(chat.messages[2].ts).toBe(at(2026, 12, 14, 18, 30));
  });

  it("acepta AM/PM y a.m./p.m. en todas sus variantes", () => {
    const raw = ["9/12/26, 1:00 PM - A: a", "9/12/26, 1:01 pm - B: b", "9/12/26, 1:02 p.m. - A: c", "9/12/26, 1:03 p. m. - B: d", "9/12/26, 12:04 AM - A: e"].join("\n");
    const hours = parseWhatsAppText(raw).messages.map((m) => new Date(m.ts).getHours());
    expect(hours).toEqual([13, 13, 13, 13, 0]);
  });
});

describe("contenido", () => {
  it("une mensajes multilínea, aunque una línea empiece con una fecha", () => {
    const chat = parseWhatsAppText("9/12/26, 10:00 - Ana: línea uno\nlínea dos\n10/12/26 fue un gran día\n9/12/26, 10:01 - Luis: ok");
    expect(chat.messages).toHaveLength(2);
    expect(chat.messages[0].text).toBe("línea uno\nlínea dos\n10/12/26 fue un gran día");
  });

  it("descarta avisos del sistema, con y sin autor", () => {
    const raw = [
      "9/12/26, 10:00 - Los mensajes y las llamadas están cifrados de extremo a extremo. Toca para más información.",
      "[9/12/26, 10:00:01] Ana: ‎Messages and calls are end-to-end encrypted.",
      "9/12/26, 10:01 - Ana cambió el asunto a: “Viaje”",
      "9/12/26, 10:02 - Luis: tu código de seguridad con Ana cambió",
      "9/12/26, 10:03 - Ana: hola",
    ].join("\n");
    const chat = parseWhatsAppText(raw);
    expect(chat.messages).toHaveLength(1);
    expect(chat.systemMessages).toBe(4);
  });

  it("cuenta eliminados, multimedia, audios y stickers sin tratarlos como texto", () => {
    const raw = [
      "9/12/26, 10:00 - Ana: <Multimedia omitido>",
      "9/12/26, 10:01 - Luis: Este mensaje fue eliminado",
      "9/12/26, 10:02 - Ana: Eliminaste este mensaje",
      "[9/12/26, 10:03:00] Luis: ‎audio omitido",
      "[9/12/26, 10:04:00] Ana: ‎sticker omitido",
      "9/12/26, 10:05 - Luis: This message was deleted",
      "9/12/26, 10:06 - Ana: ya lo vi <Se editó este mensaje>",
    ].join("\n");
    const m = parseWhatsAppText(raw).messages;
    expect(m.map((x) => x.kind)).toEqual(["media", "deleted", "deleted", "audio", "sticker", "deleted", "text"]);
    expect(m[1].words).toBe(0);
    expect(m[6]).toMatchObject({ text: "ya lo vi", edited: true });
  });

  it("ordena participantes por cantidad de mensajes", () => {
    const chat = parseWhatsAppText("9/12/26, 10:00 - Ana: a\n9/12/26, 10:01 - Luis: b\n9/12/26, 10:02 - Luis: c");
    expect(chat.participants).toEqual([
      { name: "Luis", count: 2 },
      { name: "Ana", count: 1 },
    ]);
  });

  it("rechaza un archivo que no es un chat", () => {
    expect(() => parseWhatsAppText("lista de compras\nleche\npan")).toThrow(ChatParseError);
    expect(() => parseWhatsAppText("   ")).toThrow(/vacío/);
  });
});

describe(".zip", () => {
  it("extrae _chat.txt de un zip de iOS aunque haya otros archivos", async () => {
    const zip = new JSZip();
    zip.file("notas.txt", "esto no es el chat");
    zip.file("_chat.txt", "[9/12/26, 11:04:21 p. m.] Carla: desde el zip\n[9/12/26, 11:05:00 p. m.] Diego: llegó");
    zip.file("IMG-001.jpg", new Uint8Array([1, 2, 3]));
    const bytes = await zip.generateAsync({ type: "uint8array" });
    const chat = parseWhatsAppText(await extractChatText(bytes, "WhatsApp Chat - Diego.zip"));
    expect(chat.messages).toHaveLength(2);
    expect(chat.messages[0].text).toBe("desde el zip");
  });

  it("extrae el .txt de un zip de Android", async () => {
    const zip = new JSZip();
    zip.file("Chat de WhatsApp con Diego.txt", "9/12/2026, 11:04 p. m. - Carla: hola\n9/12/2026, 11:05 p. m. - Diego: hey");
    const buf = await zip.generateAsync({ type: "arraybuffer" });
    const chat = parseWhatsAppText(await extractChatText(buf, "chat.zip"));
    expect(chat.format).toBe("android");
    expect(chat.messages).toHaveLength(2);
  });

  it("avisa si el zip no trae ningún .txt", async () => {
    const zip = new JSZip();
    zip.file("foto.jpg", new Uint8Array([1]));
    const bytes = await zip.generateAsync({ type: "uint8array" });
    await expect(extractChatText(bytes, "x.zip")).rejects.toMatchObject({ code: "NO_TXT_IN_ZIP" });
  });
});
