# วัตถุดิบกลางและเมนูต้นแบบ Admin ช่วง 2

เอกสารนี้อธิบายสัญญาใน workspace หลังการพัฒนา Admin ช่วง 2 ใช้คุกกี้ล็อกอินเดิมและสิทธิ์ Admin จากช่วง 1 งานแก้ไขผ่านการตรวจ same origin เวลาเหตุการณ์เก็บใน UTC

## วัตถุดิบกลาง

- `GET /api/admin/ingredients?q=...` ค้นชื่อหลักและชื่อเรียกอื่น ฟิลด์ `pending_menu_count` นับเฉพาะเมนูเผยแพร่ การเพิ่มใช้ POST และการแก้ใช้ PATCH พร้อม `expected_version` ระเบียนมี `name`, `aliases`, `image`, `category`, `units`, `source_ref` และ `nutrition_id` ที่เว้นว่างได้
- `GET /api/admin/nutrition?q=...` และรายละเอียดตัวเลือกให้ข้อมูลอ้างอิงแบบอ่านอย่างเดียว ผลรวมมีฐาน `100g` หรือ `100ml` ตามระเบียนเดิม ค่าไม่ทราบเป็น null
- `PATCH /api/admin/ingredients/{id}/status` รับ `status` และ `expected_version` วัตถุดิบที่ยังใช้อยู่พร้อม `pending_retirement` หยุดเสนอสำหรับการเชื่อมใหม่ การปิดใช้ต้องไม่มีเมนูเผยแพร่ที่อ้างถึงแล้ว `GET /api/admin/ingredients/{id}/references` ให้ตรวจชื่อเมนู แถว ปริมาณ และหน่วยก่อนดำเนินการ
- `GET /api/ingredient-catalog?q=...` เปิดให้บัญชีที่ใช้งานอยู่และคืนสถานะ active เท่านั้น การสร้างและแก้ stock รับ `catalog_ingredient_id` แบบเว้นว่างได้ การแก้ stock ที่ส่งฟิลด์นี้เป็น null จะยกเลิกการเชื่อม หากละฟิลด์จะคงการเชื่อมเดิม การเพิ่มชิ้นใหม่จากเมนูยังต้องกดเลือกชิ้นนั้นอีกครั้งก่อนสูตรใช้ข้อมูลสินค้า

## เมนูต้นแบบ

- `GET/POST /api/admin/base-recipes` ค้นและสร้างเมนูใหม่เป็น draft `GET/PUT /api/admin/base-recipes/{id}/draft` อ่านหรือบันทึกด้วย `expected_version` และเลขฉบับเมนูใน `expected_revision` ร่างเก็บชื่อ คำอธิบาย รูป ป้าย จำนวนเสิร์ฟ ขั้นตอน แหล่งอ้างอิง และแถววัตถุดิบ แต่ละแถวใช้ `catalog_ingredient_id`, `amount`, `unit`, `note` ร่างจะขึ้น `stale` เมื่อฉบับเมนูเปลี่ยน ต้องทบทวนแล้วบันทึกด้วย `rebase: true` พร้อมเลขฉบับล่าสุดจึงเผยแพร่ได้
- `POST /api/admin/base-recipes/{id}/publish` ใช้ทั้ง `expected_revision` และ `expected_version` ตรวจชื่อ จำนวนเสิร์ฟ ขั้นตอน แหล่งอ้างอิง และวัตถุดิบที่เลือกได้พร้อมหน่วยหรือหมายเหตุ “ตามชอบ” การปิดเมนูใช้ `POST /api/admin/base-recipes/{id}/disable` พร้อม `expected_revision` และเก็บข้อมูลฉบับอ่านอย่างเดียวเมื่อปิด
- `GET /api/admin/base-recipes/{id}/ingredient-links` แสดงข้อความและปริมาณเดิม พร้อมตัวเลือกให้ตรวจ รายการเสนอชื่อคล้ายยังรอการยืนยัน `POST /api/admin/base-recipes/{id}/ingredient-links/review` รับ `expected_revision` และแถวที่เลือกประกอบด้วย `row_id`, `catalog_ingredient_id` พร้อมปริมาณ หน่วย หรือหมายเหตุเมื่อจะเปลี่ยน จัดการแถวของเมนูที่ปิดใช้ในร่างก่อนเผยแพร่อีกครั้ง
- `GET /api/recipes` คืนเฉพาะเมนูเผยแพร่และเพิ่ม `revision`, `status`, `availability`, `source_ref` กับข้อมูล catalog ต่อแถว ชื่อที่ใช้เสนอของจาก My Fridge จำกัดเฉพาะชื่อที่ชี้ไปยังวัตถุดิบกลางเดียว หากส่งรายการสต็อก ระบบยังตรวจเจ้าของรายการและ revision ของการผูกบาร์โค้ด และใช้ชื่อกลางจากรายการที่เชื่อมในการสร้างสูตร
- `GET /api/base-favorites` คงผลเป็นรายการ ID ผู้ที่เคยกดชอบเข้ารายละเอียดจาก `GET /api/base-favorites/{id}/recipe` ได้ เมื่อปิดใช้คืน `availability: read_only` และยังเลิกชอบได้
- `POST /api/generate-recipe-text` สำหรับต้นแบบส่ง `recipe.id` และ `base_recipe_revision` เมื่อมี ID เซิร์ฟเวอร์โหลดเมนูเอง ลูกค้าเดิมที่ส่ง ID อย่างเดียวใช้ฉบับล่าสุด รหัส 409 `base_recipe_changed` ให้ทบทวนฉบับล่าสุด ส่วน `base_recipe_unavailable` ให้กลับไปเลือกเมนู เมื่อไม่มี ID และ revision จะใช้ทางสร้างจากตู้เย็นเดิม ข้อมูล `generate_history.recipe_data` ที่บันทึกแล้วเก็บผลลัพธ์ครั้งเดิม

## โภชนาการ การย้ายข้อมูล และการทดสอบ

- ค่าที่คำนวณจากแถวที่มีข้อมูลแสดงเป็นผลบางส่วนเมื่อมีข้อจำกัด `nutrition_calculation_reasons` อาจระบุเหตุผลพร้อมชื่อรูปแบบ `quantity_to_taste: ชื่อ` และเหตุผลอื่นเช่น `composition_unavailable`, `quantity_unresolved`, `macro_incomplete`, `portion_unverified` ค่าไม่ทราบยังเป็น null ปริมาณ “ตามชอบ” แสดงชื่อรายการที่ยังไม่รวมในผล
- Migration `g4b5c6d7e8f9` เพิ่มตารางและเก็บ snapshot โดยคงรายการสูตรเก่า รหัสเมนูเดิม รายการโปรด สต็อก และประวัติ สคริปต์ seed ใช้รหัสประจำเมนูตั้งต้นและเว้นข้อมูลที่ยังระบุตัวตนไม่ได้ในฐานที่มีเมนูอยู่แล้ว เพื่อให้แอดมินตรวจเอง
- การเปลี่ยนสูตรและปิดใช้วัตถุดิบตรวจ version และล็อกวัตถุดิบตามลำดับ ID ก่อนเมนู ผู้ดูแลอาจได้รับ 409 พร้อมรหัสสาเหตุและรายการเมนูที่ได้รับผลเพื่อแก้และส่งอีกครั้ง
