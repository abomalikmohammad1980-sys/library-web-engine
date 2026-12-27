

/** ‏compatibilityMode من settings.xml — مفتاح خوارزمية التسويغ الذكي
 *  (القاعدة 16: الانكماش لـ≥15 فقط؛ تنبؤ تأكد على كتاب compat=11).
 *  الغياب = وثيقة ما قبل 2010 ⇒ ‏11. */
export function compatibilityMode(settingsXml: string | null): number {
  if (!settingsXml) return 11;
  const m = settingsXml.match(
    /w:name="compatibilityMode"[^>]*w:val="(\d+)"|w:val="(\d+)"[^>]*w:name="compatibilityMode"/);
  return m ? Number(m[1] ?? m[2]) : 11;
}

/** ‏w:defaultTabStop من settings.xml (ECMA-376 §17.15.1.25) — فاصل التوقفات
 *  التلقائية مقيسًا من هامش النص؛ الافتراضي 720 twips. مدخل قاعدة تاب
 *  الترقيم (نص السطر الأول بعد علامة أعرض من التعليق). */
export function defaultTabStop(settingsXml: string | null): number {
  if (!settingsXml) return 720;
  const m = settingsXml.match(/w:defaultTabStop[^>]*w:val="(\d+)"/);
  return m ? Number(m[1]) : 720;
}

