

// سياقُ الحزمة أثناء التحليل: علاقاتُ الأجزاء ورسومُ SmartArt والجزءُ الجاري.
// يُضبَط في extractFromDocx قبل التحليل — لأنّ parseDocument يعمل على XML مفردٍ
// لا يعرف حزمتَه، والمرساةُ تحتاج علاقاتِ جزئها لتحلّ رسمَها.
export const documentPartContext = {
  partRelsRef: new Map() as Map<string, Map<string, string>>,
  diagramsRef: new Map() as Map<string, string>,
  chartsRef: new Map() as Map<string, string>,
  partNameRef: null as string | null,
}

