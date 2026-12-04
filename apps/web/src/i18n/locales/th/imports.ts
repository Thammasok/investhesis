export default {
  "title": "นำเข้าหุ้น",
  "dialogDescription": "นำเข้าหุ้นจากไฟล์ CSV หรือ Excel",
  "page": {
    "title": "นำเข้า / ส่งออก",
    "description": "นำเข้าหุ้นจาก CSV หรือ Excel หรือดาวน์โหลดข้อมูลทั้งหมดของคุณ",
    "importTitle": "นำเข้า",
    "importDescription": "เพิ่มหุ้นจำนวนมากพร้อมกันจากไฟล์ CSV หรือ Excel",
    "importButton": "นำเข้าหุ้น"
  },
  "steps": {
    "label": "ขั้นตอนการนำเข้า",
    "file": "ไฟล์",
    "review": "ตรวจสอบ",
    "done": "เสร็จสิ้น"
  },
  "headings": {
    "file": "เลือกไฟล์",
    "review": "ตรวจสอบ",
    "done": "เสร็จสิ้น"
  },
  "busy": {
    "checking": "กำลังตรวจไฟล์…",
    "importing": "กำลังนำเข้า…"
  },
  "chooseAnother": "เลือกไฟล์อื่น",
  "rows_other": "{{count, number}} แถว",
  "counts": {
    "new": "ใหม่ {{n}}",
    "duplicate": "ซ้ำ {{n}}",
    "error": "ผิดพลาด {{n}}"
  },
  "warnings": {
    "unknownColumn": "ข้ามคอลัมน์ที่ไม่รู้จัก \"{{name}}\"",
    "duplicateColumn": "ข้ามคอลัมน์ซ้ำ \"{{name}}\"",
    "other": "ข้ามบางคอลัมน์ในไฟล์"
  },
  "newChains": {
    "all_other": "จะสร้างห่วงโซ่ใหม่ {{count}} รายการ: {{names}}",
    "more_other": "จะสร้างห่วงโซ่ใหม่ {{count}} รายการ: {{names}} และอีก {{rest}} รายการ"
  },
  "ignored": {
    "lead": "ไม่นำเข้าคอลัมน์รายการและการถือครอง:",
    "after": "หลังนำเข้า ให้เพิ่มหุ้นลงรายการและระบุการถือครองในแอป"
  },
  "errorRowsNotImported": "แถวที่ผิดพลาดจะไม่ถูกนำเข้า",
  "importStocks_other": "นำเข้า {{count, number}} หุ้น",
  "listGone": "ไม่พบรายการนั้นแล้ว เลือกรายการอื่น",
  "templates": {
    "start": "เริ่มจากไฟล์ต้นแบบ:",
    "csv": "ไฟล์ต้นแบบ CSV",
    "xlsx": "ไฟล์ต้นแบบ Excel",
    "failed": "ดาวน์โหลดไฟล์ต้นแบบไม่สำเร็จ ลองอีกครั้ง"
  },
  "drop": {
    "chooseFile": "เลือกไฟล์",
    "prompt": "วางไฟล์ .csv หรือ .xlsx ที่นี่ หรือ",
    "limits": "ไม่เกิน 1 MB และ 1,000 แถว อ่านเฉพาะชีตแรก"
  },
  "table": {
    "show": "แสดง:",
    "showLabel": "แสดง",
    "filters": {
      "all": "ทั้งหมด",
      "new": "ใหม่",
      "duplicate": "ซ้ำ",
      "error": "ผิดพลาด"
    },
    "shown": {
      "all": "ทั้งหมด",
      "new": "แถวใหม่",
      "duplicate": "แถวซ้ำ",
      "error": "แถวที่ผิดพลาด"
    },
    "empty": {
      "new": "ไม่มีแถวใหม่",
      "duplicate": "ไม่มีแถวซ้ำ",
      "error": "ไม่มีแถวที่ผิดพลาด"
    },
    "caption": "แถวใน {{fileName}} แสดง{{shown}}",
    "region": "แถวของไฟล์",
    "columns": {
      "row": "แถว",
      "ticker": "ชื่อย่อ",
      "market": "ตลาด",
      "name": "ชื่อ",
      "status": "สถานะ",
      "details": "รายละเอียด"
    },
    "status": {
      "new": "ใหม่",
      "duplicate": "ซ้ำ",
      "error": "ผิดพลาด"
    },
    "alreadySaved": "บันทึกไว้แล้ว",
    "problem": "{{path}}: {{message}}",
    "warning": "หมายเหตุ: {{message}}"
  },
  "target": {
    "addToList": "เพิ่มลงรายการ",
    "chooseList": "เลือกรายการ",
    "newList": "รายการใหม่…",
    "newListName": "ชื่อรายการใหม่",
    "duplicates": "รายการซ้ำ",
    "skip": "ข้าม",
    "skipHint": "คงหุ้นที่บันทึกไว้ตามเดิม",
    "update": "อัปเดต",
    "updateHint": "เขียนทับด้วยค่าที่ไม่ว่างในไฟล์นี้"
  },
  "summary": {
    "finished": "นำเข้าเสร็จสิ้นลงใน \"{{name}}\"",
    "counts": "สร้าง {{created}} · ข้าม {{skipped}} · อัปเดต {{updated}} · ผิดพลาด {{failed}}",
    "open": "เปิด {{name}}",
    "downloadErrors": "ดาวน์โหลดแถวที่ผิดพลาด (CSV)",
    "another": "นำเข้าไฟล์อื่น"
  }
} as const
