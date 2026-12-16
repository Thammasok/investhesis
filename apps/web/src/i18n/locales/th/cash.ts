export default {
  "title": "เงินสด",
  "loading": "กำลังโหลดเงินสด",
  "loadFailed": "โหลดเงินสดไม่สำเร็จ",
  "retry": "ลองอีกครั้ง",
  "caption": "รายการเงินสดของ {{name}}",
  "empty": "ยังไม่มีเงินสด ฝากเงินเพื่อเริ่มซื้อหุ้นในพอร์ตนี้",
  "balances": "ยอดเงินสด",
  "actions": {
    "label": "การดำเนินการเกี่ยวกับเงินสด",
    "deposit": "ฝากเงิน",
    "withdraw": "ถอนเงิน",
    "convert": "แลกเงิน",
    "dividend": "เงินปันผล"
  },
  "kind": {
    "deposit": "ฝากเงิน",
    "withdrawal": "ถอนเงิน",
    "conversion": "แลกเงิน",
    "dividend": "เงินปันผล",
    "opening": "เงินสดตั้งต้น",
    "buy": "ซื้อ",
    "sell": "ขาย"
  },
  "kindName": {
    "deposit": "ฝากเงิน",
    "withdrawal": "ถอนเงิน",
    "conversion": "แลกเงิน",
    "dividend": "เงินปันผล",
    "opening": "เงินสดตั้งต้น",
    "buy": "ซื้อ",
    "sell": "ขาย"
  },
  "columns": {
    "date": "วันที่",
    "kind": "ประเภท",
    "details": "รายละเอียด",
    "thb": "THB",
    "usd": "USD",
    "balanceThb": "ยอด THB",
    "balanceUsd": "ยอด USD",
    "actions": "การดำเนินการ"
  },
  "table": {
    "noEffect": "ไม่มีการเปลี่ยนแปลง",
    "tradeLink": "แก้ไขรายการซื้อขายได้ที่หน้าหุ้น",
    "rate": "{{paid}} @ {{rate}}"
  },
  "menu": {
    "label": "การดำเนินการของ{{kind}} {{date}}",
    "edit": "แก้ไข",
    "delete": "ลบ…"
  },
  "dialog": {
    "addTitle": "เพิ่มรายการเงินสด",
    "editTitle": {
      "deposit": "แก้ไขการฝากเงิน",
      "withdrawal": "แก้ไขการถอนเงิน",
      "conversion": "แก้ไขการแลกเงิน",
      "dividend": "แก้ไขเงินปันผล",
      "opening": "แก้ไขเงินสดตั้งต้น"
    },
    "description": "บันทึกการเคลื่อนไหวของเงินสดใน {{name}}",
    "kind": "ประเภท",
    "date": "วันที่",
    "time": "เวลา",
    "currency": "สกุลเงิน",
    "pay": "จ่ายด้วย",
    "payTHB": "THB → USD",
    "payUSD": "USD → THB",
    "amount": "จำนวนเงิน",
    "amountPaid": "จำนวนที่จ่าย",
    "amountReceived": "จำนวนที่ได้รับ (หลังหักภาษี)",
    "rate": "อัตราแลกเปลี่ยน",
    "rateUnit": "บาทต่อ 1 USD",
    "receive": "ได้รับ {{amount}}",
    "stock": "หุ้น",
    "stockPlaceholder": "เลือกหุ้น",
    "stockSearch": "ค้นหาหุ้น",
    "stockEmpty": "ยังไม่มีหุ้นที่ซื้อขายในพอร์ตนี้",
    "deletedStock": "หุ้นที่ถูกลบแล้ว",
    "note": "บันทึก",
    "noteCount": "{{count}}/{{max}}",
    "preview": "หลังรายการนี้: THB {{thb}} · USD {{usd}}",
    "cancel": "ยกเลิก",
    "submit": {
      "deposit": "เพิ่มการฝากเงิน",
      "withdrawal": "ถอนเงิน",
      "conversion": "แลกเงิน",
      "dividend": "เพิ่มเงินปันผล",
      "edit": "บันทึก"
    },
    "noCurrency": "{{name}} ยังไม่ได้ตั้งสกุลเงิน",
    "setCurrency": "ตั้งสกุลเงิน",
    "saveFailed": "บันทึกรายการเงินสดไม่สำเร็จ ลองอีกครั้ง",
    "gone": "ไม่พบพอร์ตหรือรายการนี้แล้ว",
    "limit": "พอร์ตหนึ่งมีรายการเงินสดได้สูงสุด {{limit}} รายการ",
    "notTraded": "หุ้นนี้ไม่มีรายการซื้อขายในพอร์ตนี้"
  },
  "trade": {
    "loading": "เงินสด: …",
    "line": "เงินสด ณ วันที่ {{date}}: {{cash}} · หลังรายการนี้: {{after}}",
    "short": "{{currency}} ไม่พอ ขาด {{amount}}",
    "add": "เพิ่มเงินสด",
    "depositHint": "เงินสดที่ฝากเข้า {{name}} ก่อนซื้อรายการนี้"
  },
  "problem": {
    "short": "{{currency}} ไม่พอ ณ วันที่ {{date}} ขาด {{amount}}",
    "sameDay": "รายการขายในวันเดียวกันนับก็ต่อเมื่อมีเวลาที่เร็วกว่า"
  },
  "delete": {
    "title": {
      "deposit": "ลบการฝากเงินนี้หรือไม่",
      "withdrawal": "ลบการถอนเงินนี้หรือไม่",
      "conversion": "ลบการแลกเงินนี้หรือไม่",
      "dividend": "ลบเงินปันผลนี้หรือไม่",
      "opening": "ลบเงินสดตั้งต้นนี้หรือไม่"
    },
    "body": "{{what}} วันที่ {{date}} ยอดคงเหลือจะเปลี่ยนตั้งแต่วันนั้นเป็นต้นไป",
    "refused": "การลบทำให้ {{currency}} ขาด {{amount}} ในวันที่ {{date}}",
    "stockRefused": "การลบ {{ticker}} จะลบรายการขายของหุ้นนี้ ทำให้เงินสด {{currency}} ใน {{name}} ขาด {{amount}} ในวันที่ {{date}} เพิ่มเงินสดใน {{name}} ก่อน",
    "openCash": "เปิดเงินสดของ {{name}}",
    "cancel": "ยกเลิก",
    "close": "ปิด",
    "delete": "ลบ",
    "deleting": "กำลังลบ…",
    "failed": "ลบรายการไม่สำเร็จ ลองอีกครั้ง"
  },
  "results": {
    "added": "เพิ่มรายการเงินสดแล้ว",
    "updated": "อัปเดตรายการเงินสดแล้ว",
    "deleted": {
      "deposit": "ลบการฝากเงินแล้ว",
      "withdrawal": "ลบการถอนเงินแล้ว",
      "conversion": "ลบการแลกเงินแล้ว",
      "dividend": "ลบเงินปันผลแล้ว",
      "opening": "ลบเงินสดตั้งต้นแล้ว"
    },
    "restored": "กู้คืนรายการเงินสดแล้ว",
    "restoreFailed": "กู้คืนรายการไม่สำเร็จ ลองอีกครั้ง",
    "restoreExists": "มีรายการนี้อยู่แล้ว จึงไม่ได้กู้คืน"
  }
} as const
