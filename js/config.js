// Shop settings. Change them here, then push to GitHub.
// दुकान की सेटिंग यहाँ से बदलें।

// Passwords are in auth.js (master + key) and Settings (secondary password).

// Where the shared stock and bills are saved: a PRIVATE GitHub repository.
// Each phone/computer is connected once with a token (see README).
export const GITHUB = {
  api: "https://api.github.com",
  owner: "sahu-electricals",
  repo: "billing-data",
  branch: "main",
  appRepo: "billing", // this website; holds access.json (the encrypted token)
};

// The bill's default shop details. Settings → Bill design can change them for everyone.
export const SHOP = {
  name: "मे. साहू मोटर रिवाइंडिंग वर्कशॉप एंड इलेक्ट्रिकल्स",
  address: "ग्राम – बुढ़नी (परसट्टी), जिला – धमतरी (छ.ग.)",
  lines: [
    "सबमर्सिबल पंप, मोटर, स्टार्टर, पंप सेट, गेयरबॉक्स एवं ऑटो इलेक्ट्रिकल्स",
    "एम.सी.बी., इलेक्ट्रिकल पैनल, स्विच, सॉकेट, वायर, केबल, पी.वी.सी. पाइप एवं बिजली का सामान",
  ],
  contacts: [
    { name: "चन्द्रहास साहू", phone: "9977137738" },
    { name: "तीजराम साहू", phone: "9977619014" },
    { name: "प्रकाश साहू", phone: "623181912" },
    { name: "मोहन साहू", phone: "9302655580" },
  ],
};

// The first bill number, used only when no bill has been made yet.
export const FIRST_BILL_NO = 1;

// Items with this many or fewer left are shown as "low stock".
export const LOW_STOCK = 2;

export const UNITS = ["नग", "मीटर", "किलो", "लीटर", "सेट", "जोड़ी", "पैकेट", "रोल", "फुट"];

export const PAYMENTS = {
  cash: "नकद · Cash",
  upi: "UPI",
  credit: "उधार · Credit",
};
