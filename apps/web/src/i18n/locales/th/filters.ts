export default {
  "labels": {
    "held": "ถือ",
    "exchange": "ตลาดหลักทรัพย์"
  },
  "toolbar": {
    "searchLabel": "ค้นหาหุ้น",
    "searchPlaceholder": "ค้นหาชื่อย่อ ชื่อบริษัท หรือธีม",
    "clearSearch": "ล้างการค้นหา",
    "searchBadge": "ค้นหา: {{text}}",
    "removeSearch": "ลบการค้นหา: {{text}}",
    "removeFilter": "ลบตัวกรอง {{text}}",
    "clearAll": "ล้างทั้งหมด",
    "activeFilter": "{{label}}: {{values}}",
    "result": "{{total}}{{suffix}}",
    "resultFiltered": "{{shown}} จาก {{total}}{{suffix}}"
  },
  "sheet": {
    "filters": "ตัวกรอง",
    "active": "ใช้งานอยู่",
    "clearAll": "ล้างทั้งหมด",
    "show": "แสดง {{total}}",
    "findIn": "ค้นหาใน {{label}}",
    "find": "ค้นหา",
    "noMatch": "ไม่พบที่ตรงกัน",
    "option": "{{text}}, {{stocks}}"
  },
  "noMatches": {
    "title": "ไม่พบหุ้นที่ตรงกัน",
    "body": "ลองค้นหาด้วยคำอื่นหรือลดตัวกรอง",
    "clearAll": "ล้างทั้งหมด"
  },
  "scope": {
    "label": "ขอบเขต",
    "all": "หุ้นทั้งหมด ({{count}})",
    "held": "หุ้นที่ถือ ({{count}})",
    "lists": "รายการ",
    "list": "{{name}} ({{count}})",
    "nameAll": "หุ้นทั้งหมด",
    "nameHeld": "หุ้นที่ถือ",
    "nameList": "รายการ {{name}}"
  },
  "notes": {
    "emptyValue": "ค่าว่างของ {{label}} ไม่ถูกต้อง จึงไม่ใช้ค่านี้",
    "badValue": "\"{{raw}}\" ไม่ใช่ค่าของ {{label}} จึงไม่ใช้ตัวกรองนี้",
    "searchTwice": "มีการระบุคำค้นหามากกว่าหนึ่งครั้ง จึงไม่ใช้คำค้นหา",
    "sortTwice": "มีการระบุคอลัมน์ที่เรียงมากกว่าหนึ่งครั้ง จึงใช้ลำดับเริ่มต้น",
    "badSort": "\"{{raw}}\" ไม่ใช่คอลัมน์ที่เรียงได้ จึงใช้ลำดับเริ่มต้น",
    "dirTwice": "มีการระบุทิศทางการเรียงมากกว่าหนึ่งครั้ง จึงเรียงจากน้อยไปมาก",
    "badDir": "\"{{raw}}\" ไม่ใช่ทิศทางการเรียง จึงเรียงจากน้อยไปมาก",
    "scopeGone": "ไม่พบรายการนั้นแล้ว แสดงหุ้นทั้งหมดแทน"
  }
} as const
