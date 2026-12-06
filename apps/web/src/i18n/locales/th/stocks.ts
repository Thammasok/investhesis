export default {
  "favorite": {
    "name": "รายการโปรด {{ticker}}",
    "removed": "นำ {{ticker}} ออกจากรายการโปรดแล้ว",
    "saveFailed": "บันทึกดาวของ {{ticker}} ไม่ได้"
  },
  "title": "หุ้น",
  "count_other": "{{count, number}} หุ้น",
  "actions": {
    "import": "นำเข้า",
    "add": "เพิ่มหุ้น",
    "importFromFile": "นำเข้าจากไฟล์"
  },
  "empty": {
    "title": "ยังไม่มีหุ้น",
    "body": "เพิ่มหุ้นตัวแรกของคุณ หรือนำเข้าไฟล์ CSV หรือ Excel"
  },
  "fields": {
    "market": "ตลาด",
    "ticker": "ชื่อย่อหุ้น",
    "exchange": "ตลาดหลักทรัพย์",
    "name": "ชื่อบริษัท",
    "indexMembership": "ดัชนีที่เป็นสมาชิก",
    "gicsSector": "ภาคธุรกิจ",
    "setIndustryGroup": "กลุ่มอุตสาหกรรม SET",
    "economicCycle": "วัฏจักรเศรษฐกิจ",
    "size": "ขนาด",
    "style": "สไตล์การลงทุน",
    "volatility": "ความผันผวน",
    "lynchType": "ประเภทหุ้นตาม Peter Lynch",
    "lifeCycle": "วงจรธุรกิจ",
    "moat": "ความได้เปรียบเชิงแข่งขัน (Moat)",
    "chains": "ห่วงโซ่คุณค่า",
    "customers": "ลูกค้า",
    "revenueTypes": "ประเภทรายได้",
    "themes": "ธีม",
    "holdingShares": "จำนวนหุ้น",
    "holdingAverageCost": "ต้นทุนเฉลี่ย"
  },
  "table": {
    "caption": "หุ้นที่บันทึกไว้",
    "sortedBy": "{{caption}} เรียงตาม {{column}} {{direction}}",
    "ascending": "จากน้อยไปมาก",
    "descending": "จากมากไปน้อย",
    "sortBy": "เรียงตาม {{column}}",
    "noLists": "ไม่อยู่ในรายการใด",
    "columns": {
      "ticker": "ชื่อย่อ",
      "name": "ชื่อ",
      "market": "ตลาด",
      "exchange": "ตลาดหลักทรัพย์",
      "sector": "ภาคธุรกิจ",
      "favorite": "รายการโปรด",
      "held": "ถือ",
      "size": "ขนาด",
      "style": "สไตล์",
      "lists": "รายการ",
      "actions": "การดำเนินการ"
    }
  },
  "chainsField": {
    "title": "ห่วงโซ่คุณค่า",
    "description": "ห่วงโซ่ที่หุ้นนี้อยู่ และอยู่ตำแหน่งใด",
    "edit": "แก้ไขห่วงโซ่คุณค่า",
    "chain": "ห่วงโซ่",
    "position": "ตำแหน่ง",
    "choose": "เลือกห่วงโซ่",
    "chooseError": "เลือกห่วงโซ่",
    "rowLabel": "ห่วงโซ่ แถวที่ {{n}}",
    "rowName": "แถวที่ {{n}}",
    "legend": "ห่วงโซ่คุณค่าที่ {{n}}",
    "positionIn": "ตำแหน่งใน {{chain}}",
    "remove": "นำ {{chain}} ออก",
    "removeRow": "นำแถวที่ {{n}} ออก",
    "add": "เพิ่มห่วงโซ่",
    "limit": "หุ้นหนึ่งตัวอยู่ได้ไม่เกิน {{max}} ห่วงโซ่",
    "empty": "ไม่อยู่ในห่วงโซ่ใด",
    "new": "ใหม่",
    "create": "สร้าง “{{text}}”",
    "dialog": {
      "title": "เพิ่มห่วงโซ่",
      "description": "เลือกห่วงโซ่หรือพิมพ์ชื่อใหม่ แล้วกำหนดตำแหน่งของหุ้นในห่วงโซ่",
      "chosen": "ที่เลือก: {{name}}",
      "none": "ยังไม่ได้เลือกห่วงโซ่",
      "confirm": "เพิ่ม"
    },
    "search": "ค้นหาหรือพิมพ์ห่วงโซ่ใหม่",
    "noMatch": "ไม่พบห่วงโซ่ที่ตรงกัน"
  },
  "detail": {
    "edit": "แก้ไข",
    "moreActions": "การดำเนินการเพิ่มเติม",
    "delete": "ลบ"
  },
  "classification": {
    "title": "การจัดหมวดหมู่",
    "notSet": "ไม่ระบุ",
    "default": "ค่าเริ่มต้น",
    "defaultHint": "กำหนดจากภาคธุรกิจ เลือกค่าอื่นเพื่อเปลี่ยน",
    "lynchType": "ประเภทหุ้นตาม Lynch"
  },
  "form": {
    "identity": "ข้อมูลหุ้น",
    "classification": "การจัดหมวดหมู่",
    "holding": "การถือครอง",
    "lists": "รายการ",
    "addToLists": "เพิ่มลงในรายการ",
    "lockedNote": "หากต้องการเปลี่ยนตลาดหรือชื่อย่อหุ้น ให้ลบหุ้นนี้แล้วเพิ่มใหม่",
    "currency": "สกุลเงิน",
    "currencyFromMarket": "กำหนดจากตลาด",
    "selectExchange": "เลือกตลาดหลักทรัพย์",
    "chooseMarketFirst": "เลือกตลาดก่อน",
    "chooseMarketIndexes": "เลือกตลาดเพื่อดูดัชนี",
    "default": "ค่าเริ่มต้น",
    "held": "ฉันถือหุ้นนี้อยู่",
    "shares": "จำนวนหุ้น (ไม่บังคับ)",
    "averageCost": "ต้นทุนเฉลี่ยต่อหุ้น (ไม่บังคับ)",
    "costCurrency": "สกุลเงินของต้นทุน",
    "amountHint": "เว้นจำนวนหุ้นหรือต้นทุนว่างไว้ได้ หากไม่ต้องการบันทึกจำนวน",
    "noLists": "ยังไม่มีรายการ — สร้างได้ที่<lists>หน้ารายการ</lists>",
    "saving": "กำลังบันทึก…",
    "saveChanges": "บันทึกการเปลี่ยนแปลง",
    "saveStock": "บันทึกหุ้น",
    "noChanges": "ไม่มีการเปลี่ยนแปลงให้บันทึก",
    "problem": "{{field}} {{message}}",
    "request": "คำขอ",
    "exists": "บันทึก {{ticker}} ({{market}}) ไว้แล้ว",
    "openStock": "เปิด {{ticker}}",
    "missing": "ไม่พบหุ้นนี้แล้ว อาจถูกลบไปแล้ว",
    "goToStocks": "ไปที่หุ้น",
    "listGone": "ไม่พบรายการที่เลือกไว้รายการใดรายการหนึ่งแล้ว โหลดหน้าใหม่แล้วลองอีกครั้ง",
    "network": "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง",
    "saveFailed": "บันทึกหุ้นไม่สำเร็จ ลองอีกครั้ง"
  },
  "themes": {
    "add": "เพิ่มธีม",
    "remove": "ลบธีม {{tag}}",
    "placeholder": "พิมพ์แล้วกด Enter",
    "max": "ได้สูงสุด {{max}} ธีม"
  },
  "new": {
    "title": "เพิ่มหุ้น",
    "description": "ข้อมูลหุ้น มุมมองทั้งสิบ และรายการสำหรับหุ้นใหม่"
  },
  "edit": {
    "title": "แก้ไข {{ticker}}",
    "description": "เปลี่ยนมุมมองการจัดหมวดหมู่ ส่วนตลาดและชื่อย่อหุ้นแก้ไม่ได้"
  },
  "listsCard": {
    "title": "รายการ",
    "removeFrom": "ลบออกจาก {{name}}",
    "notIn": "ไม่อยู่ในรายการใด",
    "add": "เพิ่มลงรายการ",
    "none": "คุณยังไม่มีรายการ",
    "create": "สร้างรายการ",
    "inEvery": "อยู่ในทุกรายการแล้ว",
    "find": "ค้นหารายการ",
    "noMatch": "ไม่พบรายการที่ตรงกัน",
    "removed": "ลบออกจาก {{name}} แล้ว",
    "added": "เพิ่มลงใน {{name}} แล้ว"
  },
  "holdingCard": {
    "title": "การถือครอง",
    "markAsHeld": "ระบุว่าถืออยู่",
    "amountNotEntered": "ยังไม่ได้ระบุจำนวน",
    "addFigures": "เพิ่มจำนวนหุ้นและต้นทุนเพื่อรวมในน้ำหนักมูลค่า",
    "rows": {
      "shares": "จำนวนหุ้น",
      "averageCost": "ต้นทุนเฉลี่ย",
      "cost": "ต้นทุนรวม"
    },
    "saved": "บันทึกการถือครองแล้ว",
    "marked": "ระบุว่าถือ {{ticker}} อยู่แล้ว",
    "stopped": "เลิกถือ {{ticker}} แล้ว",
    "restoreFailed": "กู้คืนการถือครองไม่สำเร็จ ระบุว่าถืออยู่อีกครั้ง"
  },
  "holdingDialog": {
    "title": "การถือครอง · {{ticker}}",
    "shares": "จำนวนหุ้น (ไม่บังคับ)",
    "averageCost": "ต้นทุนเฉลี่ยต่อหุ้น (ไม่บังคับ)",
    "costCurrency": "สกุลเงินของต้นทุน",
    "stop": "เลิกถือ",
    "save": "บันทึก"
  },
  "delete": {
    "title": "ลบ {{ticker}} หรือไม่",
    "fromLists_other": "หุ้นนี้จะถูกลบออกจาก {{count}} รายการ",
    "thesesUnknown": "บันทึกวิทยานิพนธ์การลงทุนของหุ้นนี้ (ถ้ามี) จะถูกลบด้วย",
    "theses_other": "บันทึกวิทยานิพนธ์การลงทุน {{count}} รายการของหุ้นนี้จะถูกลบด้วย",
    "relations_other": "ความสัมพันธ์ {{count}} รายการของหุ้นนี้จะถูกลบด้วย",
    "cantUndo": "ไม่สามารถเลิกทำได้",
    "deleting": "กำลังลบ…"
  },
  "results": {
    "deleted": "ลบ {{ticker}} แล้ว",
    "deleteFailed": "ลบ {{ticker}} ไม่สำเร็จ ลองอีกครั้ง",
    "undoFailed": "เลิกทำไม่สำเร็จ เพิ่มหุ้นลงในรายการอีกครั้ง",
    "alreadyIn": "อยู่ใน {{name}} แล้ว รีเฟรชหน้าให้แล้ว",
    "listGone": "ไม่พบ {{name}} แล้ว",
    "addFailed": "เพิ่มลงใน {{name}} ไม่สำเร็จ ลองอีกครั้ง",
    "alreadyRemoved": "ลบออกจาก {{name}} ไปแล้ว รีเฟรชหน้าให้แล้ว",
    "removeFailed": "ลบออกจาก {{name}} ไม่สำเร็จ ลองอีกครั้ง",
    "stockGone": "ไม่พบหุ้นนี้แล้ว",
    "holdingFailed": "บันทึกการถือครองไม่สำเร็จ ลองอีกครั้ง",
    "added": "เพิ่ม {{ticker}} แล้ว",
    "updated": "อัปเดต {{ticker}} แล้ว"
  }
} as const
