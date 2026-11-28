export default {
  "title": "รายการ",
  "count_other": "{{count, number}} รายการ",
  "newList": "รายการใหม่",
  "empty": {
    "title": "ยังไม่มีรายการ",
    "body": "รายการใช้จัดกลุ่มหุ้น เช่น \"หุ้นหลัก\""
  },
  "table": {
    "caption": "รายการของคุณ เรียงตามชื่อจากน้อยไปมาก",
    "name": "ชื่อ",
    "stocks": "หุ้น",
    "actions": "การดำเนินการ",
    "actionsFor": "การดำเนินการของ {{name}}",
    "rename": "เปลี่ยนชื่อ…",
    "delete": "ลบ…"
  },
  "detail": {
    "rename": "เปลี่ยนชื่อ",
    "delete": "ลบ",
    "moreActions": "การดำเนินการเพิ่มเติม",
    "importInto": "นำเข้าสู่รายการนี้",
    "empty": "รายการนี้ยังว่างอยู่",
    "or": "หรือ",
    "tableCaption": "หุ้นใน {{name}}",
    "remove": "ลบ {{ticker}} ออกจาก {{name}}"
  },
  "nameDialog": {
    "newTitle": "รายการใหม่",
    "renameTitle": "เปลี่ยนชื่อรายการ",
    "name": "ชื่อ",
    "create": "สร้าง",
    "creating": "กำลังสร้าง…",
    "save": "บันทึก",
    "saving": "กำลังบันทึก…"
  },
  "deleteDialog": {
    "title": "ลบ {{name}} หรือไม่",
    "noStocks": "รายการนี้ไม่มีหุ้น",
    "staysSaved_other": "หุ้น {{count, number}} ตัวในรายการนี้ยังคงบันทึกไว้",
    "delete": "ลบ",
    "deleting": "กำลังลบ…"
  },
  "picker": {
    "addStock": "เพิ่มหุ้น",
    "noSavedStocks": "คุณยังไม่มีหุ้นที่บันทึกไว้",
    "addAStock": "เพิ่มหุ้น",
    "allIn": "หุ้นที่บันทึกไว้ทั้งหมดอยู่ในรายการนี้แล้ว",
    "search": "ค้นหาชื่อย่อหุ้นหรือชื่อบริษัท",
    "noMatch": "ไม่พบหุ้นที่ตรงกัน"
  },
  "check": {
    "nameRequired": "ใส่ชื่อรายการ",
    "nameLength": "ใช้ 1 ถึง {{max}} ตัวอักษร"
  },
  "results": {
    "deleted": "ลบ {{name}} แล้ว",
    "created": "สร้างรายการแล้ว",
    "renamed": "เปลี่ยนชื่อรายการแล้ว",
    "gone": "ไม่พบรายการนี้แล้ว รีเฟรชหน้าให้แล้ว",
    "createFailed": "สร้างรายการไม่สำเร็จ ลองอีกครั้ง",
    "renameFailed": "เปลี่ยนชื่อรายการไม่สำเร็จ ลองอีกครั้ง",
    "deleteFailed": "ลบ {{name}} ไม่สำเร็จ ลองอีกครั้ง",
    "undoFailed": "เลิกทำไม่สำเร็จ เพิ่ม {{ticker}} ลงในรายการอีกครั้ง",
    "alreadyIn": "{{ticker}} อยู่ใน {{name}} แล้ว รีเฟรชหน้าให้แล้ว",
    "notFound": "ไม่พบ {{ticker}} หรือ {{name}} แล้ว รีเฟรชหน้าให้แล้ว",
    "addFailed": "เพิ่ม {{ticker}} ลงใน {{name}} ไม่สำเร็จ ลองอีกครั้ง",
    "alreadyRemoved": "ลบ {{ticker}} ออกจาก {{name}} ไปแล้ว รีเฟรชหน้าให้แล้ว",
    "removeFailed": "ลบ {{ticker}} ออกจาก {{name}} ไม่สำเร็จ ลองอีกครั้ง",
    "removed": "ลบ {{ticker}} ออกจาก {{name}} แล้ว",
    "added": "เพิ่ม {{ticker}} ลงใน {{name}} แล้ว"
  }
} as const
