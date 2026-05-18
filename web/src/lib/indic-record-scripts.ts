// Short read-along scripts for the Indic reference recording. Each one is
// ~10–15 seconds when spoken at a natural pace, picked for clean phonetic
// coverage. The transcript field auto-fills with whichever script the user
// picks so we always have a correct ref_text for IndicF5.

export type IndicScript = {
  id: string;
  lang: "bn" | "hi";
  langLabel: string;
  body: string;
};

export const INDIC_RECORD_SCRIPTS: IndicScript[] = [
  {
    id: "bn-1",
    lang: "bn",
    langLabel: "বাংলা",
    body: "আমি আজ আমার কণ্ঠস্বরের একটি ছোট নমুনা রেকর্ড করছি। এটি প্রায় দশ সেকেন্ড স্থায়ী হবে।",
  },
  {
    id: "bn-2",
    lang: "bn",
    langLabel: "বাংলা",
    body: "বাংলা ভাষা আমাদের মাতৃভাষা। আমরা এটি ভালোবাসি এবং প্রতিদিন গর্বের সাথে কথা বলি।",
  },
  {
    id: "bn-3",
    lang: "bn",
    langLabel: "বাংলা",
    body: "আজকের আবহাওয়া অনেক সুন্দর। বাইরে হালকা বাতাস বইছে আর আকাশে সূর্যের আলো ঝলমল করছে।",
  },
  {
    id: "bn-4",
    lang: "bn",
    langLabel: "বাংলা",
    body: "এক দুই তিন চার পাঁচ ছয় সাত আট নয় দশ। আমি স্পষ্ট করে কথা বলছি যাতে রেকর্ডিং পরিষ্কার হয়।",
  },
  {
    id: "bn-5",
    lang: "bn",
    langLabel: "বাংলা",
    body: "ছোটবেলায় আমি অনেক বই পড়তাম। বাবা প্রতিদিন রাতে আমাকে নতুন একটি গল্প পড়ে শোনাতেন।",
  },
  {
    id: "bn-6",
    lang: "bn",
    langLabel: "বাংলা",
    body: "চা খেতে খেতে আমি বারান্দায় বসে আছি। পাশের গাছে একটি পাখি মিষ্টি সুরে গান গাইছে।",
  },
  {
    id: "hi-1",
    lang: "hi",
    langLabel: "हिंदी",
    body: "मैं आज अपनी आवाज़ का एक छोटा सा नमूना रिकॉर्ड कर रहा हूँ। यह लगभग दस सेकंड तक चलेगा।",
  },
  {
    id: "hi-2",
    lang: "hi",
    langLabel: "हिंदी",
    body: "नमस्ते, मेरा नाम मसूद है। मुझे संगीत सुनना और किताबें पढ़ना बहुत पसंद है।",
  },
];

export function randomScript(
  langs: Array<"bn" | "hi"> = ["bn"],
  exceptId?: string,
): IndicScript {
  const pool = INDIC_RECORD_SCRIPTS.filter(
    (s) => langs.includes(s.lang) && s.id !== exceptId,
  );
  return pool[Math.floor(Math.random() * pool.length)];
}
