import type { LanguageCode } from "./languages";

type SeedScript = {
  language: LanguageCode;
  title: string;
  body: string;
  estDurationS: number;
};

export const SEED_SCRIPTS: SeedScript[] = [
  {
    language: "en",
    title: "Rainbow Passage",
    body: `When the sunlight strikes raindrops in the air, they act as a prism and form a rainbow. The rainbow is a division of white light into many beautiful colors. These take the shape of a long round arch, with its path high above, and its two ends apparently beyond the horizon. There is, according to legend, a boiling pot of gold at one end. People look, but no one ever finds it. When a man looks for something beyond his reach, his friends say he is looking for the pot of gold at the end of the rainbow. Throughout the centuries people have explained the rainbow in various ways. Some have accepted it as a miracle without physical explanation. To the Hebrews it was a token that there would be no more universal floods. The Greeks used to imagine that it was a sign from the gods to foretell war or heavy rain.

Read this passage at a comfortable, conversational pace. Pause naturally between sentences. Try not to whisper or shout — keep an even, normal voice level. If you stumble on a word, just continue; the model needs your natural rhythm more than perfect diction. Sit close to the microphone but not so close that your breath hits it directly. A quiet room without echo gives the cleanest sample.`,
    estDurationS: 300,
  },
  {
    language: "es",
    title: "Pasaje del arcoíris",
    body: `Cuando la luz del sol atraviesa las gotas de lluvia en el aire, estas actúan como un prisma y forman un arcoíris. El arcoíris es una división de la luz blanca en muchos colores hermosos. Toman la forma de un largo arco redondo, con su camino muy alto y sus dos extremos aparentemente más allá del horizonte. Según la leyenda, hay una olla hirviendo de oro en un extremo. La gente lo busca, pero nadie lo encuentra. Cuando un hombre busca algo fuera de su alcance, sus amigos dicen que está buscando la olla de oro al final del arcoíris.

A lo largo de los siglos, la gente ha explicado el arcoíris de diversas maneras. Algunos lo han aceptado como un milagro sin explicación física. Para los hebreos era una señal de que no habría más inundaciones universales. Los griegos solían imaginar que era una señal de los dioses para predecir la guerra o las lluvias intensas. Para otros pueblos, el arcoíris era un puente entre el cielo y la tierra. Lee este pasaje a un ritmo cómodo y conversacional, haciendo pausas naturales entre frases.`,
    estDurationS: 300,
  },
  {
    language: "ar",
    title: "مقطع قوس قزح",
    body: `عندما يضرب ضوء الشمس قطرات المطر في الهواء، فإنها تعمل كمنشور وتشكل قوس قزح. قوس قزح هو تقسيم للضوء الأبيض إلى ألوان جميلة كثيرة. تأخذ هذه الألوان شكل قوس طويل مستدير، يمتد عاليا في السماء، وطرفاه يبدوان كأنهما خلف الأفق. وفقا للأسطورة، يوجد إناء مغلي من الذهب في أحد طرفيه. ينظر الناس إليه ولكن لا أحد يجده أبدا.

عندما يبحث الإنسان عن شيء بعيد عن متناوله، يقول أصدقاؤه إنه يبحث عن إناء الذهب في نهاية قوس قزح. على مر القرون فسر الناس قوس قزح بطرق مختلفة. قبله البعض على أنه معجزة بدون تفسير مادي. بالنسبة للعبرانيين كان علامة على أنه لن تكون هناك فيضانات عالمية بعد ذلك. كان الإغريق يتخيلون أنه علامة من الآلهة للتنبؤ بالحرب أو المطر الغزير.

اقرأ هذا المقطع بإيقاع مريح ومحادثة. توقف بشكل طبيعي بين الجمل. حافظ على مستوى صوتي ثابت وطبيعي. إذا تعثرت في كلمة، استمر فقط؛ فالنموذج يحتاج إلى إيقاعك الطبيعي أكثر من النطق المثالي.`,
    estDurationS: 300,
  },
  {
    language: "hi",
    title: "इंद्रधनुष का अनुच्छेद",
    body: `जब सूर्य की रोशनी हवा में बारिश की बूंदों से टकराती है, तो वे एक प्रिज्म की तरह काम करती हैं और एक इंद्रधनुष बनाती हैं। इंद्रधनुष सफेद प्रकाश का कई सुंदर रंगों में विभाजन है। ये एक लंबे गोल मेहराब का आकार लेते हैं, जिसका मार्ग ऊंचा होता है, और इसके दोनों सिरे जाहिर तौर पर क्षितिज से परे होते हैं।

किंवदंती के अनुसार, एक छोर पर सोने का उबलता हुआ बर्तन होता है। लोग देखते हैं, लेकिन कोई इसे कभी नहीं पाता। जब कोई व्यक्ति अपनी पहुंच से परे किसी चीज की तलाश करता है, तो उसके दोस्त कहते हैं कि वह इंद्रधनुष के अंत में सोने के बर्तन की तलाश कर रहा है। सदियों से लोगों ने इंद्रधनुष को विभिन्न तरीकों से समझाया है। कुछ ने इसे बिना भौतिक स्पष्टीकरण के एक चमत्कार के रूप में स्वीकार किया है।

इस अनुच्छेद को आरामदायक, बातचीत की गति से पढ़ें। वाक्यों के बीच स्वाभाविक रूप से रुकें। फुसफुसाने या चिल्लाने की कोशिश न करें — सम, सामान्य आवाज स्तर बनाए रखें। यदि आप किसी शब्द पर लड़खड़ाते हैं, तो बस जारी रखें।`,
    estDurationS: 300,
  },
  {
    language: "ru",
    title: "Радужный отрывок",
    body: `Когда солнечный свет падает на капли дождя в воздухе, они действуют как призма и образуют радугу. Радуга — это разделение белого света на множество красивых цветов. Они принимают форму длинной круглой арки, путь которой высок, а два конца, по-видимому, находятся за горизонтом. Согласно легенде, на одном конце находится кипящий горшок с золотом. Люди смотрят, но никто никогда его не находит.

Когда человек ищет что-то недосягаемое, его друзья говорят, что он ищет горшок с золотом на конце радуги. На протяжении веков люди объясняли радугу различными способами. Некоторые принимали её как чудо без физического объяснения. Для евреев это был знак того, что больше не будет всемирных потопов. Греки воображали, что это знак богов, предвещающий войну или сильный дождь.

Прочитайте этот отрывок в удобном, разговорном темпе. Делайте естественные паузы между предложениями. Старайтесь не шептать и не кричать — сохраняйте ровный, нормальный уровень голоса. Если вы запнулись на слове, просто продолжайте; модели нужен ваш естественный ритм больше, чем идеальная дикция.`,
    estDurationS: 300,
  },
  {
    language: "bn",
    title: "রংধনু অনুচ্ছেদ",
    body: `যখন সূর্যের আলো বাতাসে বৃষ্টির ফোঁটায় আঘাত করে, তখন তারা একটি প্রিজমের মতো কাজ করে এবং একটি রংধনু তৈরি করে। রংধনু হল সাদা আলোর অনেকগুলি সুন্দর রঙে বিভাজন। এগুলি একটি দীর্ঘ গোলাকার খিলানের আকার নেয়, যার পথ অনেক উঁচুতে এবং এর দুটি প্রান্ত স্পষ্টতই দিগন্তের ওপারে।

কিংবদন্তি অনুসারে, এক প্রান্তে একটি ফুটন্ত সোনার পাত্র রয়েছে। লোকেরা দেখে, কিন্তু কেউ কখনও এটি খুঁজে পায় না। যখন একজন মানুষ তার নাগালের বাইরে কিছু খোঁজে, তখন তার বন্ধুরা বলে যে সে রংধনুর শেষে সোনার পাত্র খুঁজছে। শতাব্দীর পর শতাব্দী ধরে মানুষ রংধনুকে বিভিন্ন উপায়ে ব্যাখ্যা করেছে। কেউ কেউ এটিকে কোনও ভৌত ব্যাখ্যা ছাড়াই একটি অলৌকিক ঘটনা হিসাবে গ্রহণ করেছে।

এই অনুচ্ছেদটি একটি আরামদায়ক, কথোপকথনের গতিতে পড়ুন। বাক্যের মধ্যে স্বাভাবিকভাবে বিরতি দিন। ফিসফিস করার বা চিৎকার করার চেষ্টা করবেন না — একটি সমান, স্বাভাবিক কণ্ঠস্বরের স্তর বজায় রাখুন।`,
    estDurationS: 300,
  },
];
