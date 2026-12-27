

// ---------- فتح الأرشيف
/** يفك أول 32 بايت من خط OOXML المضمّن وفق مفتاح GUID في w:fontKey. */
export function deobfuscateEmbeddedFont(data: Uint8Array, fontKey: string): Uint8Array {
  const hex = fontKey.replace(/[^0-9A-Fa-f]/g, "");
  if (hex.length !== 32 || data.length < 32) return data;
  const key = Uint8Array.from(hex.match(/../g)!.map(part => Number.parseInt(part, 16))).reverse();
  const out = data.slice();
  for (let i = 0; i < 32; i++) out[i] = out[i]! ^ key[i % 16]!;
  return out;
}

