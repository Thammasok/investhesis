export default {
  "stockGone": "ไม่มีหุ้นนี้อยู่แล้ว",
  "entryGone": "ไม่มีรายการนี้หรือหุ้นนี้อยู่แล้ว",
  "title": "ประวัติซีอีโอ",
  "current_other": "ปัจจุบัน: {{style}} · {{count, number}} ปี",
  "currentNone": "ปัจจุบัน: ยังไม่ระบุ",
  "section": {
    "add": "เพิ่มปี",
    "loading": "กำลังโหลดประวัติซีอีโอ",
    "loadFailed": "โหลดประวัติซีอีโอไม่สำเร็จ",
    "emptyTitle": "ยังไม่มีประวัติซีอีโอ",
    "emptyBody": "จดว่าใครบริหารบริษัทในแต่ละปีและด้วยสไตล์ใด เพื่อดูว่าเปลี่ยนไปอย่างไร"
  },
  "entry": {
    "showMore": "แสดงเพิ่ม",
    "showLess": "แสดงน้อยลง",
    "edit": "แก้ไขรายการซีอีโอปี {{year}}",
    "delete": "ลบรายการซีอีโอปี {{year}}"
  },
  "fields": {
    "year": "ปี",
    "ceoName": "ชื่อซีอีโอ",
    "style": "สไตล์",
    "note": "หมายเหตุ"
  },
  "dialog": {
    "addTitle": "เพิ่มปีของซีอีโอ",
    "editTitle": "แก้ไขปีของซีอีโอ",
    "heading": "{{label}} · {{ticker}}",
    "description": "หมายเหตุเว้นว่างได้",
    "backToStocks": "กลับไปหน้าหุ้น",
    "note": "หมายเหตุ (ไม่บังคับ)",
    "stylePlaceholder": "เลือกสไตล์",
    "yearTaken": "ปี {{year}} มีรายการอยู่แล้ว ({{name}}) แก้ไขรายการนั้นแทน",
    "yearTakenGeneric": "ปี {{year}} มีรายการอยู่แล้ว แก้ไขรายการนั้นแทน",
    "cancel": "ยกเลิก",
    "addYear": "เพิ่มปี",
    "save": "บันทึก"
  },
  "delete": {
    "title": "ลบรายการซีอีโอปี {{year}} หรือไม่",
    "body": "รายการของ {{name}} จะถูกลบ",
    "cancel": "ยกเลิก",
    "delete": "ลบ",
    "deleting": "กำลังลบ…"
  },
  "results": {
    "saveFailed": "บันทึกไม่สำเร็จ ลองอีกครั้ง",
    "deleteFailed": "ลบรายการไม่สำเร็จ",
    "restoreFailed": "กู้คืนรายการไม่สำเร็จ",
    "restoreTaken": "กู้คืนรายการไม่สำเร็จ: ปี {{year}} มีรายการอยู่แล้ว ({{name}})",
    "restoreTakenGeneric": "กู้คืนรายการไม่สำเร็จ: ปี {{year}} มีรายการอยู่แล้ว",
    "restored": "กู้คืนรายการแล้ว",
    "added": "เพิ่มรายการแล้ว",
    "updated": "อัปเดตรายการแล้ว",
    "deleted": "ลบรายการแล้ว"
  }
} as const
