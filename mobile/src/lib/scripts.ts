import type { LanguageCode } from "./languages";

/** Short curated read-along scripts. ~30–60 seconds each so the recording flow
 *  on mobile stays quick (vs. the 5-minute web version). */
export const SCRIPTS: Record<LanguageCode, { title: string; body: string }> = {
  en: {
    title: "Rainbow (short)",
    body:
      "When sunlight strikes raindrops in the air, they act as a prism and form a rainbow. " +
      "The rainbow is a division of white light into many beautiful colors. " +
      "These take the shape of a long round arch with its path high above and its two ends apparently beyond the horizon. " +
      "There is, according to legend, a boiling pot of gold at one end. People look, but no one ever finds it.",
  },
  es: {
    title: "Arcoíris (corto)",
    body:
      "Cuando la luz del sol atraviesa las gotas de lluvia, estas actúan como un prisma y forman un arcoíris. " +
      "El arcoíris es una división de la luz blanca en muchos colores hermosos. " +
      "Toman la forma de un largo arco redondo, con su camino muy alto y sus dos extremos aparentemente más allá del horizonte. " +
      "Según la leyenda, hay una olla de oro en un extremo, pero nadie la encuentra jamás.",
  },
  ru: {
    title: "Радуга (коротко)",
    body:
      "Когда солнечный свет падает на капли дождя в воздухе, они действуют как призма и образуют радугу. " +
      "Радуга — это разделение белого света на множество красивых цветов. " +
      "Они принимают форму длинной круглой арки, путь которой высок, а два конца, по-видимому, находятся за горизонтом. " +
      "Согласно легенде, на одном конце находится горшок с золотом, но никто его никогда не находит.",
  },
  hi: {
    title: "इंद्रधनुष (लघु)",
    body:
      "जब सूर्य की रोशनी हवा में बारिश की बूंदों से टकराती है, तो वे एक प्रिज्म की तरह काम करती हैं और एक इंद्रधनुष बनाती हैं। " +
      "इंद्रधनुष सफेद प्रकाश का कई सुंदर रंगों में विभाजन है। " +
      "ये एक लंबे गोल मेहराब का आकार लेते हैं, जिसका मार्ग ऊंचा होता है। " +
      "किंवदंती के अनुसार, एक छोर पर सोने का बर्तन होता है, लेकिन कोई इसे कभी नहीं पाता।",
  },
  ar: {
    title: "قوس قزح (مختصر)",
    body:
      "عندما يضرب ضوء الشمس قطرات المطر في الهواء، تعمل كمنشور وتشكل قوس قزح. " +
      "قوس قزح هو تقسيم للضوء الأبيض إلى ألوان جميلة. " +
      "تأخذ هذه الألوان شكل قوس طويل مستدير يمتد عاليًا في السماء. " +
      "وفقًا للأسطورة، يوجد إناء من الذهب في أحد طرفيه، لكن لا أحد يجده أبدًا.",
  },
  bn: {
    title: "রংধনু (সংক্ষিপ্ত)",
    body:
      "যখন সূর্যের আলো বাতাসে বৃষ্টির ফোঁটায় আঘাত করে, তখন তারা একটি প্রিজমের মতো কাজ করে এবং একটি রংধনু তৈরি করে। " +
      "রংধনু হল সাদা আলোর অনেকগুলি সুন্দর রঙে বিভাজন। " +
      "এগুলি একটি দীর্ঘ গোলাকার খিলানের আকার নেয়, যার পথ অনেক উঁচুতে। " +
      "কিংবদন্তি অনুসারে, এক প্রান্তে একটি সোনার পাত্র রয়েছে, কিন্তু কেউ কখনও এটি খুঁজে পায় না।",
  },
};
