# AI agents: skill และ workflow ของ Investhesis

เปิด [index.html](index.html) ในเบราว์เซอร์: หน้าเดียว สลับภาษาไทยและอังกฤษได้ มีภาพรวม, workflow ของหนึ่ง
feature, รายการ skill, วงรอบการปรับปรุง และจุดที่ยังเปิดอยู่

แหล่งความจริงยังเป็น `SKILL.md` ของแต่ละ skill และ `.claude/rules/`; ถ้าหน้านี้ขัดกับไฟล์เหล่านั้น ให้เชื่อไฟล์
เหล่านั้น เมื่อ skill หรือ rule เปลี่ยน ให้แก้หน้านี้ใน commit เดียวกัน

| ไฟล์ | หน้าที่ |
|---|---|
| `locales/th.json`, `locales/en.json` | ข้อความทั้งหมดของหน้าและของแผนภาพ ต้องมี key ตรงกัน (build หยุดถ้าไม่ตรง) |
| `build.mjs` | โครงหน้าและ style; `node docs/ai-agents/build.mjs` สร้าง `index.html` |
| `diagrams.mjs` | โครงของแผนภาพสามภาพ; `node docs/ai-agents/diagrams.mjs` สร้าง `diagrams/` ด้วย skill archify (`ARCHIFY=<โฟลเดอร์>`, ค่าเริ่มต้น `~/.claude/skills/archify`) |
| `diagrams/` | แผนภาพที่สร้างแล้ว (ไทยและอังกฤษ) และ spec ใน `diagrams/src/` |
