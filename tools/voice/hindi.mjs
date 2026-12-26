// Every spoken line, in Hindi: [file, speaker, how it is said, text, effect]. Run: node tools/voice/hindi.mjs
const SCARED = 'speaks in a terrified, desperate and breathless voice, shouting for help with a fast pace and a trembling tone. The recording is very clear and close to the microphone, with no background noise.';
const THANKS = 'speaks softly, out of breath and shaking, in a relieved, tearful voice with a slow pace. The recording is very clear and close to the microphone.';
const TELL = 'speaks in a deep, low and slow voice, almost a whisper, with a grave, ominous and haunted tone. The recording is very clear and close to the microphone, with no background noise.';
const WRONG = 'speaks very slowly in a flat, hollow, emotionless whisper, with long pauses. The recording is very clear and close to the microphone.';
const L = [
  ['v-m1', 'Aman', SCARED, 'रुको! लिफ्ट रोको!', 'scream'],
  ['v-m2', 'Rohit', SCARED, 'दरवाज़ा बंद मत करो! प्लीज़!', 'scream'],
  ['v-m3', 'Aman', SCARED, 'मेरे लिए रुको!', 'scream'],
  ['v-f1', 'Divya', SCARED, 'रुको! भगवान के लिए रुको!', 'scream'],
  ['v-f2', 'Rani', SCARED, 'दरवाज़ा खुला रखो!', 'scream'],
  ['v-f3', 'Divya', SCARED, 'हमें यहाँ छोड़ के मत जाओ!', 'scream'],
  ['v-c1', 'Rani', SCARED, 'अंकल, रुको!', 'child'],
  ['v-c2', 'Divya', SCARED, 'प्लीज़ मत जाओ!', 'child'],
  ['v-tm', 'Aman', THANKS, 'शुक्रिया... शुक्रिया।', 'near'],
  ['v-tf', 'Divya', THANKS, 'हे भगवान... शुक्रिया।', 'near'],
  ['v-gift-m', 'Aman', THANKS, 'शुक्रिया... ये लो, ये तुम्हें बचाएगा।', 'near'],
  ['v-gift-f', 'Divya', THANKS, 'शुक्रिया... ये लो, ये तुम्हें बचाएगा।', 'near'],
  ['v-mimic', 'Rohit', WRONG, 'रुको... लिफ्ट... रोको... प्लीज़...', 'wrong'],
];
const STORY = [
  [
    'मुंबई। रात के ग्यारह बजकर बावन मिनट। तीन दिन से बारिश रुकी नहीं है।',
    'तुम राघव हो, सागर दर्शन के रात वाले लिफ्टमैन। पचास मंज़िलें, सीली दीवारें, और पुराने परिवार। आधी रात को बिजली चली गई, और जनरेटर चालू हुआ। फिर ऊपर की मंज़िलों से चीखें आने लगीं।',
    'एक लिफ्ट अब भी चल रही है। तुम्हारी। ऊपर पंद्रह लोग हैं, जिन्हें नीचे आना है।',
    'हर मंज़िल पर दरवाज़े अपने आप खुलते हैं। उन्हें बंद करना तुम्हारा काम है। ज़्यादा देर मत करना।',
  ],
  [
    'कोलकाता। सुबह के दो बजकर दस मिनट। हुगली जनरल का पुराना विंग। पचास मंज़िलें, उखड़ता हरा पेंट, और टूटी बत्तियाँ।',
    'किसी ने तुम्हें सर्विस लिफ्ट ठीक करने बुलाया था। तुमने ठीक कर दी। अब ऊपर फँसे मरीज़ों और स्टाफ़ के लिए, बाहर निकलने का रास्ता सिर्फ़ तुम हो।',
    'बत्तियों पर नज़र रखना। इस इमारत में कुछ चीज़ें सिर्फ़ अँधेरे में चलती हैं।',
  ],
  [
    'गुरुग्राम। सुबह के तीन बजकर तैंतीस मिनट। साइबर स्पायर का टावर बी। हर मंज़िल पर रोशनी है, पर कोई फ़ोन नहीं उठा रहा।',
    'तुम नाइट शिफ़्ट की एक्सप्रेस लिफ्ट चलाते हो। आज रात, नाइट शिफ़्ट किसी चीज़ से भाग रही है।',
    'जो भी तुम्हें हाथ हिलाए, ज़रूरी नहीं कि वो इंसान हो। अंदर आने देने से पहले, ग़ौर से देखना।',
  ],
];
const STAGE = [
  ['दूसरी रात। बारिश और तेज़ है, और बीसवीं मंज़िल के नीचे बिजली नहीं है।', 'तीन रातें हो गईं। तुमने चीखें गिनना छोड़ दिया है।', 'मंज़िलों के बीच, कोई लिफ्ट के दरवाज़े खटखटा रहा है।', 'सागर दर्शन में आख़िरी रात। इसके बाद, ये इमारत उनकी है।'],
  ['आज रात वार्ड की बत्तियाँ और जल्दी बुझ रही हैं।', 'आज सुबह लिफ्ट में एक नर्स की टोपी मिली। तुमने वो वहाँ नहीं रखी थी।', 'इकत्तीसवीं मंज़िल से फ़ॉर्मेलिन की बू आती है, और किसी उससे भी बुरी चीज़ की।', 'पुराना विंग आज रात ख़त्म होगा, किसी न किसी तरह।'],
  ['बैज रीडर अब भी बीप कर रहे हैं। पर कोई कार्ड नहीं लगा रहा।', 'लॉबी में अब कुछ लटका हुआ है। कल वो वहाँ नहीं था।', 'चालीसवीं मंज़िल से तुमने अपनी ही आवाज़ सुनी, तुम्हें बुलाती हुई।', 'सर्वर वाली मंज़िलों के पंखे बंद हो गए। अब वहाँ कुछ और साँस ले रहा है।', 'एक घंटे से गार्ड रेडियो पर जवाब नहीं दे रहे। आख़िरी बार उन्होंने तुम्हारा नाम लिया था।', 'टावर बी। आख़िरी शिफ़्ट। ऊपर जो भी बचे हैं, तुम्हारा इंतज़ार कर रहे हैं। उन्हें नीचे ले आओ।'],
];
STORY.forEach((s, b) => {
  L.push([`story-${b}-0`, 'Rohit', TELL, s.join(' '), 'tell']);
  STAGE[b].forEach((t, i) => L.push([`story-${b}-${i + 1}`, 'Rohit', TELL, `${t} ${s[s.length - 1]}`, 'tell']));
});
L.push(['story-end', 'Rohit', TELL, 'आख़िरी लिफ्ट नीचे आ गई। तुम्हारी शिफ़्ट ख़त्म हुई। आज रात के लिए।', 'tell']);
const [shard, of] = (process.argv[2] || '0/1').split('/').map(Number), only = new RegExp(process.argv[3] || '');
console.log(JSON.stringify(L.filter(l => only.test(l[0])).filter((_, i) => i % of === shard)));
