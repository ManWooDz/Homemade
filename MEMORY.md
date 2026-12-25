# MEMORY — สิ่งที่พลาดมาแล้ว ห้ามพลาดซ้ำ

**ทวนเทสต์เมื่อย้ายส่วนแสดงผลหรือเปลี่ยนสัญญา payload**
- เหตุการณ์ที่พบ เทสต์ Cooking สองเคสแดงหลังย้ายส่วนแสดงผลไปคอมโพเนนต์ร่วม และเทสต์ My Fridge สองเคสยังคาดว่าฟอร์มกับ payload ไม่มีปริมาณ
- สาเหตุ เทสต์ Cooking ผูกเงื่อนไขไว้กับตำแหน่งข้อความในซอร์ส ส่วนเทสต์ My Fridge ยึดสัญญาเดิมก่อนเพิ่มข้อมูลปริมาณแบบไม่บังคับ
- วิธีปฏิบัติ ทดสอบผลที่ render ผ่านหน้าจริง และปรับ assertion ของ payload ตามสัญญาปัจจุบันเมื่อออกแบบการเปลี่ยนแปลง โดยแยกการบันทึกสต็อกออกจากคำขอสร้างสูตรในการตรวจ

**ตรวจข้อความที่ยาวที่สุดของตัวเลือกในแถวปุ่มบนจอแคบ**
- เหตุการณ์ที่พบ ตัวเลือกคะแนนวางข้างรายการโปรดได้ที่ 320 พิกเซล แต่ข้อความ “ยังไม่ให้คะแนน” ถูกตัด
- สาเหตุ ปุ่มทั้งหมดกับรายการโปรดกินพื้นที่แถวจนตัวเลือกคะแนนเหลือพื้นที่ข้อความน้อยกว่าความกว้างของป้ายไทย
- วิธีปฏิบัติ ทดสอบสถานะที่มีป้ายยาวที่สุดในแต่ละภาษาที่ความกว้างขั้นต่ำ วัดพื้นที่ข้อความหลังฟอนต์โหลด และยุบตัวเลือกที่ทำหน้าที่ซ้ำเมื่อแถวไม่พอ

**ระบุฐานข้อมูล SQLite สำหรับชุด backend ออฟไลน์ที่ปิด dotenv**
- เหตุการณ์ที่พบ ชุดเต็มรอบแรกหยุดใน preflight และการคำนวณโภชนาการ ขณะที่เทสต์แจ้งเตือนผ่าน
- สาเหตุ เมื่อปิด dotenv โดยไม่กำหนด `DATABASE_URL` โมดูลฐานข้อมูลปล่อยให้ `SessionLocal` เป็น `None` และบางเทสต์ยังเรียก factory ของแอปจริง
- วิธีปฏิบัติ ตั้ง `DATABASE_URL=sqlite:///:memory:` ก่อน import แอปในโปรเซสทดสอบออฟไลน์ และคงตัวกั้นฐานข้อมูลกับเครือข่ายไว้

**เก็บบริการที่หน้าเรียกตอนเปิดไว้ใน fixture ของ Chrome**
- เหตุการณ์ที่พบ การทดสอบคลิกจากประวัติไปหน้า Custom Cooking ครั้งแรกเปิดหน้าได้ แต่ตัวตรวจคำขอนอก fixture พบคำขอค่าการทำอาหารและ favicon ที่ยังไม่มีเส้นทางทดสอบ
- สาเหตุ ตัวทดสอบจำลองเฉพาะคำขอของหน้าต้นทางกับแจ้งเตือน ขณะที่หน้า Custom Cooking โหลดค่าที่บันทึกไว้เมื่อเปิด
- วิธีปฏิบัติ ระบุเส้นทางอ่านข้อมูลและไฟล์ของหน้าปลายทางให้ครบ แล้วรันซ้ำโดยคงตัวตรวจคำขอที่ไม่รู้จักไว้

**นำ catalog จาก commit ฐานเข้าชุดทดสอบ frontend แยก**
- เหตุการณ์ที่พบ ชุดส่งมอบที่ export เฉพาะ `frontend` และ `backend` ยังรัน `menuIngredientName.test.js` ไม่ได้
- สาเหตุ เทสต์โหลด `catalog/approved-2026-12-12.json` จากรากโปรเจกต์
- วิธีปฏิบัติ ตรวจ import ข้ามโฟลเดอร์ก่อน export แล้วเติม fixture จาก commit ฐานเดียวกันและรันทั้งชุดซ้ำ

**ตรวจชื่อสูตรเทียบทะเบียนวัตถุดิบกลาง (2026-12-24)**
- เหตุการณ์ที่พบ ตัวตรวจชื่อสูตร Custom Cooking ปฏิเสธชื่ออังกฤษของมะเขือเทศและเห็ดหอมแม้ประกาศวัตถุดิบตรงรายการเป็นภาษาไทย
- สาเหตุ ด่าน `core` ใช้ชื่อจากชุดคำจำกัดในโค้ด ส่วนชื่อพ้องจากทะเบียนใช้ในเส้นทางอื่น
- วิธีปฏิบัติ เทียบชื่อที่ขึ้นทะเบียนด้วยรหัสรายการกลางในด่านตรวจชื่อสูตร และทดสอบทุกชื่อทั้งเมื่อมีและเมื่อขาดรายการที่ประกาศ รวมกรณีชื่อซ้ำและวัตถุดิบคนละชนิด

**ตรวจทั้งแคช engine และ Node ของเชลล์ก่อนใช้ Impeccable บน Windows (2026-12-23)**
- เหตุการณ์ที่พบ เมื่อมี engine 0.1.42 แล้ว `context` ยังไม่แสดงบริบทแม้คืน exit code 0
- สาเหตุ ตัวห่อ Windows ใช้ `node` ส่งผลตรวจออกมา แต่ PATH ของเชลล์ชี้ไปที่ nvm shim ที่ไม่มีเวอร์ชันทำงาน
- วิธีปฏิบัติ ใช้ Node ของ runtime ที่ติดตั้งอยู่เป็นตัวแรกใน PATH ของโปรเซสตรวจ ตรวจ `engine-probe` และอ่านผลจริงของตัวตรวจ หลีกเลี่ยงการใช้ exit code ของตัวห่อเพียงอย่างเดียว

**เก็บรูปแบบผลตรวจเดิมเมื่อเพิ่มบันทึกเพื่อวินิจฉัย (2026-12-23)**
- เหตุการณ์ที่พบ ชุด backend เต็มตรวจพบว่าผล `validate_recipe` เพิ่มคีย์ที่ผู้เรียกเส้นทางเดิมไม่คาดไว้
- สาเหตุ เพิ่มชื่อด่านให้ทุกการเรียกแม้มีเพียง Custom Cooking ที่ใช้บันทึกนี้
- วิธีปฏิบัติ เปิดข้อมูลวินิจฉัยเฉพาะผู้เรียกที่ใช้ และตรวจทั้งผลเดิมกับบันทึกใหม่จากตัวทดสอบที่เปิด guard

**รวมตารางประวัติสถานะในเทสต์ Admin ที่ใช้บัญชีระงับ (2026-12-23)**
- เหตุการณ์ที่พบ เทสต์ Dashboard ด้วยเซสชันของแอดมินที่ถูกระงับได้ 500 ในฐานทดสอบชั่วคราว
- สาเหตุ fixture สร้างตารางบัญชีและสถิติ แต่การตรวจสถานะบัญชีเรียก `account_status_events` เพื่ออ่านเหตุผลการระงับด้วย
- วิธีปฏิบัติ ไล่ dependency ยืนยันสิทธิ์ก่อนกำหนดชุดตารางใน fixture และรวม `AccountStatusEvent` เมื่อทดสอบด้วยบัญชีที่ถูกระงับ

**ตรวจตัวเปิด Node และป้ายปุ่มก่อนทวน Dashboard (2026-12-23)**
- เหตุการณ์ที่พบ คำสั่ง frontend ใช้ NVM shim ที่ยังไม่ได้เปิดเวอร์ชัน และการทวนทางเข้า Dashboard จาก Home หาปุ่ม `Profile` ไม่พบ
- สาเหตุ พาธเริ่มต้นมีตัวเรียก NVM สำหรับเลือกเวอร์ชัน ส่วน Bottom Menu render ป้ายภาษาอังกฤษ `ME`
- วิธีปฏิบัติ เรียก `node.exe` จากเวอร์ชันที่มีอยู่ใน `nvm/installs` และอ่าน accessible name จากองค์ประกอบต้นทางก่อนเขียนตัวเลือกใน browser harness

**ส่งลำดับอันดับให้โปรแกรมอ่านหน้าจอเมื่อซ่อน marker ของรายการ (2026-12-23)**
- เหตุการณ์ที่พบ การตรวจ Dashboard รอบแรกพบว่าตัวเลขอันดับแสดงในภาพ แต่อ่านไม่ได้จาก accessibility tree
- สาเหตุ CSS reset ซ่อน marker ของ ordered list และองค์ประกอบตัวเลขที่วางแทนถูกกำหนด `aria-hidden`
- วิธีปฏิบัติ ส่งเลขอันดับพร้อมป้ายภาษาที่เลือกใน accessibility tree และทดสอบทีละภาษาด้วย snapshot ของแถวจริงเมื่อวาด marker เอง

**ตรวจอักขระในข้อมูลก่อนส่งออกด้วย psycopg (2026-12-12)**
- คำสั่งตรวจนับในธุรกรรมอ่านอย่างเดียวหยุดที่รูปแบบ LIKE ซึ่งมีเครื่องหมายเปอร์เซ็นต์
- การส่ง SQL ผ่าน exec_driver_sql ทำให้ไดรเวอร์อ่านเครื่องหมายเปอร์เซ็นต์เป็นจุดแทนค่า
- ใช้พารามิเตอร์ของไดรเวอร์หรือใช้ strpos สำหรับการนับอักขระตรงตัว แล้วทวนผลในธุรกรรมอ่านอย่างเดียวอีกครั้ง

**เทียบผลทดสอบกับ commit ฐานของวัตถุดิบกลาง (2026-12-12)**
- รอบแรกของการทดสอบสำเนา ingredientPayload จบก่อนรันเคสเพราะขาด expiry.js
- ไฟล์ translations.js นำเข้า notificationPresentation.js ซึ่งอ้างถึง expiry.js อีกชั้น
- ตรวจการนำเข้าไฟล์ต่อเนื่องทุกชั้นของชุดทดสอบในสำเนา แล้วเทียบชื่อเคสที่ล้มจริงกับรุ่นฐานก่อนสรุปผล

**คำกว้างในตำรับเดิมต้องดูบริบท (2026-12-12)**
- ข้อเสนอแรกใช้หอมแดงและน้ำมันถั่วเหลืองเหมือนกันทุกเมนูในกลุ่มคำกว้าง และพักน้ำส้มในน้ำราดเพราะพบมะขามในขั้นล้างปลา
- การจัดกลุ่มตามคำอย่างเดียวทำให้มองข้ามหน่วย วิธีปรุง และหน้าที่ของวัตถุดิบในแต่ละขั้น
- ตรวจชนิดที่ระบุ หน่วย และวิธีใช้แยกตามแถวก่อนใช้ค่าตั้งต้นของผู้ใช้ คงชื่อเดิมกับชื่อขยายไว้ในสูตร และตรวจช่องพลังงานและสารอาหารจริงแม้ทะเบียนมีรหัสแล้ว

**ตรวจต้นฉบับเมนู PyThaiNLP (2026-12-12)**
- การตรวจครั้งแรกหยุดเมื่อเทียบ SHA-256 ของไฟล์ Excel กับค่า SOURCE_SHA256
- ตัวนำเข้าคำนวณจากคู่ชื่อและข้อความ 159 แถวที่อ่านแล้ว รูปแบบไฟล์ Excel จึงให้ค่าแฮชคนละชุด
- ใช้ read_workbook และขั้นตรวจของตัวนำเข้าเพื่อตรวจข้อมูลชุดเดียวกัน แล้วเทียบข้อความและวิธีทำของร่างกับต้นทางแยกอีกครั้ง

**ตรวจชื่ออ้างอิง USDA ซ้ำกับไฟล์ต้นทาง (2026-12-12)**
- การค้นด้วยรหัสในฐานเดิมแสดง galangal สำหรับขิง 169231 และ pork belly (chashu) สำหรับหมูสามชั้นดิบ 167812
- ฐานเดิมเก็บชื่อที่เคยใช้เทียบอาหารไว้กับรหัสของแหล่งที่มีชื่อและสภาพอาหารต่างกัน
- เทียบชื่อ ชนิดและการเตรียมกับไฟล์แหล่งจริงเมื่อเสนอระเบียนเพิ่ม พักรหัสที่ขัดกัน ห้ามนำชื่อจากฐานเดิมไปใช้กับวัตถุดิบใหม่โดยดูรหัสอย่างเดียว

**ตรวจลำดับขั้นหลังเสิร์ฟในสูตรที่สร้าง (2026-12-12)**
- สูตรราเมนรอบหนึ่งผ่านตัวตรวจทั้งที่จัดเสิร์ฟเส้นก่อนเติมน้ำซุปและเสิร์ฟซ้ำ
- ตัวตรวจเดิมตรวจการใช้วัตถุดิบและขั้นปรุง แต่ไม่ได้ติดตามเป้าหมายที่ถูกเสิร์ฟแล้วเมื่อมีการเติมหรือปรุงรสภายหลัง
- ให้ตรวจเป้าหมายที่เสิร์ฟแล้วในแผนขั้นตอน ปฏิเสธการเติมหรือปรุงรสเป้าหมายนั้นหลังเสิร์ฟ และทดสอบการเสิร์ฟเครื่องเคียงแยกจากอาหารจานหลักด้วย

**ทดสอบการเปลี่ยนชื่อวัตถุดิบตลอดเส้นทางสร้างสูตร (2026-12-12)**
- หลังเชื่อม 67 แถว My Fridge เลือกได้ครบ แต่ตัวตรวจผ่านเพียง 4/9 เมนู พบกรณีจำลองที่ขาดขั้นปรุงแล้วผ่าน และการค้นโภชนาการจากชื่อไม่ตรงกับรหัสของสูตรต้นแบบ
- สาเหตุคือชื่อเฉพาะที่ใช้ในทะเบียนไม่อยู่ในกลุ่มชื่อสำหรับตรวจวิธีทำและชื่ออาหาร อีกทั้งการสร้างสูตรค้นโภชนาการตามชื่อแยกจากรหัสอ้างอิงของทะเบียน
- ให้เทียบทั้งชื่อเดิมและชื่อเฉพาะกับกรณีที่ต้องผ่านและต้องถูกปฏิเสธ ตรวจขั้นปรุง สารก่อภูมิแพ้ รหัสอ้างอิง หน่วย และแหล่งโภชนาการรายแถวก่อนขยายเมนู ตรวจผลใน History และแยกจำนวนครั้งที่ AI ตอบออกจากจำนวนสูตรที่ระบบยอมรับ

**ตรวจชื่อที่ใช้ส่งเข้าตัวตรวจสารก่อภูมิแพ้ (2026-12-12)**
- ตอนซ้อมเชื่อมเมนู คำว่า “โชยุ” เดี่ยว ๆ ไม่ทำให้ตัวตรวจพบถั่วเหลืองหรือกลูเตน
- สาเหตุคือการตรวจข้อความไม่มีข้อมูลส่วนประกอบจากรหัส USDA 174277 และชื่อสั้นไม่ตรงกับคำที่ตรวจ
- ให้ทดสอบชื่อที่จะถูกส่งจริงก่อนเชื่อม และระบุส่วนประกอบที่มีหลักฐานในชื่อเฉพาะเมื่อจำเป็น เก็บชื่อสั้นเป็นคำค้น ตรวจคำย่อและชื่ออื่นแยกก่อนอ้างผลครอบคลุม

**ตรวจ Docker Desktop ก่อนสำรองฐาน local (2026-12-12)**
- สิ่งที่เกิดขึ้นคือสคริปต์สำรองหยุดก่อนอ่านฐานเมื่อหา dockerDesktopLinuxEngine ไม่พบ
- สาเหตุคือ Docker Desktop ปิดอยู่ แม้เคยตรวจว่า container ใช้งานได้ในรอบก่อน
- ให้ตรวจสถานะ engine ก่อน ตามด้วยรหัส container, volume, health และ revision เดิม แล้วจึงสำรองและซ้อมกู้

**ตรวจการส่งไฟล์ก่อนซ้อมกู้ PostgreSQL (2026-12-12)**
- สิ่งที่เกิดขึ้นคือการสำรองครั้งแรกจบที่ขั้นตรวจ archive จึงยังไม่มีการแก้ฐาน
- สาเหตุคือฟังก์ชันรับผลจาก Docker ไม่ได้ส่งต่อ stdin ของไฟล์ไบนารีให้ pg_restore
- ให้ส่งต่อ stream แบบไบนารี ตรวจรายการใน archive และยืนยันการกู้ในฐานแยกก่อนนำข้อมูลเข้า ครั้งนี้ซ้อมกู้สำเร็จด้วยไฟล์ใหม่ เก็บไฟล์แรกแยกไว้ตามกติกาห้ามลบ

**ตรวจความสมเหตุสมผลของข้อมูลผลิตภัณฑ์ก่อนเสนอใช้ (2026-12-12)**
- สิ่งที่พบคือสำเนาโภชนาการโนริ USDA 1662188 มีโปรตีนกับคาร์บรวม 114.28 กรัมต่อ 100 กรัม
- ต้นเหตุที่ทำให้รายการผ่านการคัดเบื้องต้นได้คือการดูแค่ชื่อและการมีค่าครบสี่ช่องยังตรวจข้อขัดแย้งของปริมาณไม่ได้ ส่วนสาเหตุเชิงตัวเลขยังไม่ยืนยัน
- ให้ตรวจฐานปริมาณ น้ำหนักต่อเสิร์ฟ และค่ารวมเทียบกับฉลากก่อนอนุมัติ พักรายการที่ขัดแย้งและอย่าแก้ตัวเลขด้วยการเดา

**ทวนถ้อยคำกับ action ที่ Gemini เลือกได้หลายแบบ (2026-12-10):**
- สิ่งที่เกิดขึ้น: การทวนสลัดจากผลเดิมได้ถ้อยคำครบสามจุด แต่คำตอบจริงใหม่ตรงเพียงขั้นคลุก
- สาเหตุ: ตัวประกอบข้อความสองจุดอาศัย `slice` และ `season` ขณะที่ Gemini เลือก `cut` และรวมเครื่องปรุงใน `add`
- วิธีปฏิบัติ: บันทึก action และรหัสจริงคู่กับข้อความแสดงผล แล้วทดสอบรูปแบบ action ทางเลือกก่อนสรุปว่าถ้อยคำจะขึ้นทุกครั้ง

**อ่านรหัสเป้าหมายร่วมกับขั้นก่อนหน้าเมื่อเขียนชื่อส่วนผสม (2026-12-10):**
- สิ่งที่เกิดขึ้น: หลังรวมคีนัวและผักแล้ว ขั้นต่อมายังแสดง “ปรุงรสเคล” เพราะใช้ชื่อจากรหัสเป้าหมายเพียงตัวเดียว
- สาเหตุ: รหัสเคลชี้ไปที่ส่วนผสมที่รับการเติม แต่ตัวประกอบประโยคใช้ชื่อเดิมโดยไม่อ่านว่าขั้นก่อนหน้ารวมอะไรไปแล้ว
- วิธีปฏิบัติ: ทดสอบข้อความทั้งก่อนและหลังการรวมกับวัตถุดิบจริง และตรวจรหัสเป้าหมายจากแผนเดิมแม้ข้อความใช้ชื่อส่วนผสมรวม

**แยกตัวกลางในการประกอบประโยควิธีทำ (2026-12-10):**
- สิ่งที่เกิดขึ้น: สูตรสลัดจาก Gemini ผ่านตัวตรวจแต่ขั้นต้มบอกให้คีนัวและน้ำเปล่า “สุกทั่วถึง”
- สาเหตุ: แม่แบบขั้นต้มใช้คำว่า “สุก” กับรายชื่อวัตถุดิบทั้งหมดในขั้น รวมถึงน้ำที่ใช้ต้ม
- วิธีปฏิบัติ: ใช้ผลจริงตรวจบทบาทของวัตถุดิบในประโยค ทดสอบต้มอาหารในน้ำและต้มน้ำอย่างเดียว แล้วตรวจซ้ำว่ารหัสวัตถุดิบยังครบ

**เทียบรหัสเครื่องปรุงกับชื่อที่ประกาศในคำตอบจริง (2026-12-10):**
- สิ่งที่เกิดขึ้น: สูตรสลัดจาก Gemini ระบุพริกไทยทั่วไปในรายการวัตถุดิบ แต่ขั้นปรุงรสใช้รหัสพริกไทยดำ ทำให้สูตรไม่ผ่านตัวตรวจ
- สาเหตุ: คำตอบจาก Gemini ใช้ชื่อและรหัสคนละวัตถุดิบ แม้ทั้งสองชื่อเป็นตัวเลือกที่ใช้ได้
- วิธีปฏิบัติ: อ่านรหัสจากทะเบียนของคำขอนั้นแล้วเทียบกับชื่อที่ตัวแยกวัตถุดิบอ่านได้ เก็บคำตอบเดิม และตรวจสมมติฐานด้วยสำเนาแบบ offline ก่อนตัดสินใจเรียก Gemini ใหม่

**ตรวจผู้ใช้ข้อความวิธีทำและขอบเขต fixture ก่อนแก้ถ้อยคำ (2026-12-10):**
- สิ่งที่เกิดขึ้น: ข้อความเสิร์ฟที่ย่อมากเกินไปทำให้ขั้นที่มีของโรยหน้าขาดชื่ออาหารหลัก คลิปสาธิตเดิมจับรายการที่ไม่มีช่องว่างรอบ “และ” ไม่ได้ อีกทั้งการตรวจหน้าแจ้งเตือนครั้งแรกเริ่มจาก Home และรอปุ่มกลับในหน้าที่ยังไม่ได้เปิด
- สาเหตุ: ประเมินข้อความจากมุมของตัวประกอบประโยคเพียงจุดเดียว และอาศัยชื่อของ fixture เพื่อเดาหน้าเริ่มต้น
- วิธีปฏิบัติ: ทดสอบคำสั่งพร้อมของเคียงและกฎอ้างอิงด้วยชุด workflow เดิม ตรวจตัวจับคลิปกับทั้งข้อความใหม่และประวัติ และเปิดหน้าจริงจากหน้าตั้งต้นของ fixture ก่อนวัดตำแหน่ง

**เก็บคำกำกับเมื่อดึงปริมาณจากวิธีทำ (2026-12-10):**
- สิ่งที่เกิดขึ้น: ผลตรวจร่างครั้งแรกดึงปริมาณน้ำตาลของสลัดหมูกรอบจากวิธีทำและตัดคำว่า “พูน” ออก
- สาเหตุ: กฎค้นหลักฐานจบที่ชื่อหน่วยและเก็บเฉพาะข้อความที่ match
- วิธีปฏิบัติ: เก็บข้อความรอบปริมาณพร้อมคำกำกับ เช่น “พูน” และ “ปาด” ตรวจตัวอย่างกับต้นฉบับ และให้แอดมินยืนยันก่อนกรอกค่าลงร่าง

**ตรวจเศษงานทดลองด้วย lint จากชุดที่จะ commit (2026-12-04):**
- สิ่งที่เกิดขึ้น: commit Admin มีตัวแปรของหน้าตั้งเป้าสารอาหารติดมาสามบรรทัด โดย build และเทสยังผ่านส่วนที่เกี่ยวข้อง
- สาเหตุ: ตรวจ lint ใน workspace ที่ตัวแปรถูกใช้งานอยู่ และคัดส่วนที่เกี่ยวข้องด้วยเลขบรรทัดโดยไม่ได้อ่านทุกบรรทัดที่คัด
- วิธีปฏิบัติ: อ่าน diff ที่จะ commit ตามตัวฟีเจอร์ แล้วรัน lint ในสำเนาเดียวกับที่ใช้ทดสอบและ build

**ตรวจตัวสินค้าก่อนบันทึกฉลากครั้งแรก (2026-12-04):**
- สิ่งที่เกิดขึ้น: ร่างแรกเทียบฉบับฉลากที่ยังเป็น null ทั้งสองฝั่ง จึงอาจรับฉลากหลังอีกอุปกรณ์เปลี่ยนบาร์โค้ด
- สาเหตุ: เลขฉบับฉลากวัดการแก้ตัวเลข แต่การผูกสินค้าเปลี่ยนได้แม้ฉลากยังว่าง
- วิธีปฏิบัติ: ตรวจฉบับฉลากและตัวระบุสินค้าจากข้อมูลก่อนเปิดฟอร์มใน transaction เดียวกัน ทดสอบกรณีไม่มีฉลากแล้วมีอีกอุปกรณ์เปลี่ยนสินค้า และโหลดข้อมูลล่าสุดก่อนให้ผู้ใช้ทบทวนร่าง

**ตรวจตำแหน่งจริงเมื่อแยกบางส่วนของไฟล์เพื่อ commit (2026-12-04):**
- สิ่งที่เกิดขึ้น: patch แบบไม่มีบรรทัดบริบทที่คัดเฉพาะส่วน Admin ใส่คำแปลไว้หลังขั้นตอนสร้างดัชนีคำแปล และย้ายข้อความเตือนออกจากการ์ดที่ตั้งใจไว้
- สาเหตุ: ตำแหน่งในไฟล์ฝั่งผลลัพธ์รวมจำนวนบรรทัดที่เพิ่มจากงานทดลองซึ่งอยู่นอก commit
- วิธีปฏิบัติ: ใช้บรรทัดบริบทหรือประกอบจากตำแหน่งต้นฉบับใน HEAD แล้วตรวจ diff ทั้งสองฝั่งและทดสอบจากสำเนาที่ส่งออกจาก index ก่อน commit

**ทดสอบการปัดบนจอสัมผัสจริงในเบราว์เซอร์ (2026-12-04):**
- สิ่งที่เกิดขึ้น: การย้าย pointer capture จากรูปแบนเนอร์ไปยังกรอบสามารถทำให้การปัดถูกยกเลิกตั้งแต่เริ่มลาก
- สาเหตุ: เหตุการณ์ `lostpointercapture` จากรูปลอยขึ้นมาถึงกรอบ และตัวจัดการเดิมถือว่ากรอบเสียการจับ pointer
- วิธีปฏิบัติ: ตรวจว่าเหตุการณ์มาจากกรอบที่จับ pointer ก่อนยกเลิกการลาก แล้วทดสอบด้วย touch events ในเบราว์เซอร์ ทั้งการปัดและการกดลิงก์

**ตรวจเจ้าของฟอร์มและบันทึกล่าสุดเมื่อรายงานหรือสรุปผล (2026-12-04):**
- สิ่งที่เกิดขึ้น: ร่างรายงานแรกยึดคุกกี้ตอนกดส่ง จึงอาจบันทึกรายละเอียดจากแท็บเก่าภายใต้บัญชีที่เพิ่งสลับ และการโหลดใหม่หลังชน version อาจคงบันทึกภายในเก่าไว้โดยไม่มีข้อความกำกับ
- สาเหตุ: UI มี state ของแบบฟอร์มที่อาจอยู่ข้ามการเปลี่ยนบัญชีหรือการทำงานจากอีกหน้าจอ
- วิธีปฏิบัติ: ส่ง ID ของบัญชีที่เปิดฟอร์มให้เซิร์ฟเวอร์ตรวจพร้อมคุกกี้ และแสดงบันทึกสองฉบับให้เลือกเมื่อข้อมูลฝั่งเซิร์ฟเวอร์เปลี่ยนระหว่างที่ผู้ใช้แก้บันทึกเดียวกัน

**อ่านแถววัตถุดิบพร้อมเลขฉบับ และตรวจว่าร่างอ้างฉบับใด (2026-12-04):**
- สิ่งที่เกิดขึ้น: ร่างช่วง 2 อ่านเลขฉบับกับวัตถุดิบคนละคำสั่ง และยอมเผยแพร่ร่างที่บันทึกไว้ก่อนแอดมินอีกคนยืนยันเปลี่ยนตัวแทน
- สาเหตุ: PostgreSQL แบบ read committed อาจให้ข้อมูลคนละฉบับในสองคำสั่ง และ version ของร่างเดิมตรวจได้เพียงการแก้ร่าง
- วิธีปฏิบัติ: อ่านฉบับและแถวประกอบพร้อมกัน บันทึกเลขฉบับที่เป็นฐานของร่าง และทดสอบว่าร่างเก่าต้องทบทวนก่อนเผยแพร่

**ตรวจลำดับล็อกของบัญชีและการรอบน event loop (2026-12-03):**
- สิ่งที่เกิดขึ้น: ร่างแรกของ Admin เพิ่มการรอล็อกแถวผู้ใช้ใน async handler และทำให้รีเซ็ตรหัสผ่านอาจล็อก refresh token คนละลำดับกับการระงับ
- สาเหตุ: พิจารณาการแข่งขันระหว่างระงับกับ refresh ก่อนตรวจว่า OTP ถือ user lock ขณะรออีเมล และรีเซ็ตรหัสผ่าน flush แถวผู้ใช้หลังอัปเดต token
- วิธีปฏิบัติ: ก่อนเพิ่ม row lock บัญชี ให้ไล่ทุกเส้นทางที่ถือ user lock ข้าม await ย้าย blocking wait ไป thread pool และล็อกผู้ใช้ก่อนอัปเดต refresh token ในทุก transaction ที่แตะทั้งสองตาราง

**แยกสูตรที่สร้างแล้วออกจากเมนูต้นแบบในตัวอย่าง (2026-12-03):**
- สิ่งที่เกิดขึ้น: ตัวอย่างประวัติระบุว่าผู้ใช้แก้ปริมาณน้ำปลาเอง ทั้งที่ผู้ใช้แก้เนื้อหาสูตรที่ Gemini สร้างแล้วไม่ได้
- สาเหตุ: สับสนระหว่างการเลือกข้อมูลก่อนสร้างสูตรกับการแก้ผลลัพธ์หลังสร้าง
- วิธีปฏิบัติ: ตรวจจุดบันทึกประวัติและระบุผู้กระทำในตัวอย่างให้ตรงว่า Gemini สร้างสูตร ระบบเก็บผลครั้งนั้น และแอดมินแก้เมนูต้นแบบได้ภายหลัง

**Verify the visible time format on a 12-hour device (2026-12-02):**
- What happened: the fridge stored and notified at 18:30, but its time input displayed 06:30 PM on a device using a 12-hour clock.
- Root cause: the browser chooses the presentation of a native time input independently of the application's stored time string.
- Correct behavior: check the visible hour and minute choices in a browser configured for a 12-hour locale when the product requires a 24-hour clock.

**Keep serializer fixtures aligned with nullable model fields (2026-12-02):**
- What happened: after adding optional fridge expiry times, the full backend suite found an image serializer test whose ingredient fixture lacked `expiry_time`.
- Root cause: the test constructs a `SimpleNamespace` by hand, so it does not receive the ORM model’s default null value.
- Correct behavior: when extending a public serializer, find its hand-built fixtures, set the new field to its legacy value, and run the full offline suite.

**Use known sandbox browser fixtures and rendered labels (2026-11-28):**
- what happened: the notifications preview started Vite but a sandboxed request to loopback was denied. The first offline browser run then timed out looking for the Thai generation button.
- root cause: the loopback probe repeated an environment limitation already recorded below, and the automation used the translation lookup text instead of the rendered Thai label.
- correct behavior: reuse the offline bundle and request interception for visual previews in this sandbox. Check the translation output or visible accessible name before selecting a localized control.

**Inspect utensil shape and contact across a cooking clip (2026-11-28):**
- what happened: the first H1 clip passed media and playback checks, but the user flagged that the knife looked odd.
- root cause: the knife faced away from the viewer and the drawn blade narrowed as it contacted the vegetable, obscuring both the chef's-knife profile and the cutting motion.
- correct behavior: keep a recognizable utensil silhouette as it moves. Review encoded frames before, at, and after contact to check the shape, contact line, and visible result before replacing the app's clip asset.

**Resolve bundled test tools before running offline media playback checks (2026-11-28):**
- what happened: the Cooking clip browser check first failed to import Playwright and then Chrome reported `ERR_NETWORK_ACCESS_DENIED` for the Vite loopback URL.
- root cause: bundled `node.exe` runs from `node/bin` with Playwright beside `bin`, and starting Vite under the sandbox does not establish that a sandboxed Chrome can connect to localhost.
- correct behavior: resolve the Playwright module from the bundled Node root before launching Chrome. If loopback is denied, serve the local test bundle and media through browser request interception, and verify the separate production build and video decoding directly.

**Scope late authentication retries and media checks to the feature (2026-11-27):**
- what happened: the first preference handlers accepted a stale tab's request after its cookies switched accounts, and the first clip asset imports broke the existing CommonJS recipe-card fixtures.
- root cause: the client owner check ran outside the shared cookie retry, and Vite processed the media URL imports that the Node-based fixture did not understand.
- correct behavior: bind the preference request's expected account to the authenticated cookie on the server before any read or write. Verify media in the new feature and the existing fixture/build paths. Keep video and caption URLs lazy and scope `aria-expanded` checks to the intended control.

**Check the callers of ingredient alias maps before promoting reference names (2026-11-19):**
- what happened: the first in-memory alias draft passed focused validation but the offline suite found Thai chicken-egg instructions rendering in English, a curvature apostrophe rejected in generated ingredient lines, and changed prompt bytes.
- root cause: recipe identity maps also feed Thai display, generated text validation, and generation guidance; the focused validation did not cover those callers.
- correct behavior: trace every consumer of the alias maps. Preview identity, rendered Thai, generated text grammar, and the prompt before modifying source. Keep the prompt snapshot strict by removing only the reviewed wording in the assertion and leave incompatible spellings pending.

**Read the proposed manifest in alias previews (2026-11-19):**
- what happened: the in-memory preview passed while the full suite against source caught the B11 alias count regression. The expanded check also caught that `potatoes` omitted the raw-weight assumption shown for `potato`.
- root cause: the preview fed proposed entries to the importer but left file-backed tests on the original manifest, and the calculator has a named exception for this source.
- correct behavior: run file-backed manifest tests against the proposed manifest before review. Check nutrition amounts, status, and reason parity against the old alias, including source-specific exceptions, before the DB transaction.

**Keep canonical seed quantities separate from free-text parser assumptions (2026-11-18):**
- what happened: the first chashu source-preview assertion failed because `pork belly (chashu) 60 กรัม` is unparsed by the current free-text grammar, before the intended metadata comparison.
- root cause: treated a canonical seed name with parentheses as a supported generated ingredient line instead of using the explicit quantities already stored for the base recipe.
- correct behavior: inspect parser output at the failing boundary, use `compute_quantities_nutrition` for seed gram records, and test generated text with supported syntax separately. Record the parenthesized-name parser limitation as separate scope; do not bypass it and claim end-to-end text coverage.

**Bound live previews and filter candidates by every alias owner (2026-11-18):**
- what happened: a read-only nutrition preview waited on the stopped PostgreSQL container without a connection timeout; the source-review precondition then caught an already-owned ต้นหอม alias in a manually selected candidate list before any API call or write.
- root cause: database readiness and each candidate's actual alias-owner state were assumed from earlier session context rather than rechecked.
- correct behavior: verify the named container is healthy, use a bounded process-only connection timeout, inspect every proposed alias owner, and retain existing owners before source API requests or write plans. Abort the candidate batch on an unexpected owner; never silently remap it.

**Check reference-family additions against accepted dish contexts (2026-11-18):**
- what happened: the process-only reference proposal passed its focused new cases, but the existing backend suite caught a rejection of Pork steak made with minced pork.
- root cause: adding generic steak and masking pork steak imposed a meat-cut assumption on an existing dish-name rule.
- correct behavior: run the existing recipe-context regressions against proposed vocabulary before source edits; remove a speculative reference or mask that narrows an accepted dish context unless that behavior change is explicitly reviewed. Preserve the original fixture and failed evidence.

**Capture live-generation validation evidence before retrying (2026-11-18):**
- what happened: the first protein-target live request exhausted three generation attempts but its receipt had only provider usage, so a separate diagnostic call was needed to recover a rejection reason. Later responses exposed a false title rejection for firm tofu.
- root cause: the smoke harness measured the external provider boundary without observing the existing `attempts_log` returned by the validation runner.
- correct behavior: capture the runner's attempt status/reason and dedicated synthetic recipe responses in local receipts on the first live request; inspect or replay them offline before spending another provider request. Preserve failed receipts and keep source validators intact during diagnosis.

- 2026-11-18 recurrence of bounded-read/path lesson: resumed inspection guessed two module paths and requested combined excerpts that truncated. Discover exact files using `rg --files`, read only the named symbols, and cap requested source lines before running the command.

- 2026-11-14 · การเพิ่มเป้าโปรตีนทำให้เทสต์ handler สองฟอร์มล้ม เพราะ fixture ที่ดึง handler ออกจาก component ไม่มีตัวแปร `proteinTargetValue` ที่เพิ่มใน scope ให้ค้น fixture ที่รัน handler ด้วย context จำลองและเพิ่มกรณีค่าเว้นว่าง ค่าผิด และค่าถูกก่อนตรวจชุดเต็ม

- 2026-11-14 · preview alias มันฝรั่งครั้งแรกอ่าน `updated_at` ที่ไม่มีในตาราง จึงล้มก่อนเห็น snapshot สาเหตุคือเดาคอลัมน์ตาม convention ให้ใช้ schema ที่ตรวจแล้วหรือ `to_jsonb(row)` สำหรับสร้าง hash และยืนยัน read-only transaction ใหม่ก่อนรายงานผล
- 2026-11-14 · รอบ regression แรกหลังเพิ่ม mL ล้มเพราะ assertion เดิมยังจัด `ml` เป็นหน่วยที่ต้องปฏิเสธ ให้ค้นทั้ง positive และ negative fixtures ของค่าที่เปลี่ยน เปลี่ยนกรณีที่เข้าข้อกำหนดใหม่โดยคงตัวอย่างหน่วยนอกขอบเขตไว้

- 2026-11-14 · การไล่ Nutrition Engine ใช้ Bash brace expansion ใน PowerShell จึงอ่าน source ไม่สำเร็จ สาเหตุคือใช้ไวยากรณ์ข้าม shell ให้ระบุ path แยกแต่ละไฟล์แล้วรันซ้ำก่อนใช้ผลค้นหา

**Preserve calculation units and session boundaries when adding recipe evidence (2026-11-13):**
- what happened: the first fridge nutrition integration changed a grams-based helper to take a scaling factor and added a session close to legacy generation requests. The nutrition activation and personalization suites caught both. The History integration fixture also tried an item GET before switching to the existing list endpoint. Default-sandbox HTTP verification stalled on Windows loopback; the guarded host run supplied the real results.
- root cause: missed a caller outside the immediate calculator and treated a no-selection branch as if it had opened a transaction. Assumed a History route instead of reading its contract.
- correct behavior: search all source and test callers before changing the units of a helper, keep existing gram semantics behind an explicit scaled accumulator, close a new read transaction only when the branch queried, and bind API assertions to the implemented routes. Keep provider/persistent DB guards on Windows host test runs.

**Bound diagnosis reads and bind every path to its command cwd (2026-11-04 recurrence):**
- what happened: nutrition-log diagnosis requested whole project records and oversized combined excerpts, producing truncation; guessed module paths and root-relative reads from backend cwd also failed. Narrow source reads and offline calculator checks subsequently supplied the evidence.
- what happened (2026-11-12): the post-exam status review again truncated a whole-spec read and combined excerpts; a Windows path glob also failed. Narrow heading/line searches and the fresh frontend summary supplied the status evidence.
- root cause: output limits were mistaken for bounded input, and path discovery/cwd checks were skipped.
- correct behavior: read current spec excerpts and targeted lessons first; discover exact module paths from imports or scoped rg before reading, calculate each path relative to the command workdir, and cap aggregate requested excerpts before execution. Never count truncated reads or failed path probes as complete evidence.

**Keep ngrok credentials setup proportional to the user's request (2026-11-04):**
- what happened: prepared an interactive credential window, but user hit a window problem and asked to only add a key in env. Initial download DNS, an incomplete test venv and guessed repository path also failed; existing complete venv and reviewed host download subsequently worked.
- root cause: added orchestration before establishing the user's preferred credential path and assumed conventional module/runtime locations.
- correct behavior: add NGROK_AUTHTOKEN to the existing approved local env, let the user fill it, and pass it only in the agent environment. Discover caller paths and use verified complete dependencies; stop dependent download actions on first failure. Verify the actual ngrok public URL/routing and exact Origin policy; do not equate a running tunnel with authenticated or physical-camera acceptance. If automatic review rejects public exposure, report it and obtain the requested specific authorization before retrying.

**Use PowerShell literal paths and the verified Node runtime (2026-11-04 ngrok setup):**
- what happened: a read-only search used Bash brace expansion and failed at PowerShell parsing; eslint.cmd later failed because the ambient Node shim had no active version. No install or backend mutation occurred. Explicit file arguments and the already installed bundled node.exe completed the checks.
- root cause: assumed shell expansion and executable-shim readiness rather than the observed PowerShell/runtime environment.
- correct behavior: pass explicit PowerShell file paths, use the verified existing Node executable for direct JS tooling when the ambient shim fails, and retain first attempts as failures. Never install Node, change global versions or treat tool-launch failure as a source lint result.

**Bound config-task context reads (2026-11-04 recurrence):**
- what happened: initial full spec/MEMORY reads and a later combined source read exceeded output budgets during the exam-day Gemini config task; a literal .env wildcard also failed in PowerShell. No secret file values were printed.
- root cause: requested unbounded project records and too many source excerpts; assumed shell wildcard behavior.
- correct behavior: read small current spec/MEMORY excerpts and exact source symbols, discover env paths with rg --files --hidden, and inspect secret configuration through presence/selection assertions only. Never treat truncated output as a complete read.


**Clear individual translate when freezing fixed screenshot layers (2026-11-03):**
- what happened: Add Ingredient's fixed controls were missing in a transformed iframe capture. Static native-style copies initially shifted left by half their width because clearing transform left Tailwind's separate translate property active. A0.1pxbounds assertion also rejected valid430.2pxsubpixel bounds. The initial virtual canvas camera failed; static replacement succeeded. Combined source reads again exceeded output bounds.
- root cause: fixed compositing and individual CSS transforms were treated as ordinary layout; exact integer bounds and virtual-camera initialization were assumed. Excess source was requested before bounding it.
- correct behavior: for stills only, copy native fixed controls at measured bounds, clear both transform and translate on the copied root, then verify the complete image and use1pxrounding tolerance. Keep production components unchanged. Prefer the user-authorized static illustration over virtual-camera debugging when the task is presentation imagery; label lookup/nutrition as synthetic. Read only the exact source sections needed and never count truncated output as complete evidence.

**Bound demo-planning reads before requesting output (2026-11-03 recurrence):**
- what happened: full spec/MEMORY reads and subsequent overlarge aggregate source excerpts were truncated while preparing the demo speaking plan; usable screen/nutrition evidence was recovered with narrower excerpts.
- root cause: output caps were used as if they bounded the requested source, repeating the existing large-read failure.
- correct behavior: request only a small current spec range and targeted source symbols, budget the combined output before calling tools, and narrow each follow-up; never treat truncated output as a complete read.

**Count nested PDF outline entries recursively (2026-11-03):**
- what happened: the first PDF text/outline check failed at an assertion requiring14top-level outline entries, although the generated guide contained all14sections below its document heading. Recursive inspection found71outline entries and passed; the PDF did not need changing.
- what happened: a later post-move verifier mistyped the copied SHA256 as65hex characters and failed; the move command's computed before/after hashes had already matched. Correcting the verifier to the original64-character hash passed with unchanged Markdown/PDF.
- what happened: exact raw extracted-string comparisons missed function names because PDF extraction inserts whitespace or returns compatibility ligatures. NFKC and whitespace normalization found all107names without changing the PDF; visual renders already showed the names intact.
- root cause: the verification assumed PdfReader.outline was a flat list rather than a nested hierarchy of headings.
- root cause: manually transcribing a hash introduced an extra character in the verifier, separate from document generation or the move.
- correct behavior: traverse nested outline lists recursively, verify expected section titles as well as text/page content, and render every page before accepting a PDF. Normalize extraction whitespace/compatibility characters for text-presence checks while retaining visual glyph checks. Capture hashes in machine-readable receipts and validate64hex characters before comparison. Preserve failed checks as verifier failures rather than rewriting a valid document to fit an assumption or typo.

**Bound aggregate source reads while documenting the demo (2026-11-02 recurrence):**
- what happened: whole spec/MEMORY reads and several multi-file source reads exceeded output budgets; searches also assumed absent frontend/services and frontend/api directories. Narrower discovered source paths and handler inventories supplied the usable evidence for the guide.
- root cause: repeated existing bounded-read guidance failure; output caps truncate results rather than making an overlarge read complete, and multiple individually bounded reads can still exceed a combined tool budget.
- correct behavior: discover actual paths first, start with current spec sections and relevant lessons, request small source ranges or symbol inventories within the total output budget, and read missing ranges separately before documenting behavior. Never treat a truncated result as complete evidence.

**Count every returned barcode when evaluating image preprocessing (2026-11-01):**
- what happened: exploratory tighter strips and grayscale/contrast variants reproduced stable wrong checksum-valid numbers on retained bottle frames. Some thresholds returned the expected code together with a wrong code; merely finding the expected value in the output would have mislabeled those cases successful. These variants were rejected, not deployed. Binary160passed the retained three-frame cohort and exact browser checks, but only for one physical product.
- root cause: cropping/binarization can change decoder output without improving label fidelity; positive-only metrics and repeated tests of the same frame hide incorrect extra results and limited coverage.
- correct behavior: compare every returned value with the independently read label, retain wrong/ambiguous/negative outcomes, and run the production transform through the actual browser and component before integration. Keep original reading and confirmation checks; never loosen checksum/line-count policy or call still-frame repetitions independent physical trials. Record calibration limits and obtain real acquisition evidence before claiming the slow-camera symptom solved.

**Check optical read correctness before optimizing acceptance speed (2026-11-01):**
- what happened: third physical report after the finder repair records0878888581023while the visible label is8858998581023. Both strings satisfy the EAN check digit. Prior replay proved one correct-frame improvement but did not test rejection of a transient, numerically valid wrong result. The application locked and forwarded the first numeric8–14-digit camera candidate.
- root cause: camera acceptance treated a single decoder result as sufficient; checksum and one positive replay do not establish label correctness. The report lacked the accepting reader/format and its post-callback image does not reproduce either code, so the optical cause/path remains unknown.
- correct behavior: require repeated matching observations with advancing playback markers from the same reader, never sum full/finder callbacks, reset confidence on conflicts/ambiguity/expiry/rewind, and keep manual entry immediate. Test a transient checksum-valid outlier followed by stable correct readings, not only successful decoding. Record raw candidate reader/format in dev-only evidence. Describe consensus as outlier mitigation; persistent wrong readings can still pass and whole-reader markers are sampled after asynchronous decoding. Never blacklist an observed value or restrict country prefixes to hide a misread.

**Capture the scan scene before the product leaves view (2026-11-01):**
- what happened: first physical diagnostic JSON records a successful camera read, but manual capture2737mslater contains only a desk/mat. The tool's separate capture action allowed losing the relevant scene. Adding automatic success capture initially also replaced an earlier deliberately captured failed scene; the new regression caught it before completion.
- root cause: treated detection metadata and a later live frame as the same evidence, then allowed two capture triggers to overwrite one another.
- correct behavior: capture at the first camera callback only if no explicit snapshot exists; preserve a manually captured scene across later callbacks. Record the trigger and separate timing, test product removal and later-success ordering, and tell users to hold an unread barcode in view for the explicit capture. Do not infer decode latency from time since playback, call a later empty scene a failed barcode frame, or equate callback-time video with the decoder's exact asynchronous input.

**Preflight camera diagnostic runtimes and preserve event origin (2026-11-01):**
- what happened: screenshot replay initially hit the NVM shim, guessed module paths and an assumed818px height instead of measured817px. Browser QA initially lacked its default executable, then hit sandbox loopback denial and host-to-sandbox timeout. First synthetic fixture check caught manual digits mislabeled as camera because a microtask cleared the submit flag between event phases; corrected handling passes the same check. One test launch also treated the writer's Blob as raw bytes.
- root cause: inferred runtime/artifact types and event ordering instead of measuring them; a ready sandbox Vite process did not establish browser reachability.
- correct behavior: use the discovered bundled runtime and installed browser, inspect image metadata and Blob types, use arrayBuffer for Blob conversion, and verify loopback transport separately. Keep camera/manual origin tied to validated submission for the widget's one-result lifetime. Retain failed runs; verify capture and origin with synthetic streams, and request the real native-frame artifact before claiming a physical scanning repair.

**Preflight verification runtimes and compare source-only baselines (2026-11-01):**
- what happened: initial frontend commands hit an unconfigured NVM shim; direct existing bundled Node ran successfully. Whole-directory lint traversed ignored historical frontend copies and reported419findings, while source-only lint reports the same4findings on candidate and HEAD. Existing backend dependencies are in backend/venv, not the alternate test environment initially probed.
- root cause: assumed PATH/runtime availability and used an unbounded lint target containing saved source copies before checking the actual environment.
- correct behavior: resolve and invoke an existing working runtime, probe its dependency imports, scope lint to shipped source, and compare failures with an unchanged HEAD export before attributing them to the candidate. Keep failed receipts; install nothing and do not weaken offline guards or assertions.

**Inspect staging after ignored-parent warnings without force (2026-11-01):**
- what happened: explicit-path git add returned1 citing ignored .impeccable/docs parents, although inspection confirmed all46intended paths were staged and no unstaged diff remained.
- root cause: git add's ignored-parent exit status was distinct from the resulting tracked/new-file index state.
- correct behavior: inspect cached paths after a failed staging command, verify the exact authorized scope, update tracked paths with git add --update and add only remaining new paths separately. Never use force flags or assume a nonzero staging command made no changes.

**Include translated accessible labels in delivery checks (2026-11-01):**
- what happened: pre-publication frontend suite had5failures versus4on HEAD; the additional failure identified the new filter remove label's missing Thai/English dictionary entry. Added only that entry; final suite has the same4baseline failures and focused76tests pass.
- root cause: a new static translation lookup was added without its COPY dictionary entry.
- correct behavior: run the existing static translation-coverage test after adding or moving translated labels, add the missing entry at the shared dictionary, and verify the full failure set against HEAD before publication.

**Bound deployment-advice inspection and discover paths first (2026-11-01 recurrence):**
- what happened: barcode-camera investigation repeated oversized combined record reads and guessed docs/data-contracts.md, a translation-test filename and an unshipped dependency source filename despite the path-discovery rule; an overly broad tmp scan also entered inaccessible historical test trees. These read-only failures did not establish a complete record read or a contract change; recovered with the current spec section, scanner source and delegated scoped inspection.
- what happened: initial whole spec/MEMORY reads exceeded output budgets; a later search assumed services/lib/api/config paths that do not exist. Repeated during gitignore maintenance with an unbounded ignored-tree search and a nonexistent root package.json. Read-only failures; no application changes.
- what happened: Git-status inspection repeated oversized spec/MEMORY reads, including a line-bounded read with long entries; subsequent compact Git checks succeeded. No application/backend edits.
- root cause: ignored existing bounded-read guidance and inferred conventional paths instead of inspecting the actual tree; line limits alone do not bound long entries.
- correct behavior: start with the current spec section and bounded topic matches, locate files before searching them, exclude tmp and copied checkouts from discovery, cap per-file and per-line output, and never treat truncated reads or missing-path searches as completed verification.

**Verify animation canvas and encoded rectangles, not only decoded frames (2026-10-31):**
- what happened: user reported transparent regions in registration media. Earlier checks verified size, duration and frame equality but omitted animation-canvas alpha. Original WebP used its encoder's transparent-black default canvas although decoded frames were opaque; original GIF already had no transparent pixels, so its exact viewer symptom remains unconfirmed.
- root cause: treated RGB source images and decoded frame checks as sufficient for every animation player; omitted container background, disposal and partial-frame compatibility. An initial metadata dump also tried to serialize binary extension data.
- correct behavior: set an explicit opaque-white WebP canvas, white-matte sources, and inspect alpha extrema for every decoded frame. For compatibility-sensitive GIF delivery, verify full frame rectangles, transparency flags and disposal from the encoded blocks; retain originals and distinguish confirmed metadata problems from unconfirmed viewer behavior. Serialize only selected scalar animation metadata when writing diagnostic JSON.

**Resolve presentation versions before assigning page numbers (2026-10-31):**
- what happened: exact-name Library lookup returned a25-page presentation, while the project record identified a newer28-page local version of the same name; inspection confirmed Q&A moves from19to22. Final review used the verified local version.
- root cause: matching a filename was insufficient to establish the user-intended current revision across Library and the project.
- correct behavior: check the project record for an explicitly identified current source, verify its page count/hash and Q&A anchor, and state the reviewed version before giving page-specific advice. Do not transfer page numbers between revisions.


**Check complete staged snapshots including previously untracked tests (2026-10-25 recipe publication):**
- what happened: full isolated tests passed, but the first complete staged whitespace check found an extra blank EOF line in the previously untracked test_gemini_keys.py. Removed only that line, verified identical AST, reran6focused tests and restaged the same32paths before committing.
- root cause: ordinary working-tree git diff checks omit untracked files, so earlier scoped checks did not inspect every line that would enter the commit.
- correct behavior: construct the complete candidate, run staged git diff --check including new files, bind staged/committed blobs to the tested manifest, and preserve unrelated work. If only EOF whitespace changes after a full run, prove identical AST and run focused checks; never suppress the staged error or report an interrupted check as passing.

**Represent cooking medium and transfer explicitly without dropping food references (2026-10-25):**
- what happened: a real schema-compliant basil recipe rendered oil as food being fried and omitted taking the eggs out before the next oil-heating/pork cycle. Automatic3/3acceptance did not reveal these wording/transition gaps.
- root cause: one positive ingredient list was rendered uniformly, and the closed action set had no explicit set-aside operation or bounded check for a fresh oil-heating cycle with food still present.
- correct behavior: render reviewed oil identities as media while retaining their IDs/amounts for safety and nutrition, require explicit set_aside/serving references before an ambiguous new oil-only heat cycle, and check this quality rule after Allergy. Remove only explicitly transferred IDs, preserve direct sequential/explicit-food reheating, and label the unnamed-pan/mixture limits instead of claiming full kitchen-state validation. Replay originals separately from authored repairs and never silently rescore historical live outcomes.

**Aggregate per-step ingredient uses when auditing a whole recipe (2026-10-25 live recheck):**
- what happened: the temporary audit checked expected pork/egg identities against instruction_uses(recipe)[0], which contains only the first crushing step, so it failed despite valid later positive references. Correcting that assertion made all three actual-output audits pass without changing any original/model/production output.
- root cause: treated a list of per-step ingredient lists as a flat recipe-wide result without reading the helper's return contract.
- correct behavior: inspect instruction_uses before consuming it and flatten all step lists for whole-recipe coverage assertions; keep first-step checks only for actual first-step requirements. Distinguish a harness assertion failure from a provider or production-validation failure.

**Retain guards when Windows async verification needs host execution (2026-10-25 recurrence):**
- what happened: the default-sandbox full run showed errors then stalled; the focused Allergy run timed out at60seconds in Windows socket._fallback_socketpair accept while TestClient was creating its event loop. Neither run supplied a completed test receipt. The full sandbox run was interrupted; reviewed host execution of the same verification code completed1093tests/1091pass/2skip, guard0 and exit0.
- root cause: sandbox restrictions can block Windows internal loopback setup even when the repository guard permits that internal socketpair; this repeats the documented17-Oct harness failure and is not evidence of a schema or Allergy regression.
- correct behavior: capture the traceback, label interrupted/timed-out runs incomplete, and rerun the unchanged bounded offline wrapper with reviewed host execution. Keep real API keys cleared and external-network/non-SQLite guards enabled; verify the host run's actual summary and exit code before claiming regression success.

**Verify provider compliance with action-specific roles, not only required fields (2026-10-25):**
- what happened: all9offline workflow tests pass, but3authorized real free-key responses are rejected by the new role protocol: duplicated ingredients/targets during cooking, targets on simmer, and empty targets on add/season. All original requests/responses are retained; no retries or paid calls were made.
- root cause: the response schema constrains role fields and known IDs while action-dependent role rules remain in prompt prose and Python validation. Structured JSON acceptance and synthetic tests do not establish model compliance with those additional rules.
- correct behavior: replay saved raw responses through current normalization, distinguish first refusal from per-step diagnostics, and keep live outcomes separate from authored/synthetic passes. Before a backend repair, review supported action-specific schema constraints and aligned examples; retain strict validation and never infer or move ingredient roles silently. Set a fresh explicit live-call budget after each exhausted run.

**Match bibliography author names rather than substrings (2026-10-24 reference review):**
- what happened: an initial substring check for Chai reported a match because an existing title contains Chain-of-thought; it did not identify a Chai/Draxler bibliography entry.
- root cause: substring existence was mistaken for author/reference identity.
- correct behavior: verify author names with word boundaries and author initials or inspect the complete bibliography entry; retain separate checks for title and author fields. Do not infer that a method is already cited from a partial name match.


**Normalize draw.io row terminals before comparing FK tables (2026-10-24 ER refresh):**
- what happened: the supplied latest diagram correctly attaches three relationship endpoints to attribute-row cells; a reused checker compared those row IDs directly with table IDs and rejected generate_history despite correct displayed ownership/cardinality. It was corrected to resolve parent-table ancestry without changing any original graph cell; full checks then pass. Some combined initial source/status reads again exceeded output caps.
- root cause: validation assumed the previous whole-table endpoint representation, and bounded line counts still included long notes/status entries.
- correct behavior: resolve every edge terminal through its parent cells to the owning entity before FK/geometry checks, while preserving the actual original terminal/port/layout. Compare recursive semantic XML rather than indentation; fail explicitly if ancestry leaves the table. Cap total printed characters and print compact summaries instead of full notes/status. Stop sequential checks on failed native exit codes and bind final render evidence to the exact saved draw.io hash.

**Preserve a stated plan while correcting unsupported justification (2026-10-24 evaluation review):**
- what happened: the earlier formal-language draft removed the original explicit participant/time plan and numerical targets into generic future decisions, and replaced identifiable test cases with a broad test-scope table. The user now requests a comparison against the actual24-Oct manuscript.
- root cause: overcorrected unsupported guarantees by removing plan specificity, rather than distinguishing a proposed target from a measured result; treated a scope overview as a substitute for executable test cases.
- correct behavior: preserve user-source plans as clearly marked provisional plans, correct their rationale/status, retain test IDs and operational expected results, and flag every substantive method/denominator change separately from language edits. Define feedback repair success on the same initial-failure cohort in addition to overall request success.


**Adapt structural checks to the actual document formulas (2026-10-24 Nutrition Engine prose):**
- what happened: a reused document builder initially required at least7subscript elements, while the two correct nutrition equations contain5subscript elements and a separately represented bounded sum. Verification stopped before saving the report.
- root cause: inherited a structural count from another section rather than deriving it from the formulas being authored.
- correct behavior: count the actual formula variables and mathematical constructs before asserting structure; verify C_ij,V_ij,W_i,N_j,C_ij plus the bounded sum for these two equations. Include table-cell text when checking fields documented in a table, and retain complete paragraph and equation-reference checks before saving.


**Use Unicode suffix operations when revising Thai prose (2026-10-24 thesis guide revision):**
- what happened: a draft-time replacement removed5characters from ดังนี้ although the Python string has6code points, leaving คำนวณดดังสมการ. Inspection caught and corrected every affected reference before the revised document was generated. An overbroad assertion for ดดัง also matched the valid phrase ตัวชี้วัดดังกล่าว.
- root cause: hardcoded a Thai suffix length and then checked a substring without its word context.
- correct behavior: use removesuffix('ดังนี้') or len of the actual suffix when appending equation references; inspect the complete resulting sentences and verify specific malformed phrases rather than arbitrary Thai substrings. Read explicitly supplied local source files directly when attachment extraction is unavailable.


**Distinguish a usable draft from unavailable guide verification (2026-10-24 thesis editing):**
- what happened: the earlier draft was readable, but both named guide formats returned no text/pages; network-restricted transfers and remote PDF fetch failed. Native report creation succeeded, while its bundled POSIX xattr helper failed on Windows and Word COM rendering returned access denied. Initial combined historical reads were also truncated.
- root cause: guide text extraction and local byte access are separate capabilities; POSIX metadata and desktop automation are not guaranteed on the Windows sandbox. Large output limits do not bound historical input.
- correct behavior: read bounded relevant sections; verify the accessible source and generated DOCX structurally; label guide compliance and visual rendering unverified when their checks fail. Preserve returned Library identity/version/attributes in a local sidecar if os.setxattr is unavailable. Keep editorial limits separate from chapter prose, retain the successful saved report, and request readable relevant guide pages before claiming compliance.


**Keep workflow quality checks after Allergy (2026-10-23):**
- what happened: the first workflow repair ran explicit-cooking checks inside model normalization; full1084regression exposed1failure because a raw shrimp quality refusal hid the existing declared-allergen reason. Moving cooking to Logic restored the established Allergy-first ordering.
- root cause: role/schema integrity and cooking quality were grouped in one helper at the trust boundary, even though they belong at different stages in the fail-fast pipeline.
- correct behavior: validate known/disjoint/declared roles before acceptance, but run method/doneness-mention checks only in Cooking Logic after Allergy. Exercise the actual provider-boundary allergy regression alongside pure workflow tests; never infer preserved stage ordering from isolated role tests alone.

**Preserve model evidence separately from authored replay examples (2026-10-23 workflow repair):**
- what happened: user wants to inspect original outputs; workflow repair requires target fields and explicit cooking actions absent from some saved samples. Created readable originals and separate labelled counterfactuals while verifying all31original JSON hashes unchanged.
- root cause: an authored fix that passes new validation could otherwise be mistaken for a new model success or silently change historical evidence.
- correct behavior: retain raw/prompt/plan/result files, hash originals, and label manual replay artifacts as authored offline inputs. Share readable exact-original output and separate before/after examples; do not pool their passes into live generation rates or call a model again after the approved budget is exhausted.

**Do not equate positive ingredient occurrence with a complete cooking workflow (2026-10-23 nine-menu smoke):**
- what happened: all9real free-key samples pass current validation, but saved text includes Pad Thai egg only beaten without an explicit pan transition, serving peanuts/cilantro alone, and steak's first season step referring to a previous mixture that does not exist.
- root cause: shared ingredient lists do not encode target-versus-seasoning roles, component/result references, garnish-versus-dish serving or preparation/cooking states. Valid action enums/IDs and generic Thai templates do not establish those semantics.
- correct behavior: report automatic acceptance separately from manual workflow observations; inspect first-step prerequisites, target/component/serving context and egg/protein transitions using saved outputs before claiming recipe readiness. Scope a reviewed deterministic action-role/state repair rather than silently rewriting recipes, treating ID occurrence as completion or adding a reviewer-model call. Preserve the exhausted9request budget and original results.

**Enforce declaration order at both generation boundaries (2026-10-23 repair):**
- what happened: the smoke's quantity-first, ID-annotated ingredient strings satisfy the old broad character regex but fail identity resolution, producing an undeclared-step error even when the named foods are present. Four focused tests reproduce8failures/subcases before repair.
- root cause: schema constrained character set without constraining declaration grammar; validation resolved step IDs before distinguishing malformed ingredient lines.
- correct behavior: generate a permitted-name-first declaration pattern from the selected/pantry registry and reviewed aliases, reuse existing quantity syntax, and apply that pattern to both response schema and Python preflight. Give format-specific feedback before matching used IDs. Preserve original lines, numeric safety checks, unknown-amount abstention and original live scores; never infer a new food/nutrition need from a formatting failure alone.

**Validate declaration formatting independently of structured cooking steps (2026-10-23):**
- what happened: a two-request free-key smoke accepts salad but rejects basil/egg although all10foods are present. Model emits quantity-first declarations with `(iN)` suffixes; the name-first parser cannot match them to used step IDs. Format-only offline replay passes without changing actions; original live result remains1/2.
- root cause: closing the instruction schema does not constrain still-free-text adjusted_ingredients to the parser's supported order/annotation contract. A valid JSON string and a known step ID do not establish a parseable ingredient declaration.
- correct behavior: retain original provider output, diagnose parsed identities before calling a refusal a missing food/nutrition-data issue, and test name-first/quantity-first/ID-annotation cases at the actual decoding boundary. Propose a declaration-format/schema change separately; do not silently strip arbitrary text or count an edited offline replay as real generation success. Respect the exhausted two-call free-only budget.

**Isolate every credential source when adding API key priority (2026-10-23):**
- what happened: adding GEMINI_API_KEY_FREE makes existing tests that clear only GEMINI_API_KEY insufficient to represent a missing-key environment. The offline runner and missing-key/embedding-constructor fixtures were extended to cover both variables before direct verification; no real Gemini call occurred.
- root cause: a new preferred credential changes default construction even though existing test inputs and the original key variable are unchanged.
- correct behavior: whenever adding a credential source, update offline environment clearing, dotenv-reload protection, missing-key fixtures and explicit-client overrides together. Test actual caller routing with synthetic keys and mocked SDK operations; bound SDK retries explicitly before claiming an API-call budget.

**Keep preview assets outside request interceptors and bound reads (2026-10-23 AddIngredient):**
- what happened: opening full spec/MEMORY exceeded output bounds again; a targeted move script failed before writing because the following source marker differed; shell Node shims had no active version. Preview HMR re-fetched its sample through the previous API interceptor, and a redundant raw upload receipt caused QA-only horizontal overflow.
- root cause: bounded returned tokens instead of input lines, assumed source marker/runtime availability, and mixed fixture assets/diagnostics with intercepted application traffic.
- correct behavior: read bounded opening sections and capped exact matches, verify move boundaries before writing, use the discovered bundled runtime when the shell shim fails and run frontend lint from frontend/ so it finds its config, preserve native fetch across preview HMR and restore it on dispose, and keep long diagnostic JSON only in the existing sr-only output. Recheck a fresh fixture and report historical errors separately.

**Bound shared-file publication review output (2026-10-23):**
- what happened: combined full diffs across shared translation/tests and multiple source files exceeded the output bound while preparing UI delivery. Later bounded excerpts and a14path candidate/manifest established the actual scope; no unrelated working changes were staged.
- root cause: selected whole shared-file diffs before measuring their size, repeating the existing unbounded-output pattern.
- correct behavior: inspect numstat and exact task-owned ranges first, then review the generated scoped patch/candidate. Verify staged and committed blobs against the tested manifest, check working-file hashes before/after publication, and use independent ls-remote to confirm the exact remote SHA.

**Verify the crop library's actual focus owner and separate fixture failures (2026-10-23):**
- what happened: the initial profile QA targeted reactEasyCrop_Container for keyboard input/focus styling, but the installed library places cropperProps/tabIndex and keyboard events on CropArea. Browser DOM and installed source identified the right element; keyboard/drag/export checks then passed. Native file selection was blocked by extension file-URL permission, and a later extension popup paused automation until the user closed it. Initial SSR dependency import and a missing mock resolveDir failed before the corrected component harness passed.
- root cause: inferred DOM ownership from current docs/class names and assumed the crop dependency's CommonJS shape/virtual-module resolution matched the test harness. Initial combined historical reads again exceeded output bounds; test-name filtering also did not produce a clean scoped run, so its failure remains in the evidence.
- correct behavior: inspect installed DOM/source before targeting focus or keyboard controls; exercise the real cropper in-browser and stub its boundary only in component rendering tests with an explicit resolveDir. Use a served synthetic asset through the real change handler when native file access is unavailable, disclose that limit and do not change browser permissions for QA. Stop browser commands when extension UI blocks control and resume only after the user resolves it. Save verbose logs, read bounded source ranges and report actual final pass/fail counts rather than assuming a filter excluded a global check.

**Bound historical coverage searches before printing (2026-10-23):**
- what happened: the Impeccable-coverage inventory again printed full spec and oversized combined matches; several outputs were truncated. Focused exact-section reads supplied the final evidence.
- root cause: capped returned tokens instead of limiting input records and total combined character counts.
- correct behavior: read only the opening spec section, then search headings and exact terms with capped match counts; keep each combined excerpt under 5000 characters. Treat detector-only or scoped refinement records as partial coverage, not a whole-page critique or proof that a page was never checked.

**Verify tiled recording composition before encoding (2026-10-23 onboarding):**
- what happened:860×1864capture exceeded the hidden browser's backing surface; scrolling paired tiles created repeated content, mid-transition selections and clipped headers. Fixed-stage offsets corrected content geometry; the Home fixed navigation layer needed its separately captured native pixels. Initial named-button clicks missed transformed iframe targets, while keyboard activation worked. An optional read also guessed a nonexistent RecipeCard component.
- root cause: assumed a large CSS viewport guarantees an equally tall capture, treated iframe/fixed-layer compositing as ordinary page scrolling, and trusted input dispatch before selection paint. Component location was assumed rather than discovered.
- correct behavior: prove a complete composed sample and fixed layers before recording a whole flow; verify CSS viewport and native tile dimensions separately. Use a fixed clipping stage for2×captures, capture settled selected states, and inspect contact sheets before delivery. Retain actual native fixed-layer pixels when composing the verified Home image, disclose that capture limit, and keep failed candidates outside the manifest. Discover exact filenames before optional reads and preserve unexplained console errors without claiming a clean run.

**Capture the actual viewport and refresh recording targets after reload (2026-10-23):**
- what happened: a requested430×932viewport produced430×931default screenshots. A clip atdocument0captured page-top content after scrolling, a reload restored the previous scroll position, and reused AX indices selected different controls. These candidates were excluded; an exact-size scroll-aware clip, named locators and a verified initial frame produced the final GIF.
- root cause: viewport settings were mistaken for screenshot pixel guarantees; page-relative clips were treated as viewport-relative and reload was assumed to preserve indices/reset scrolling. Initial combined spec output again exceeded its bound.
- correct behavior: assert every captured image's dimensions before encoding, anchor explicit viewport clips to observed window.scrollX/scrollY, verify the first frame atscroll0, and resolve controls by their current visible names after reload. Inspect a contact sheet before delivery and exclude failed candidates from the final manifest. Read only the current relevant spec section before searching older headings.

**Inspect file state after a failed multi-file patch (2026-10-23):**
- what happened: the loading-screen patch included an incomplete preview-file context line and reported failure. A later retry encountered already-applied earlier hunks; direct reads established the actual state before applying only the missing translation/preview/test changes. Initial instruction reads and verbose baseline-test failure output also exceeded output bounds.
- root cause: treated a multi-file patch failure as atomic and used tool output limits instead of bounding large history/failure payloads.
- correct behavior: after any patch failure, inspect every intended target before retrying and apply only missing hunks. Bound source reads before printing; save verbose test logs and print only counts/failing names. Compare against a saved pre-task source before classifying unrelated failures.

**Preserve intended geometry when fixing a reported visual defect (2026-10-23):**
- what happened: interpreted the user's sort-sheet screenshot as unwanted blank space and compacted the panel. The user clarified that the full-height panel was intended; the actual defect was the first radio row's orange top outline being clipped. Restored the original full-height geometry while retaining4px top padding.
- root cause: inferred a redesign from an ambiguous bug report; the measured94–233px empty region was real but was not the reported defect. The outline extended outside an overflow container without top clearance.
- correct behavior: identify the reported visual defect before changing layout geometry. Preserve the requested full-height sheet; reserve at least outline width plus outline offset inside a scrolling container (4px for the authored2px+2px outline), and verify the focused first row and short-screen scrolling in the browser.

**Assert intended translations rather than echoing the translator (2026-10-22):**
- browser follow-up: at320px a direct setChecked probe could not hit the clipped sr-only radio; inspection confirmed the intended choice was unchanged. Clicking its visible label succeeds and scrolls the option body while Apply stays visible. Use native arrow keys or visible label interactions for hidden native controls; keep locator failures separate from product failures.
- what happened: initial sort-sheet render tests derived their expected Close label from the same translator as the component, so an absent Close entry passed while English UI exposed the Thai label. Browser inspection caught it; added the catalog entry and explicit Thai/English expected labels. Initial setup also guessed a nonexistent quantitySorting.test.js and combined excerpts exceeded the output bound.
- root cause: test expectations repeated implementation output instead of checking the intended language; file discovery/output bounds were not applied before reads.
- correct behavior: assert concrete user-facing words for each supported locale and cross-check accessible names in a fresh browser fixture. Discover test filenames before reading, cap source sections before combining them, and observe the resulting paint before retaining screenshots.

**Shared generation schemas do not imply shared prompts (2026-10-22):**
- what happened: the first timing implementation passed199offline tests, but final caller inspection found main.py constructs its own production prompt: it had the new schema but lacked the timing example/meaning. Added the production example, moved timing guidance into existing shared instruction_prompt, and verified captured direct-provider contents plus final affected165tests/guard0. The screenshot files also initially had .png names despite JPEG payloads; Pillow inspection confirmed320×720/1280×720 and metadata-only renames corrected both to .jpg.
- root cause: checking imports of build_recipe_prompt missed a caller using its own contents string; schema checks and synthetic response fixtures did not establish prompt meaning. Screenshot dimensions were initially parsed as PNG without first checking actual format.
- correct behavior: inspect actual contents construction at every provider call, assert new field examples and guidance in captured requests, and preserve old prompt hash expectations by stripping only reviewed additions. Inspect screenshot format before decoding dimensions or naming the file; use the actual encoding extension without modifying pixels.

**Preflight the timing-test runtime and keep stalled runs separate (2026-10-22):**
- what happened: default Python lacked SQLAlchemy, and the discovered minimal test venv lacked it too. Bundled Python with existing backend/venv dependencies passed import checks. The sandbox offline recipe run then produced no result/log and was interrupted; unchanged reviewed execution passed87tests/guard0. A read-only glob path and one log read from frontend cwd also failed before corrected discovery/absolute context.
- root cause: ambient/default or minimal venv availability was mistaken for a complete dependency environment; sandbox execution and current working directory remained separate launch boundaries.
- correct behavior: verify existing dependency imports first, set process-local PYTHONPATH and synthetic settings for parent/subprocesses, use the unchanged offline network/persistent-DB guard, and retain interrupted runs as incomplete. Use discovered filenames, directory-plus-rg-glob searches and explicit working directories; never install or rewrite venv/backend guards to make verification run.

**Bound timing-interview reads before invoking tools (2026-10-22):**
- follow-up recurrence: a combined parser/prompt/caller excerpt also exceeded its per-command output budget. Bound each source excerpt separately and size the combined budget for every excerpt before invoking the tool.
- what happened: initial full spec/MEMORY reads and subsequent broad timing matches exceeded output budgets again during the generated-time interview; those outputs are incomplete evidence.
- root cause: combined large records and uncapped matching lines instead of selecting short source excerpts before printing.
- correct behavior: read the opening current spec section and exact discovered timing contract/source ranges separately, cap match counts and line lengths before output, and use only successful bounded reads as evidence.

**Observe layout after viewport changes before retaining screenshots (2026-10-22):**
- what happened: the first base-tag result capture immediately after a430×720viewport override was a430×242JPEG with stale scaled layout. The next DOM/layout observation and interaction produced a correct430px panel capture (JPEG430×719); only that panel image is final evidence. Earlier read-only setup also guessed a missing conftest.py instead of discovering test runners.
- root cause: treated viewport command completion as a completed browser paint, and inferred a conventional filename rather than checking the actual test layout.
- correct behavior: after viewport changes, observe current DOM/layout before capturing; inspect encoded dimensions and retain stale captures only as excluded evidence. Discover runner/source filenames before reading, and use the repo's documented unittest discovery entry point.

**Exclude archived and held-out trees before catalog discovery (2026-10-22):**
- what happened: broad docs searches for dietary/tag context reached denied held-out directories and unrelated archived checkouts; combined source/doc excerpts also exceeded output budgets. No held-out rows were read and no application/data mutation occurred.
- root cause: top-level glob exclusions did not cover nested paths, and output limits were used instead of short source ranges.
- correct behavior: search known exact data-contract/source filenames first; when inventory is necessary, exclude nested archive and held-out trees with directory-aware globs before traversal. Read one short relevant section at a time. Treat failed/truncated probes as incomplete; use only successful current-source/API observations in tag proposals.

**Include fixed navigation in filter-modal verification (2026-10-22):**
- what happened: the first320px screenshot showed the fixed bottom menu above the filter modal, while the old pb-24 footer reservation left only a small portion of the option list visible.
- root cause: modal/backdrop z40/z30 were below the existing navigation z50; preserving those inherited values carried forward a modal coverage defect.
- correct behavior: compare modal/backdrop/navigation stacking and actual hit targets at narrow and desktop widths. Put the backdrop above navigation and the panel above the backdrop; reserve only safe-area padding inside the panel, then verify scrolling and Apply visibility together.

**Scope filter browser checks to the dialog (2026-10-22):**
- what happened: a browser assertion initially inspected the enabled American category chip behind the modal instead of its disabled cuisine option; pressing Escape on a non-focusable dialog also timed out. A guessed Impeccable App surface filename and rg wildcard paths failed during read-only discovery. No application bug is established by these probes.
- root cause: reused ambiguous labels across background and modal, targeted a container for keyboard input, and inferred filesystem paths rather than using discovered names.
- correct behavior: scope option locators to the active dialog, send keyboard events through a focusable control, and discover filenames with rg --files or use directories plus rg -g patterns. Preserve failed probes separately from corrected checks; read capped source ranges before printing.

**Bound filter-investigation source reads (2026-10-22):**
- what happened: initial full spec/MEMORY reads and a later combined glossary excerpt exceeded output budgets while investigating Home/Favorites filters; those outputs are incomplete evidence.
- root cause: bounded returned output instead of selecting short source ranges before reading, repeating the existing inspection failure.
- correct behavior: read the opening current spec section and exact relevant source ranges separately; cap each input excerpt before combining results, and do not treat truncated instruction/history output as fully read.

**Keep OTP browser QA on a fresh intercepted fixture (2026-10-22):**
- recurrence during Favorites refinement: combined opening excerpts again exceeded the output bound. A browser binding was also referenced before a same-call `var` redeclaration and became undefined; rebinding the known owned tab recovered it. Bound each source range before combining reads, and assign an existing REPL binding without redeclaring it in the call that first uses its previous value.
- what happened: opening reads again exceeded output bounds; editing the locale catalog during an existing auth preview produced an HMR LocaleProvider error and invalidated its fetch interception. Early resend/success probes from that tab are excluded. A browser documentation call also used the wrong receiver before reading the supported capability documentation.
- root cause: bounded output instead of source input, continued using a preview after module-context replacement, and guessed a documentation method.
- correct behavior: read only bounded relevant source sections, complete UI/catalog edits before opening fresh auth fixtures, check their rendered destination and current console, and call each advertised capability's documentation() before use. Never interpret redacted OTP values or their string lengths as the actual input; use visible screenshots, disabled states and unit assertions.

**Keep reflection registration identical across migration snapshots (2026-10-22):**
- final receipt follow-up: a JSON read omitted encoding and hit Windows cp874 on Thai UTF-8 text. Use `read_text(encoding="utf-8")` for every source/JSON receipt, not only console output; the corrected final check reads the same retained files.
- what happened: the registration migration completed, but its first old-schema comparison failed: the pre-snapshot did not recognize pgvector, while Alembic model imports registered vector reflection before the post-snapshot. No DDL was rerun. A pre-change pg_dump restored only in isolated memory-backed QA PostgreSQL provided the baseline; consistent reflection then confirmed old schema/auth rows unchanged and only the new empty table added.
- root cause: imported a database type registration between two supposedly comparable inspections. Offline harness setup also initially blocked Windows asyncio's own socketpair, and a frontend hook harness mixed mocked React with the real development JSX runtime; these were verification-harness failures, not application findings.
- correct behavior: register dialect/type adapters before both snapshots, persist the pre-change receipt before DDL, and separate migration success from postcheck success. If a postcheck fails after commit, preserve the backup/log and verify against an isolated restored baseline; never rerun or weaken DDL guards to hide the failure. Allow only the harness-owned Windows socketpair inside the network guard and stub the matching JSX runtime when mocking hooks.

**Bound registration-advice inspection before output (2026-10-22):**
- what happened: full spec/MEMORY reads and later broad email matches exceeded output budgets during a narrow registration question; a PowerShell rg path containing an unexpanded wildcard also failed. An unrelated OpenAI skill was read unnecessarily.
- root cause: bounded the tool output instead of the input and reused unrelated setup rather than selecting only task-relevant sources.
- correct behavior: read the opening spec section, then a few matching headings and bounded exact source ranges; pass existing exact filenames or rg globs, and read only applicable skills. Treat truncated reads and failed path searches as incomplete evidence.

**Reuse bundled Node and verify browser access before recording (2026-10-22):**
- what happened: default npm failed because nvm has no active Node version; a sandbox Vite reported ready but browser navigation timed out. Bundled Node with approved loopback-only Vite successfully served the GIF fixture.
- root cause: shell launcher configuration and sandbox network reachability were assumed from package presence/readiness; a previously documented preview-host limitation recurred.
- correct behavior: use the configured bundled Node when the default launcher is unavailable, verify one page in the selected browser before capturing, and stop owned preview processes after delivery. For an unreachable sandbox preview, use the reviewed loopback-only execution path; never install another runtime or modify project/backend settings merely to record a demo.

**Bound review setup and distinguish file presence from readable evidence (2026-10-22):**
- Recurrence during GIF feasibility (2026-10-22): an initial full spec read again exceeded the output budget. Cause: output truncation was used instead of bounding the input. Command: read only the opening current section first, then use targeted heading searches for any additional context.
- what happened: Chapter 3 review setup printed an oversized spec excerpt again; the exact PDF was resolved but text/page reads returned no content and local download failed. An initial search used query instead of the documented q field and was rejected.
- root cause: selected the entire growing spec before bounding its output and invoked a deferred tool before reading its exact schema; an available file identifier was mistaken for immediately readable content.
- correct behavior: inspect headings and bounded relevant sections, read deferred-tool schemas before invocation, and require actual PDF text or pixels before making any page-specific finding. When both supported reading and downloading fail, report the blocker and request a readable reattachment or explicit local path; retain older-review findings only as historical context.

**Bound PDF and project-record tool output (2026-10-21):**
- what happened: presentation preparation printed an oversized combined PDF image/reference response and full project records, truncating the output.
- root cause: serialized entire connector/tool results rather than selecting needed text and image blocks; repeated the existing unbounded-read mistake.
- correct behavior: cap instruction-file excerpts before printing, retain connector results privately, emit only requested page text or actual image blocks, and inspect result keys without serializing large payloads. Do not count asset pointers as visual verification.

**Remove transformed ancestors when floating a control (2026-10-21):**
- what happened: the first fixed Bell CSS worked on Home but placed CustomCooking's Bell at114px instead of46px, because four existing notification wrappers used translate-y-4. The first screenshot crop also showed document y0 instead of the visible scrolled region; its JPEG bytes were initially saved with a PNG suffix.
- root cause: a translated ancestor becomes the containing block for a fixed descendant. Screenshot clip coordinates follow the document, and the screenshot API's returned encoding was assumed instead of inspected.
- correct behavior: inspect control ancestors for translation before switching to fixed positioning; remove obsolete wrappers and verify viewport bounds both before and after a real scroll gesture. Keep logos/titles in normal flow and reserve a slot when a formerly in-flow button floats. Capture using observed document scrollY, inspect image encoding/dimensions before naming the deliverable, and exclude failed candidates from evidence. The corrected430×650JPEG is after-scroll.jpg; retain the old candidate as deprecated under the no-delete rule.

**Verify the scroll owner, not only footer visibility (2026-10-21):**
- what happened: consistent dvh bounds fixed the obscured menu on the user's iPhone, but retained inner scrolling kept Safari chrome expanded and allowed gestures to escape to an outer scroll area. User requested normal browser behavior after confirming the first fix.
- root cause: viewport sizing and scroll ownership are separate problems. A footer-bounds-only synthetic model cannot prove document scrolling or native toolbar collapse; the former model explicitly retained the inner-scroll architecture.
- correct behavior: on ordinary mobile pages use a growing document and viewport-fixed navigation; assert that an actual gesture changes window.scrollY without an additional vertical content scroller. Reserve measured fixed-action heights, update every scroll-position caller, and lock/restore the body only for deliberate sheets/popups. Preserve recipe gestures and label contained-screen exceptions. Verify iPhone toolbar/keyboard behavior on hardware before claiming it is confirmed.
- verification discipline: wait for the intended mounted page and read its actual mode before labelling metrics; a toast can cover the notification bell and a Cooking nav click from RecipeDetail can remain on RecipeDetail. Exclude these early probes and CDP timeouts. Capture screenshots after the resulting paint, then clear temporary viewport overrides. Baseline the4known frontend failures against saved pre-task source instead of attributing them to layout changes.
- commit-check recurrence: what happened: initial candidate preparation assumed merge-file used exit1for any conflict; dependency checks also ran after a denied junction and failed to resolve modules. Root cause: merge-file returns the conflict count, and dependent checks were dispatched without gating setup success. Correct behavior: inspect and resolve each scoped conflict, stop dependent checks when dependency setup exits nonzero, and rerun the exact candidate only after existing dependencies are reachable. The corrected snapshot passes102tests/lint/build; failed setup probes are not application verdicts.

**Use the same viewport model across every mobile screen (2026-10-21):**
- what happened: iPhone Home navigation was obscured by Safari chrome, while RecipeDetail's footer appeared higher; a bounded850px-large/650px-visible model placed Home's footer at850px and Recipe's at650.4px.
- root cause: legacy screens used100vh while newer screens used100dvh; safe-area navigation padding was duplicated only on some pages. Desktop resize alone cannot distinguish vh from dvh when there is no mobile browser toolbar.
- correct behavior: inventory every page and conditional shell, use dynamic viewport height consistently, and centralize menu safe-area padding. Verify rendered bounds across navigation and viewport changes; label a toolbar model as synthetic. Preserve inner-scroll and sheet gestures unless changing them is explicitly in scope; never claim dvh forces toolbar collapse or proves keyboard/native-iPhone behavior.

- Inspection recurrence in this task: oversized combined source reads truncated again; one log redirection used the frontend cwd with a root-relative directory, and an initial baseline comparison replaced an existing dvh class too broadly. Bound file excerpts before dispatch, use explicit artifact paths, and anchor baseline inversions to the exact changed className. Only the corrected baseline comparison and mounted-page checks count as evidence.

**Compare trusted and LAN origins before changing phone-test auth settings (2026-10-21):**
- what happened: iPhone login/register returned403 after LAN testing began; empty-body probes confirm localhost422 versus Wi-Fi-origin403 `Origin not trusted`, and backend/.env lacks an explicit allowlist. Initial sandbox probes failed with socket-permission errors, so those were not API verdicts.
- root cause: Vite forwards requests while the backend's existing CSRF allowlist defaults to localhost/127.0.0.1; binding Vite to LAN does not authorize that LAN origin. Oversized combined instruction reads also repeated truncation during diagnosis.
- correct behavior: confirm the actual phone URL, compare exact Origin values with credential-free invalid bodies, and add only that scheme/host/port while retaining existing allowed origins after explicit backend approval. Restart and re-probe; never disable CSRF, change DB data, expose DB/API unnecessarily or report socket failures as403responses. Bound each inspection excerpt before dispatch.

**Bound typography inspection and use the browser mirror's available values (2026-10-21):**
- recurrence (2026-10-21 phone/backend guidance): another combined README/spec/source read truncated, and a guessed database/connect_db.py path failed before main.py identified database/db.py. Discover exact imports first and cap the combined excerpt before dispatch; keep successful corrected source checks distinct from those failed probes.
- what happened: initial whole spec/MEMORY and combined excerpts repeated output truncation; guessed Home/HomePage paths failed before confirming Home lives in App.jsx, and a broad tmp search touched denied archive directory names without reading their contents. The first typography browser batch failed because parseFloat is unavailable in the read-only mirror; corrected numeric coercion then completed. No application defect or backend write resulted.
- root cause: output limits were applied after oversized input selection, prior recorded discovery lessons were not followed, and the browser mirror was treated as a full JavaScript page environment.
- correct behavior: read bounded current spec sections first; discover exact frontend paths before opening files, keep QA discovery to known top-level paths, and save large launcher output before selecting directives. Derive sizes from exposed computed-style strings using supported string operations/numeric coercion; wait for a visible heading before measuring asynchronous auth pages. Treat truncated reads, absent paths and failed/pre-mount probes as incomplete evidence.

**Check every local header variant when matching page geometry (2026-10-21):**
- what: the first alignment preserved Profile's title-header variants, so its subpages still had different Back height/size; CustomCookingPage also retained a44px Back circle.
- root cause: limited comparison to logo headers and kept title variants outside the initial implementation.
- correct: inventory every Header caller and title/compact variant; when the user requests consistent header levels, verify each included subview's rendered centerline and button bounds against the reference at wide and narrow widths, while preserving its title and callbacks.

**Check every prompt caller and fake provider when changing the wire format (2026-10-21):**
- what: structured action/ID generation passed focused wrapper/handler tests, but the first full1042run failed5assertions in authenticated allergy integration because its fake provider still emitted prose. Shared prompts also serve historical fine-tune preparation whose targets remain prose.
- root cause: mocked call_agentic_llm fixtures bypass provider decoding, and shared-prompt callers extend beyond the two runtime generators. A green shallow mock does not establish compatibility at the actual provider boundary.
- correct: search shared prompt callers and fake models.generate_content responses before changing the wire contract; exercise actual decoding, feedback retry and HTTP/history seams offline. Version the legacy training format explicitly instead of silently pairing action prompts with prose targets. Preserve allergy/history assertions while updating wire fixtures; never regenerate training data or rescore historical reports without separate scope.

**Use closed cooking actions as the authority for rendered steps (2026-10-21):**
- what: user selected backend Thai rendering after token-only/free-text audits exposed missed unknown foods and Thai substring false positives. Even cooking-method regexes can mistake a selected food name such as เต้าหู้ทอด/fried tofu for a new frying operation.
- root cause: rescanning backend-rendered prose discards the validated structure and reintroduces food/action ambiguity; model-supplied free text can disagree with its reference list.
- correct: accept only reviewed actions and known used/excluded IDs at generation boundaries, render the Thai sentence in code, and verify the retained plan still matches it before validation. Drive ingredient/method/Flavor checks from the plan while retaining independent declaration, Allergy and Nutrition checks. Label historical prose coverage unknown; do not claim general semantic or food-safety verification from ID consistency.

**Translate recipe display text without changing ingredient identity (2026-10-21):**
- what: Thai recipe headings were translated, but base-menu descriptions, ingredient names and instructions rendered the English source directly.
- root cause: the locale catalog covered static UI copy while base content bypassed its lookup; ingredient names also serve as selection/submission identities.
- correct: translate curated base content at render sites, including accessible names; preserve original ingredient state and request values. Verify every seeded menu in both locales and leave unknown/custom content intact instead of inventing a translation or changing backend data.

**Keep list-level hallucination, language format and step completeness separate (2026-10-21):**
- what: current vocabulary/action probes miss8unseen food names in steps and6known-food usages with unsupported actions;4of516context probes misread หั่น+ม… as นม. Historical fine-tuned output marked hallucinated:false still contains extra step foods and Chinese开. Current local charset allows Latin-only strings, excludes proposed {{id}} braces, and wrapper does not validate returned schema again if upstream enforcement is absent. Existing46tests nevertheless pass.
- root cause: list-only ingredient metric was easy to interpret as whole-recipe completeness; character-constrained JSON and prompt language requests do not establish semantic consistency. Thai pattern matching plus a fixed action list misses vocabulary/actions and creates cross-word false positives. Historical direct-model inference is a different path from the guided-vLLM wrapper.
- correct: audit declarations and steps independently in Thai/English, test unfamiliar names and realistic action boundaries, and separate generator errors, format/language failures and ingredient violations in new evaluations. Verify the exact serving path and token/schema compatibility before rollout; do not treat mock transport as a live server replay or rescore old reports to support a new policy. Propose source/schema changes separately and obtain approval before any reviewer-model call.

**Ingredient-reference protocols must model meaning and untagged text (2026-10-21 experiment):**
- what:20approved real Gemini samples return JSON; reference candidate9/10passes the strict ID/declaration rule, but its single refusal is “ไม่ใส่” undeclared pepper rather than actual use. Candidate still leaves some food names outside tokens. Both arms pass unchanged text diagnostics3/10; synthetic unseen durian passes token-only and bounded residual checks. Real text exposes นม across หั่นมะเขือเทศ/จนมีกลิ่นหอม and น้ำตาล in สีน้ำตาล as further false positives.
- root cause: formatting/known IDs do not establish complete correspondence with instruction semantics; the prototype conflates mention with positive use, and the original regex still runs after rendering. Vocabulary probes in isolation do not cover Thai word junctions, color descriptions or utility-water phrases.
- correct: retain all bounded experiment outputs and original scoring, distinguish used/excluded references before requiring declarations, and test untagged known and unseen food names before replacing any checker. Measure reference compliance separately from full acceptance/safety; keep allergy/nutrition/method rules independent. Do not claim an accuracy gain, silently rescore a negative-reference failure or deploy from one sample per case.

**Test Thai non-food contexts and audit nutrition lookup paths separately (2026-10-21):**
- what: a new salad log repeatedly rejects เคล; real checker reproduction finds เคล inside คลุกเคล้า and น้ำ inside น้ำหนัก. Prior literal vocabulary/egg/range tests passed but did not cover these contexts. Live audit also finds complete canonical composition alongside62missing translated nutrition aliases and4existing Thai aliases with incomplete macros/unsupported basis; an existing reviewed Thai garlic row is not the one selected by English garlic.
- root cause: the shared recipe mention regex only prevents Latin/digit embeddings, so short Thai food names can match non-food words. Recipe-admission aliases, nutrition lookup rows and reviewed evidence are different authorities; testing one route did not establish readiness of the others.
- correct: reproduce phrase-level positive and negative examples before changing code, preserve genuine food detection, and test reviewed vocabulary within cooking/non-food contexts. For every menu audit canonical and generated-language aliases, row owner, all macro fields, basis, evidence and portion separately. Distinguish complete numeric values from qualified sources and supported grams; propose and obtain separate backend/data approval before modifying a new failure pattern or alias rows.

**Search prompt digest fixtures before changing generation guidance (2026-10-20):**
- what: initial checker/handler regressions passed, but full1023test run found one failure in the personalization test's frozen full-prompt digest after an intentionally added quantity sentence. The necessary related fixture became a fourth backend path and was announced before editing.
- root cause: initial caller/test inspection did not discover the prompt SHA256 assertion in the personalization suite.
- correct: search generation/personalization tests for digest/hash/byte snapshots before changing shared prompt text. Preserve byte-level assertions, update only the reviewed expectation, and verify removing the exact intended addition restores the previous digest before rerunning targeted/full regression.

**Validate directional title ambiguity and keep range quantities out of numeric nutrition (2026-10-20):**
- what: approved regression expansion found title references could pass with multiple declared targets, and confirmed scalar-only parsing rejected valid ranges across the catalog. Red checker32tests failed158subcases; red handler27tests failed3new cases. The sandbox handler attempt stalled without output; the bounded host run provided the actual red evidence. Green targeted32+27checks,18related prompt tests and original repro pass; final full1023run/1021pass/2skipped/guard0. Retained30SQLite cleanup/reset ERROR messages separately; their cause was not diagnosed by this fix.
- root cause: Core checked only target existence while Logic also checked uniqueness; quantity syntax and ingredient identity shared a scalar-only parser. Sandbox execution could not complete the handler run; no new application cause is inferred from that stall.
- correct: require one target for generic step/title references; preserve admission identities separately from directional names. Validate range endpoints without replacing them by an invented exact nutrition quantity. Use real-calculator synthetic integration assertions to verify partial status, and retain the original offline guards on bounded host reruns when sandbox tests stall.

**Separate quantity syntax and directional references from ingredient admission (2026-10-20 diagnosis):**
- what: synthetic recipes declaring ไข่ไก่ but using ไข่ in a step fail as undeclared; selected พริกขี้หนู 5-7 เม็ด fails as an unknown ingredient. Existing24checker tests pass despite both cases. Backend fix remains unapproved/unapplied.
- root cause: missing directional chicken-egg short reference and scalar-only quantity-tail parsing; the reviewed identity table intentionally forbids automatically equating generic egg with chicken egg.
- correct: reproduce both cases before changing code; preserve reviewed ingredient identities, add directional references only after approval, and separate recognized ingredient identity from quantity validation. Never turn a numeric range into an invented nutrition quantity. Obtain the required backend approval before editing source/tests.

**Bound diagnosis reads before dispatch (2026-10-20):**
- what: initial whole-spec and combined source/history reads repeated truncation; broad docs discovery touched denied held-out directory names without reading contents, and guessed optional source paths/globs were absent.
- recurrence (2026-10-21 localization): whole spec/MEMORY reads and oversized combined excerpts again truncated; subsequent inspection used bounded exact-file excerpts. Read current spec headings first and cap each excerpt before batching; do not repeat whole-file reads as these logs grow.
- recurrence (2026-10-21 header alignment): whole-spec and combined excerpts exceeded output budgets again; use bounded current-state reads and exact source ranges before executing, even for a small styling request.
- root cause: set output limits after selecting oversized inputs and reused guessed paths instead of exact-path discovery.
- correct: read spec current-state sections first, discover exact source paths with narrow rg --files scopes, exclude held-out/private archives and venv from discovery, and cap each requested excerpt before batching. Treat truncated output and absent-path probes as incomplete inspection, never verification.

**Use DOM locator names when CSS changes displayed casing (2026-10-20):**
- what: the accessibility view displayed Egg, but an exact Playwright button locator using Egg found no match; the DOM snapshot exposed the original lowercase egg and the corrected locator completed the synthetic flow.
- root cause: assumed CSS first-letter transformation changes the locator's accessible-name matching in the same way as the native accessibility view.
- correct: inspect the DOM snapshot for locator names after display-only text transformations; use its original casing or a case-insensitive name match, and keep rendered-text verification separate from source/payload verification.

**Run frontend checks from the frontend workspace (2026-10-20, preference layout):**
- what: npx --no-install eslint was launched from the repository root and produced no verification result before it was stopped. Running the existing frontend-local ESLint binary from frontend then passed;58 existing tests and build also passed.
- root cause: bundled source editing and package-tool execution in one root-directory command instead of choosing the package's working directory.
- correct: run frontend checks with workdir set to frontend and invoke its existing node_modules binaries or package scripts. Preserve the interrupted launch as unverified; never treat empty output from a running process as a pass or install packages to repair a working-directory mistake.

**Scope codemods to their owning subview/import (2026-10-20, preferences):**
- what: an unscoped replacement inserted a preference-only disabled fieldset into Profile History, causing a JSX parse failure; a later import patch briefly placed OTHER_OPTION in lucide-react's import. Both were corrected before final verification. A new browser tab also retained its982px default after an earlier1920px override, so the desktop evidence was relabelled to its measured size rather than claimed as1920px.
- root cause: matched repeated syntax without its enclosing owner, and assumed a viewport setting would carry to a newly created tab.
- correct: anchor edits to the specific subview and qualified import, inspect the resulting import/block and parse/build before browser QA. Reacquire viewport control after creating a tab and assert actual dimensions before naming screenshots; keep failed attempts distinct from final fresh-tab evidence.

**Bound each inspection before executing it (2026-10-20, preference interview):**
- what: whole spec/MEMORY reads and broad matching exceeded output budgets; a later Get-Content -Raw piped to Select-String matched an entire source file. A shell-glob AuthContext search also failed before exact-path discovery. These were inspection failures, not application defects.
- root cause: bounded tool output after selecting oversized inputs; treated a raw multiline string as line-oriented input and assumed shell wildcard expansion for rg paths.
- correct: discover exact paths with rg --files; read current document sections with bounded line ranges and use rg -n -m with narrow patterns. Budget the combined response before batching; re-read only the necessary truncated section and never treat truncated inspection as complete evidence.

**Dispose development preview roots across HMR (2026-10-18):**
- what: editing CreateRecipe's synthetic preview entry while it was open invoked createRoot again, producing duplicate-root/removeChild errors in that old tab. Fresh navigation worked; the confirmation tab had no errors after cleanup was added.
- root cause: the standalone QA entry created a React root at module scope without disposing it when Vite replaced the module.
- correct: retain the preview root and register HMR disposal to unmount it. After repairing a preview entry, confirm from a fresh tab and distinguish historical fixture warnings from application runtime errors.

**Local preview reachability and async control verification (2026-10-18):**
- what: the previous frontend server had stopped. A new sandboxed Vite process reported ready but the desktop browser timed out; restarting that owned process outside the sandbox made the same URL reachable. A language radio check also reported failure before its async account save settled, although the next snapshot confirmed English was selected.
- root cause: treated process readiness as browser reachability and an immediate control-check result as completion of an asynchronous persisted change.
- correct: verify the preview from the selected browser. If a ready sandbox server remains unreachable, stop only the server you launched and use the approved local preview execution path. After persisted control actions, await the resulting label/selected state before retrying; do not repeat a change already confirmed by the next snapshot.

**Native date automation is not a committed form value (2026-10-18):**
- what: AddIngredient QA's date fill displayed an ISO date in the accessibility snapshot, but the controlled input's DOM value and saved synthetic payload stayed empty/null. Repeating fill, native keys and calendar activation did not establish a committed date.
- root cause: treated an accessibility representation of attempted native input as evidence that the controlled React state had received a complete change; browser-native date subcontrols were not reliably controlled by the available automation.
- correct: verify date DOM value after blur and the submitted payload before claiming date entry works. If supported actions do not commit a value, stop repeating them, record the verification limit and preserve unchanged handlers rather than modifying application logic to satisfy automation.

**Preserve motion physics and measure through supported browser reads (2026-10-18):**
- what: the recipe-sheet visual refinement replaced existing300/30springs with a180ms CSS transition; the user requested the original animation back. Four red spring/lifecycle tests and actual intermediate/settled browser positions verify restoration. A frame-sampling attempt failed because requestAnimationFrame is unavailable in the browser tool's read-only evaluation scope; concurrent repeated reads returned unchanged values and were not a frame-rate trace.
- root cause: treated motion physics as interchangeable styling and assumed the browser tool evaluation scope exposes every page global and executes independent commands concurrently.
- correct: preserve the incumbent animation type/parameters when refining a moving surface unless the user asks otherwise. Reuse the installed animation library, stop interrupted animations, respect reduced motion and verify live intermediate/end geometry with supported DOM reads. Do not label concurrent reads as a frame trace or claim performance from static captures.

**Preserve automatic gestures during visual refinements (2026-10-18):**
- what: the recipe-card redesign replaced the original edge-driven automatic expansion/collapse with handle-only snapping and made the scrollbar visible. The user requested both original behaviors back; four red regressions captured the missing shared handlers, then passed after restoration.
- root cause: treated existing interaction behavior as incidental styling instead of part of the refinement's preservation scope.
- correct: inventory wheel, touch, keyboard and boundary behavior before replacing a scroll container, and preserve each behavior unless the user requests its removal. Test resize-induced scroll clamping separately from user input. For native browser scroll assertions, await the resulting state selector before recording a verdict; a key or wheel event may finish asynchronously.

**Keep preview syntax and viewport evidence tied to the actual browser tab (2026-10-18):**
- what: the first recipe preview embedded JSX in an HTML module and rendered blank; moving its source to a .jsx module fixed Vite handling. A stale HMR tab required replacement, and a cached viewport capability then left the new tab at1920px despite intended320px checks. Reacquiring the capability and asserting innerWidth/innerHeight produced confirmed320px evidence. Early screenshots during the sheet transition did not represent its settled bounds.
- root cause: assumed inline HTML modules accept JSX and that viewport bindings/animation frames carry unchanged across tabs.
- correct: keep JSX previews in .jsx files, export their component for the existing lint rules, and import them from HTML. After replacing a tab, reacquire its viewport capability and assert actual dimensions before naming evidence; read settled geometry before a confirmation capture. Preserve stale/unconfirmed captures without using them as proof. Send large context-launcher output to a file before selecting bounded directives so tool truncation cannot hide instructions.

**Apply the discovery output budget before reading (2026-10-17, nutrition interview):**
- what: initial whole spec/MEMORY reads and combined historical excerpts exceeded output budgets despite existing lessons; recovered with short glossary/contract/source reads and explicitly bounded read-only agent scopes.
- root cause: applied per-command token limits after selecting oversized documents and failed to budget the combined tool response.
- correct: begin with a heading index and selected current sections; cap the total expected response across all batched commands before execution, and narrow any truncated read before treating it as evidence. Do not reread whole historical files to satisfy session startup.

**Await verification completion before dependent Git commands (2026-10-17):**
- what: an index scanner returned a running exec session, but only its output field was read; commit preparation continued before its message file existed. Git commit failed without creating a commit. An explicit rerun completed with 69 matching staged/worktree paths, no credential-pattern matches and no private paths before retrying delivery.
- root cause: discarded session_id/exit_code while formatting a tool result, confusing an early yield with completed verification.
- correct: retain the complete exec result; wait on any running session and require exit_code 0 before creating a commit or pushing. Gate dependent tool calls on completed results, not empty output.

**Bound verification discovery and diagnose Windows local-socket stalls (2026-10-17):**
- what: bare node --test and repository-wide frontend lint also traversed ignored copied checkouts under frontend/tmp; explicit test/source paths isolated the current code. Backend offline verification stalled before async tests; a temporary faulthandler trace located Windows asyncio's internal socketpair accept. The same guarded checks progressed when run outside the restricted sandbox.
- root cause: default tool discovery includes local archives, and sandbox socket restrictions can block the event loop's internal loopback setup even when the repository guard permits that setup.
- correct: enumerate current frontend/test/*.test.js and lint explicit source paths; if offline async tests stall, capture a traceback before retrying and retain the existing external-network/non-SQLite guards when requesting sandbox escalation. Never treat an interrupted run as a pass.

**Respect shared render dependencies and ARIA label ownership in UI tests (2026-10-17):**
- what: initial Help render tests omitted Profile's required historyBrowse/cookingHistory props, so shared history calculation failed before reaching Help. After supplying the existing contract, all34 checks passed. A browser caution probe then queried the heading's help-terms ID rather than its enclosing section, producing a false absence; the correct section selector confirmed the full text.
- root cause: assumed a non-history view bypasses shared render calculations and that an aria-labelledby target owns the labelled region's whole text.
- correct: supply the component's complete required props for every view; inspect which element owns an ID before asserting content, and query the labelled section for its body. Fix fixture/query mistakes without weakening assertions or changing production behavior.

**Verify state after a rejected multi-file patch (2026-10-17):**
- what: the initial shared-drag patch expected the wrong section immediately after Favorites' category strip. apply_patch rejected it; a focused check confirmed the new component was absent and the previous My Fridge source remained intact before the corrected patch.
- root cause: assumed the Favorites strip was followed directly by the grid rather than its existing empty-state branches.
- correct: inspect the exact surrounding block before patching; after a multi-file rejection, verify affected paths before retrying instead of assuming either partial edits or successful changes. Preserve unrelated branch/error/empty-state behavior.

**Separate a drag's trailing click from keyboard activation (2026-10-17):**
- what: extending Home category dragging exposed that the older filter-strip guard consumed any next activation when its moved flag remained set, including a keyboard click after leaving a drag.
- root cause: selection suppression checked only shared gesture state and ignored how the click was produced; drag handlers were also tied to one row ref.
- correct: use the event's currentTarget for reusable row dragging, reset gesture state before dispatch, and suppress only a moved gesture's mouse click. Test keyboard activation after mouseleave, the next ordinary click, secondary/released mouse buttons and independent rows.

**Make action-looking text an operable control (2026-10-17):**
- what: Home's See all looked clickable but was a span without a handler, so users could not expose categories beyond the horizontal strip through that action.
- root cause: presentation shipped without an interaction or regression test for the promised action.
- correct: implement actions with native buttons and visible keyboard focus; for disclosures expose expanded state and the controlled region. Test expand/collapse plus the real category-filter path and verify existing search/selection state is retained.

**Use robust boundaries when replacing JSX render blocks (2026-10-17):**
- what: a Custom Cooking source transform first failed on nested template quoting, then a CRLF-sensitive anchor and an unanchored substring-uniqueness assertion. All failures stopped before writing; a line-anchored render boundary succeeded and the pre-render component handlers were independently compared unchanged with HEAD.
- root cause: mixed shell/JavaScript quoting and text/line boundaries without accounting for CRLF or deeper-indented map returns.
- correct: prefer apply_patch for JSX; if a scripted transform is necessary, use a verified start-of-line boundary or AST, reject missing anchors before writes, set UTF-8 before piping bilingual source, and compare preserved regions afterward. Never treat a script-launch/anchor failure as an application or verification failure.

**Verify screenshot format and clip emulated browser captures (2026-10-17):**
- what: full-frame viewport-emulation screenshots included a large backing canvas; early JPEG bytes were saved with PNG names, and reading those bytes as PNG headers produced meaningless dimensions. Final delivery uses a JPEG clipped to the observed 390×844 shell after the viewport settled; earlier captures remain historical failed evidence.
- root cause: assumed full-frame screenshots follow emulated CSS dimensions and inferred the image format from the chosen filename.
- correct: inspect the byte signature/image decoder first; clip screenshots to current DOM bounds, verify decoded dimensions and save with the actual format before calling an artifact confirmed. Restore the temporary viewport override afterward.

**Keep tab highlighting and page navigation consistent (2026-10-17):**
- what: Cooking nav from Favorites/Profile updated the active tab but stayed on the originating page; the shared handler omitted both source views. A seven-source regression reproduced exactly those two failures before the fix.
- root cause: page-entry coverage was a manually enumerated guard, while tab highlighting happened unconditionally; previous tests did not exercise these entry points.
- correct: trace every caller of the shared navigation handler; test actual destination and selected-recipe state for every supported source, not just the highlighted tab. Preserve intentional recipe-flow guards. Scope documentation searches to the known ADR directory instead of traversing unrelated evidence trees.

**Bind browser capability handles explicitly (2026-10-17):**
- what: language UI QA referenced the documentation example's `browser` identifier although only a tab handle was bound; the runtime rejected that capability lookup. Binding the selected browser through the documented API resolved it. An expected controlled-radio rollback on synthetic save failure also rejected `check()`; the subsequent DOM confirmed the original selection and error.
- root cause: assumed an example variable was initialized and treated `check()` as suitable for a deliberately rejected save.
- correct: bind a named handle before capability use; use click plus the resulting DOM state for failure/rollback scenarios, and verify settled busy/locale/selection before saving evidence. Preserve the distinction between an automation assertion and an application failure.

**Locate UI targets and bound inspection output (2026-10-17):**
- what: the spacing audit initially truncated broad spec/source reads, passed an unverified MyFridge.jsx path to design context and used an unsupported PowerShell literal glob in rg. Subsequent file enumeration located UserIngredients.jsx; focused reads/render tests supplied the evidence. No backend changes occurred.
- root cause: guessed a filename from the visible page title and underestimated the size of historical documents/search output.
- correct: enumerate frontend filenames before selecting targets; read only relevant capped sections and use rg's `-g` filter instead of shell path globs. Treat truncated output as partial evidence, and inspect check exit codes before running dependent commands.

**Normalize PowerShell JSON values before exact assertions (2026-10-17):**
- what: the first design-sidecar verification compared `generatedAt` to a string after `ConvertFrom-Json`; PowerShell had materialized the ISO value as `System.DateTime`. A second assertion read `.PSObject.Properties.Count` directly instead of forcing property enumeration into an array. Both checks failed even though the serialized sidecar values were correct.
- root cause: assumed `ConvertFrom-Json` preserves ISO date strings and that adapted-member collections expose a scalar count consistently.
- correct: inspect parsed types, compare dates with `ToUniversalTime().ToString(...)` and invariant culture, and count properties with `@($object.PSObject.Properties).Count`. Validate the raw JSON token when exact serialization matters. Treat these as verification-harness failures, not sidecar-content failures.

**Distinguish no-index differences from whitespace diagnostics (2026-10-17):**
- what: final static verification initially treated exit1 from a clean new-file `git diff --no-index --check /dev/null` comparison as whitespace failure. Output contained only the existing CRLF advisory; a corrected diagnostic check passed all six new files without editing them.
- root cause: applied ordinary command-success semantics to a Git diff operation that reports differences with exit1, rather than checking its diagnostic output separately.
- correct: accept only documented no-index difference exits with no actual whitespace diagnostics, reject higher/error exits, and filter only the observed CRLF advisory. Keep the failed verification attempt distinct from the subsequent clean check; never edit source to satisfy a misclassified tool status.

**Use an HTML discard dialog for controllable History navigation (2026-10-17):**
- what: initial JavaScript confirm stalled the in-app browser's dialog/focus automation; dismiss/close/Escape attempts timed out and a second in-app tab did not navigate. Local sandbox socket access also blocked the first Vite preview. Oversized combined source reads and one PowerShell literal-glob search repeated earlier discovery failures. Completed QA using a standard HTML dialog and a separate Brave synthetic session; no backend/provider request or real account operation occurred.
- root cause: native JavaScript modal interfered with the browser automation focus path, and the sandbox denied localhost sockets; repeated recovery attempts and combined long outputs delayed diagnosis. These are distinct from a failed product save.
- correct: use the existing narrow source paths and cap total batched output; pass directories with rg globs rather than shell literal wildcard paths. For dirty-edit confirmation use an accessible HTML dialog with explicit Keep editing/Discard and test Escape. On a blocked native modal, stop repeated focus-dependent recovery and use another permitted synthetic session. For demonstrated sandbox socket denial, stop the sandbox preview normally and launch the same local fixture server through reviewed host execution. Retain failed evidence and distinguish synthetic QA from live integration.

**Bound Package1 interview discovery (2026-10-16):**
- what: initial full spec/MEMORY reads and later combined long excerpts exceeded output budgets; delegated broad discovery reached inaccessible held-out directory names without reading their contents. Parent reads also guessed absent personalization.py and normalizeThai.js paths; discovery confirmed the existing helper is in thaiText.js. The required Impeccable context output also exceeded its display cap; recovered with exact source/document reads. No application/backend change occurred.
- root cause: repeated whole-history and filename assumptions despite existing discovery lessons; capped individual commands without capping the combined tool output.
- correct: start with the exact selected spec section, cap total output before batching reads, and give delegates an explicit allowed-path list excluding evaluation/private trees. Discover source filenames before reading and treat truncated/absent-path output as incomplete evidence.

**Use the user's diagram language and distinguish responsibilities from deployments (2026-10-16):**
- what: prior system-diagram guidance substituted expanded Mermaid views for the user's Eraser figure and suggested renaming conceptual helpers; user reported some parts looked strange/nonexistent and supplied actual DSL. It did not identify the exact disputed boxes. Initial follow-up combined reads again truncated; recovered with exact bounded function reads and today's checker changes.
- root cause: expanded a diagram-refresh request before inspecting its native editable source and did not sufficiently distinguish logical responsibilities/table domains from deployed services/databases; assumed yesterday's source description remained current.
- correct: edit the supplied native DSL, preserve valid conceptual names, and map every added node/edge to inspected source. Explicitly label deployment boundaries and exclude unimplemented future modules from a current-state view. Re-read current spec headings and touched code after date/context changes; cap long historical output and do not invent which point the user disputed. Verify syntax against official docs and distinguish static checks from actual parser/render evidence.

**Preserve identity boundaries and validate actual use in recipe checks (2026-10-16):**
- what: first pure regressions exposed Thai SARA AM mismatch in method patterns and oil embedded in air-fryer equipment; crafted development cases exposed น้ำส้มสายชู/น้ำ, egg noodles/egg and ข้าว/ข่า collisions, same-pan Flavor continuation gaps, negated separation and absent-title-list scope. Affected fixtures also omitted declared pantry use, canonical basil inventory and the existing Notification table/mock. Corrected shared helpers and representative fixtures; final226affected/full1012offline tests pass with guard violations0.
- root cause: independent pattern normalization, substring-only ingredient spans, per-clause Flavor co-occurrence and stale fake-provider/database fixtures hid intended semantics. The first sandbox TestClient run stalled like the prior documented Windows guard case; an unbounded wrapper delayed diagnosis.
- correct: normalize text and Thai regex literals consistently; mask recognized longer ingredient/equipment names before short references; track only explicit same-component continuations and affirmative actions; propagate absence only through explicit conjunctions. Test both positive and negative forms. Keep fixture inventory/declarations/schema current without weakening Allergy expectations. Bound test duration, persist live logs and rerun the unchanged offline guard on the permitted host when sandbox stalls. Compare assertion expectations separately from intentionally changed fixture-call inputs; distinguish synthetic ERROR logs from unittest ERROR headers. Use capped reads instead of repeating whole-history output.


**Keep five-check planning evidence bounded and UTF-8 (2026-10-16):**
- what: several combined planning reads were truncated; a Python bilingual alias listing printed mojibake until stdout was explicitly set to UTF-8. A delegated filename search was too broad and entered held-out-directory names/access-denied entries; no held-out contents were opened. Recovered with exact files, compact table extraction and UTF-8 read-back before review conclusions.
- root cause: repeated line-based output assumptions and Windows default stdout encoding; insufficient directory scoping in delegated discovery.
- correct: give sub-agents explicit allowed source paths; never search held-out trees for development. Set Python stdout to UTF-8 before mixed-language output, cap each read by expected text volume, and inspect a complete bounded extract before using it as evidence.

**Gate publication checks and account for concurrent shared documents (2026-10-16):**
- what: a post-commit worktree hash audit correctly detected a concurrent MEMORY.md update, but the surrounding tool script still advanced to normal push after reporting the nonzero check result. All39commit blobs had already matched the verified candidate; independent remote verification matched12496fc2. Inspected/preserved the concurrent documentation and confirmed102other pre-existing hashes unchanged.
- root cause: treated a blanket unchanged-file assumption as valid across concurrent work and did not gate a dependent mutation on the preceding tool exit code.
- correct: inspect every prerequisite exit code before performing a dependent mutation. Capture content snapshots when byte-preservation comparisons must distinguish concurrent edits; classify inspected concurrent document changes separately and never overwrite them to make a snapshot check pass.

**Use compact status facts instead of repeatedly printing historical paragraphs (2026-10-16):**
- what: remaining-feature discovery again truncated combined long Thai spec/source reads and initially guessed notifications_repository.py before filename discovery showed notification_repository.py. Recovered with exact current functions, narrow searches, a retained frontend test log and isolated pure-helper probes.
- root cause: limited line counts without accounting for long paragraphs and total token volume, and inferred a repository filename from the feature name.
- correct: discover exact paths first; cap each read by both lines and expected paragraph size, extract only needed facts, and retain verbose evidence in a log. Check the newest dated completion before reporting an older backlog entry; do not treat truncated output as complete evidence or re-run completed live work.

**Cap discovery output before system-diagram advice (2026-10-15):**
- what: initial whole-spec and combined historical reads were truncated; a later rg call used wildcard path arguments that PowerShell passed literally. Initial static verification stopped on Windows default text decoding; explicit UTF-8 rerun passes24assertions. Recovered with bounded exact source/function ranges and verified current behavior before writing guidance.
- root cause: repeated whole-history discovery despite existing output-bound lessons, assumed shell wildcard expansion for native rg and omitted encoding on some Python text reads.
- correct: start with a capped heading index, read only relevant exact ranges, and pass directories plus rg -g filters or observed literal filenames. Specify UTF-8 for all Python project-text reads on Windows. Treat truncated/failed reads as incomplete; distinguish current source evidence from superseded historical diagram notes and future plans.

**Separate XML content preservation from formatting and inspect new edge markers (2026-10-15, notification ER):**
- what: ER preservation assertion initially rejected only the old final cell's changed indentation tail after appending cells; recursive tag/attributes/text/children comparison verified unchanged semantic content. First new edge passed table-collision checks but ran through old FK optional circles and placed its label over another label; visual review caught both and moving the new corridor/label fixed them. Initial broad combined reads again truncated; exact model/migration and existing verification scripts supplied the necessary context.
- root cause: serialized XML whitespace was mistaken for graph changes, and geometric table checks do not detect marker/label intersections; repeated oversized discovery output.
- correct: compare recursive XML content/geometry while ignoring formatting whitespace, preserve previous dated artifacts, and inspect actual renderer images for marker and label collisions after structural checks. Use capped exact source ranges, rerun corrected checks, and distinguish prior deployment receipts from a fresh READ ONLY/ROLLBACK schema check.

**Confirm stable photo/loading state before delivery captures (2026-10-15):**
- what: first post-navigation notification screenshot showed pending opacity and unloaded logo/photo; the earlier single-toast locator had also expired after its normal8-second timer. Recovered by focusing a real toast action immediately in the synthetic fixture and capturing the list only after DOM confirmed no disabled row and loaded image.
- root cause: assumed a navigation snapshot implied data/images were ready and a transient toast would remain visible across tool calls.
- correct: after navigation check the actual pending controls and image complete/naturalWidth before taking the deliverable screenshot. For transient UI, focus an existing action promptly to use its designed timeout pause. Preserve normal product timing rather than extending it for QA.

**Diagnose Windows sandbox realpath stalls without weakening guards (2026-10-15, notifications):**
- what: guarded notification TestClient runs hung before the first assertion; a faulthandler trace identified inspect.stack→ntpath.realpath inside the existing offline guard during asyncio socketpair startup. Sandbox Vite build separately denied realpath. Host runs passed with original guards, synthetic keys/SQLite,22new and87affected backend tests. Initial SSR timestamp assertions expected lowercase while React emitted camel-case dateTime; semantic case-insensitive attribute checks passed. Browser mirror rejected window fixture-state reads; actual visible DOM/read/pagination/save states were used instead. The initial fixture lacked Profile's actual BrowserRouter context; restoring the real wrapper verified its bell. A toast covering the bell meant the visible View notifications action, not the covered bell, was the correct entry during toast presentation.
- root cause: sandbox Windows path resolution stalls/ACL denial differ from host execution; assumed serialized attribute casing and access to non-DOM globals. A recipe QA fixture also omitted the actual always-called allergy-preflight endpoint, so a blocked synthetic request prevented generation until the fixture was corrected.
- correct: capture a bounded stack when a guarded request stalls, stop the stuck test and rerun unchanged guards via permitted host execution. Set UTF-8 stdout, preserve failed logs, and never disable network/DB guards or change business assertions for sandbox failures. Assert HTML attribute semantics case-insensitively; use visible DOM in the browser mirror. Inventory actual preflight endpoints and provider/router wrappers before mocking a flow, reload the explicit fixture after edits, and distinguish missing-fixture behavior from product failures. Inspect the actual visible state after an ineffective click; use the toast's entry action when it covers the header.

**Preserve loaded notification pages across explicit reads (2026-10-15):**
- what: initial row activation refreshed only the first20feed records, and a same-content ingredient refetch could also trigger reconciliation and reset the loaded range. Corrected to use read RPC's authoritative count, update the confirmed row locally and reconcile only actual ingredient-ID/expiry changes. Real browser25-row target/back flow retained24remaining rows and count24; actual-handler/effect tests cover the same behavior and distinguish target-fetch failure from a failed read save.
- root cause: reused a first-page refresh for a local confirmed mutation and treated a new array reference as an inventory-date change.
- correct: after confirmed row reads, update that row/count without discarding loaded pages, invalidate stale feed requests, and compare actual expiry identity before reconciling. Test a target/back flow after loading more than one page; report a subsequent unavailable target separately from read persistence.

**Keep notification discovery/review reads and patch anchors bounded (2026-10-15):**
- what: combined source/skill/status reads again exceeded output budgets, a search used backend-relative paths while cwd was frontend, and documenter guessed source filenames before recovering exact paths. A multi-file docs patch failed on a partial-line anchor; verified it applied nothing before reapplying exact anchors.
- root cause: ignored long-line/combined-output budgets and mixed cwd-relative assumptions with exact filename/patch-line requirements.
- correct: use per-call bounded source ranges and observed paths relative to the active cwd, then cap total batched output. Search filenames before opening them, and use full exact-line patch anchors. Verify a failed multi-file patch changed nothing before retrying; never use truncated/missing reads as evidence.

**Bound notification discovery and use observed page ownership (2026-10-15):**
- what: initial whole-spec/combined reads were truncated and an unexcluded frontend inventory entered node_modules. A guessed Home.jsx read failed; actual Home lives in App.jsx. Recovered with bounded exact reads and a read-only source inspection before making conclusions.
- root cause: repeated broad discovery despite recorded output limits and assumed a page filename from its visible name.
- correct: start with capped spec headings/relevant sections; exclude node_modules, venv, tmp and archived trees before every inventory. Resolve a screen to its observed component before reading it. Never treat truncated output or a failed path lookup as complete evidence.

**Bound slide-advice discovery (2026-10-14):**
- what: initial spec/MEMORY reads and a broad heading search were truncated during a small slide-example recommendation; recovered with the exact RAG section and limited source matches.
- root cause: chose broad line counts before accounting for long historical entries and Thai token volume.
- correct: for slide advice, read a capped relevant-heading search first, then a short exact section; cap match counts and source line lengths before executing. Do not treat truncated output as complete evidence.

**Verify focus after disabled transitions and respect browser masking (2026-10-14):**
- what: reset UI refinement disabled OTP during resend, so the existing immediate focus call targeted a disabled input. Fixed with deferred frame focus and confirmed activeElement.id=otp-code after real cooldown/resend. Initial QA value comparisons failed because credential DOM values were redacted; compareDocumentPosition was unavailable in the read-only browser mirror, and an exact geometry assertion rejected a0.2px rounding difference. A stored HMR LocaleProvider error was distinguished from a fresh fixture's zero console errors.
- root cause: preserved a focus action without checking its new disabled timing, treated sanitized browser values as real input data, assumed full DOM API support and exact pixel arithmetic, and mixed old-document logs with current runtime evidence.
- correct: schedule focus after controls re-enable and assert the browser's active element. Verify masked credential behavior with visible enabled/error/navigation states; test exact normalization in isolated handler tests without trying to recover redacted values. Use supported DOM geometry with a named1px rounding tolerance, reopen/verify fixture markers after HMR, and inspect fresh-document logs before attributing old console errors to current code.

**Revalidate isolated auth fixtures after Vite reload (2026-10-14):**
- what: an auth QA fixture replaced its URL with /login or /onboarding; a later HMR/full reload loaded the normal app and removed its fetch interception. One synthetic register attempt therefore tried the proxy; Vite logged ECONNREFUSED 127.0.0.1:8000, so no backend was reached. Its generic error was not accepted as duplicate-email evidence. Reopened the fresh fixture with a DOM marker/request log and confirmed the intended duplicate-email and English states. Early large combined spec/MEMORY reads also repeated truncation and a guessed optional api.js read was absent.
- root cause: assumed in-memory fixture interception survived a document reload and took immediate post-action snapshots/screenshots before React/compositor caught up; discovery also ignored bounded-output guidance.
- correct: finish source edits before isolated browser checks; reopen the explicit fixture URL after any full reload and verify its DOM marker before submitting. Confirm the target locale/state from a fresh snapshot before selecting a translated control, and capture final images only after the resulting page is observed. Treat proxy attempts, refused connections and fixture responses as distinct evidence. Read bounded relevant spec/MEMORY sections and discover exact source filenames before opening them.

**Bound README refresh discovery before running it (2026-10-14):**
- what: initial whole-spec and combined Thai source reads were truncated; guessed session/email/context paths were absent, and the first verbal untracked count42was corrected to43using porcelain -uall. No conclusion relied on the failed paths. Sandbox GitHub/worktree/index access failures were resolved through reviewed commands. Initial staged README byte comparison rejected Git's CRLF-to-LF normalization; decoded text was identical.
- root cause: started discovery without applying existing output-bound and filename-discovery instructions, counted grouped status output by eye, and compared raw working bytes with Git-normalized documentation blobs.
- correct: read spec headings before bounded relevant ranges, discover source filenames with scoped rg before opening them, and calculate modified/untracked/staged counts from git status --porcelain=v1 -uall. Compare branch commits with live remote heads and their reachability before calling an upstream-ahead commit unpublished; distinguish ignored private evidence from ordinary untracked files. For normal text docs, verify staged text with explicit CRLF-to-LF normalization; preserve raw hashes separately and do not apply this exception to pinned evidence bytes.

**Bound barcode slide-example discovery (2026-10-14):**
- what: initial whole-spec read and backend-wide barcode search exceeded the output budget and entered venv; recovered with the exact barcode contract, endpoint, tests and frontend callers before preparing the example.
- root cause: repeated broad discovery despite existing bounded-read guidance.
- correct: start with bounded relevant spec sections and exact source files; exclude venv from every backend-wide search, and never use truncated output as complete evidence. Verify illustrative API payloads against unchanged source with a mocked provider and label them as examples rather than live product responses.

**Bound artifact inspection and compare logical uniqueness (2026-10-14, ER):**
- what: initial whole spec/MEMORY and broad docs reads repeated truncation/denied archived paths. Default Python lacked SQLAlchemy; test venv lacked pgvector; existing backend/venv supported the read-only metadata check. Migration/ORM equality initially differed for refresh_tokens because ORM represents unique+index as a unique index while migration also declares a UNIQUE constraint. Geometry check initially rejected <0.04px renderer rounding; a patch failed on a guessed MEMORY heading and applied nothing.
- root cause: ignored bounded-read lessons, selected runtimes without checking required imports, compared constraint representation rather than enforcement and assumed exact floating ports/heading.
- correct: use known paths and bounded relevant spec sections; preflight all imports and use -B for source-only checks; compare the union of UNIQUE constraints and unique indexes without discarding their enforcing columns; bound renderer rounding explicitly to0.1px; read exact patch anchors and verify failed patches applied nothing. Retain failed checks, rerun corrected complete checks, and never claim fresh live DB verification when Docker is unavailable.

**Bound six-check review discovery (2026-10-14):**
- what: whole spec and several combined reads were truncated; a backend-wide rg reached venv, and guessed optional documentation/base paths were absent. Recovered with observed literal source files, bounded function reads and 30 source-bound diagnostic assertions; no runtime mutation or conclusion used missing-path output.
- root cause: repeated broad output budgets and guessed support-file names despite earlier bounded-read instructions.
- correct: read spec headings with per-line limits, then only the exact relevant section; restrict searches to observed source directories and exclude venv/archives. Discover a supporting filename before reading it; split reads by function and never treat truncated output as complete evidence.

**Bind PDF reviews to the supplied exact file and bound source reads (2026-10-14, Chapter3):**
- what: first extraction tried unavailable fitz; fallback recursive selection of a filename ending in3 selected N3.pdf rather than the supplied thesis. No thesis conclusion used that extract; corrected exact-path extraction rendered/read the37-page Chapter3. Several combined source reads were truncated; guessed auth paths and PowerShell literal wildcards also failed read-only before observed filenames/directory -g checks succeeded.
- root cause: weakened exact-file identity while avoiding non-ASCII stdin arguments, assumed optional PDF module availability, and repeated broad output/glob/path assumptions.
- correct: resolve the user's exact LiteralPath in PowerShell, pass it via a task-specific environment variable, assert PDF identity/page count before analysis, and use detected pdfplumber/pypdfium2 without installing. Locate source names first, use rg directory plus -g rather than literal shell wildcard paths, and split bounded reads; never use a truncated read as complete source evidence.

**Verify dependency-link creation before reporting it (2026-10-14, cooking-time delivery):**
- what: sandbox New-Item denied the source-only export junction, but its nonterminating error let a success line print; frontend imports then failed. Verified reviewed junction creation fixed imports (11/11); a separate sandbox Vite realpath denial required reviewed build execution, which passed.
- root cause: treated a PowerShell cmdlet error as terminating and assumed the link existed before checking it.
- correct: use ErrorAction Stop, verify the junction type/target and an expected dependency file before running tests or reporting success. Keep failed setup/build attempts separate; rerun unchanged checks through permitted execution without installing packages or changing assertions.

**Use observed host browser locations for sandbox QA (2026-10-14, cooking time):**
- what: the in-app tab call timed out; node ESM import/Playwright launches then failed against a sandbox browser cache. Registry discovery found existing host Edge, which passed actual-app QA through a reviewed headless command.
- root cause: package import behavior and per-user cache paths differ inside the sandbox from the host's installed browser locations.
- correct: keep failures separate, discover registered existing browser executables and launch the observed path through the permitted host test runner. Do not install a browser/package, guess executable locations or claim a failed launch performed QA; block API writes when language/auth are test fixtures.

**Honor synthetic credential length checks (2026-10-14, cooking time):**
- what: seed tests passed, but endpoint-test import rejected the synthetic OTP key as shorter than 32 bytes; no endpoint assertions ran in that attempt.
- root cause: used a descriptive dummy key without checking its length against otp.py's configuration guard.
- correct: supply synthetic JWT/OTP keys longer than 32 bytes before importing endpoint modules, retain the failed run and rerun the unchanged offline tests. Never use deployment secrets or weaken the length guard.

**Bound session-start reads before combining output (2026-10-14, RecipeDetail):**
- what: combined whole spec/MEMORY reads exceeded output limits again; narrower heading and relevant source reads followed before the edit.
- what: later cooking-time proposal discovery again entered archived docs checkouts and two inaccessible directories; the known scoped plan/contract paths were used afterward.
- root cause: large historical logs were read together despite the existing bounded-discovery rule.
- correct: start with bounded spec headings/current sections and relevant MEMORY entries in separate output budgets; never treat truncated historical output as a complete read.

**Preflight auth configuration in source-only image checks (2026-10-14):**
- what: clean-export delivery checks passed the5seed tests but twice failed endpoint-test import because JWT_SECRET_KEY, then OTP_HMAC_SECRET, was absent. An inspection also guessed nonexistent emailer.py. Final check with synthetic keys/in-memory DB/empty provider keys passed8/8 without copying deployment secrets.
- root cause: source-only export intentionally omits .env, but the initial harness did not inventory startup-required configuration and guessed a supporting filename.
- correct: discover required environment reads/import-time validation before starting exported endpoint tests; provide all required synthetic keys, in-memory DB and empty provider keys. Discover actual module filenames instead of guessing; preserve failed checks as failures and publish only after configured checks pass.

**Keep image diagnosis discovery bounded (2026-10-14):**
- what: initial whole-spec/combined keyword reads exceeded output budgets again; PowerShell wildcard arguments passed to rg failed, broad docs discovery entered archived QA trees, and follow-up inspection guessed a nonexistent eval/offline_guard.py. Scoped source reads and reviewed read-only HTTP probes then verified the actual image404s. No backend or DB write occurred during diagnosis.
- root cause: ignored existing bounded-discovery lessons and used wildcard paths without first discovering actual files.
- correct: read relevant spec headings/ranges with bounded line lengths; pass observed literal file paths or rg glob filters; restrict ADR discovery to docs/adr and exclude archived checkouts. Discover actual helper filenames before reading them. Treat truncated or failed inspection as incomplete, never as verification.

**Align completion with the requested actual-data outcome (2026-10-14, N3):**
- what: reported the N3 code/tests as complete while actual DB stayed unchanged; user clarified their approval meant fixing the real application data. Acknowledged the mismatch and resumed exact-target/backup/snapshot checks for the bounded live correction.
- root cause: the implementation proposal split offline work from live activation without making that intermediate outcome match the user's original request; then stopped at the intermediate milestone.
- correct: state code-versus-actual-data effects before requesting approval and track the user's intended end result. When the user clarifies live intent, verify target/backup/reversibility, apply only the approved bounded correction, and report actual postchecks instead of treating offline tests as end-to-end completion. Do not infer authority for resets or unrelated writes.

**Include unit basis in synthetic nutrition row identity (2026-10-14):**
- what: a new synthetic N3 scoring assertion initially failed row identity because its accepted-source fixture omitted unit_basis; adding the observed100g basis corrected the fixture. No frozen labels or evaluator code were changed.
- root cause: the fixture used source/ref only although the existing identity helper compares source/ref/basis.
- correct: inspect the scorer's identity tuple before composing fixtures and include every required field. Keep fixture failures separate from product failures, then rerun the guarded regression suite after correction.

**Run temporary-file nutrition regressions with verified filesystem permissions (2026-10-14):**
- what: all11 new synthetic N3 tests passed, but the larger nutrition run reported24 errors because sandbox OS-temp fixtures could not be written/cleaned. The offline network/DB guard reported zero violations. A guarded reviewed rerun was requested instead of changing production code to satisfy environment failures.
- root cause: existing tempfile-based suites inherited Windows sandbox temp-directory ACL restrictions; large exception output also exceeded the read budget.
- correct: distinguish temporary-file PermissionError from business-logic failures, keep the persistent-DB/network guard enabled, and rerun the same test command in approved execution before claiming regression success. Read bounded summaries and do not disable guards, reset DBs or broaden the implementation to fix sandbox ACLs.

**Use shared OS temp for cross-conversation handoffs (2026-10-14):**
- what: a handoff saved in sandbox GetTempPath was readable in its creating command but missing when a reviewed command tried to copy it into normal Windows temp. Recreated and verified the final requested handoff directly in shared OS temp.
- root cause: sandbox temp paths differ across executions and are not reliably visible outside the originating sandbox.
- correct: for a handoff another conversation must read, use reviewed execution to write directly to the user's shared OS temp, then verify absolute path, read-back content and saved-byte hash. Do not treat a sandbox-local temp save as cross-conversation delivery.

**Set extraction output encoding and bound context reads (2026-10-14, INMU explanation):**
- what: a whole-spec read exceeded the output budget; PDF extraction stopped on page6 because Windows cp874 stdout could not encode a bullet. Bounded follow-up extraction and page renders recovered the relevant evidence.
- root cause: ignored the recorded bounded-read rule and relied on the platform default stdout encoding for mixed-language PDF text.
- correct: read only relevant spec headings/ranges; configure Python stdout as UTF-8 before printing extracted PDF text, check exit status, and inspect complete relevant rendered pages before answering.

**Hash saved evidence bytes, not the pre-save string (2026-10-13, live nutrition audit):**
- what: audit printed a hash of JSON LF string before Path.write_text converted newlines to CRLF on Windows; final saved-file hash assertion failed. Recipe/match/result assertions passed, and saved-file digest was corrected and rechecked.
- root cause: assumed UTF-8 encoding of the source string equals saved bytes despite platform text newline translation.
- correct: compute artifact SHA256 from Path.read_bytes after saving; assert the saved-file digest before recording it in docs. Distinguish a failed artifact-hash check from a failed business-data check and retain the failed log/diagnosis.

**Observe request fields and browser capture state before fixture checks (2026-10-13, base nutrition):**
- what: a compatibility test used user_prefs instead of the existing required preferences field and failed validation in both cases; the corrected fixture passed. A hidden-tab screenshot was unavailable, and assigning to a binding from that failed call then reported undefined; shown-tab capture with a fresh binding succeeded and verified JPEG signatures.
- root cause: authored a fixture before consuming the request-model read result, and assumed a failed REPL call retained its declaration/capture capability.
- correct: read and consume the actual request model before writing dependent fixture arguments. Keep failed fixture probes separate from product failures. Confirm a rendered/capturable tab and create a fresh binding after a failed REPL declaration; verify encoding and open captures before treating them as review evidence.

**Trace base-menu provenance when sharing generated-recipe nutrition UI (2026-10-13):**
- what: the new shared nutrition section correctly preserved unknown base-menu status, but supplied no calculated detail for those menus. Base seeding already calculates numeric nutrition, while the base API exposes only nutrition and seeding can retain hand-typed fallbacks.
- root cause: extended the display using generated-response metadata without completing the separate base-menu provenance path. Presence of numeric nutrition does not distinguish seed calculations from fallback values.
- correct: trace every recipe caller through its API and persistence source before claiming detailed nutrition integration complete. Propose explicit base-menu calculation/provenance behavior for backend approval; preserve unknown status until verified, and never manufacture a complete-calculation flag from stored numbers or historic seed success.

**Inspect screenshot encoding before parsing its header (2026-10-13):**
- what: browser screenshot bytes were JPEG despite being saved with .png names; the documentation agent's initial PNG-header dimension probe was invalid. Format-aware decoding confirmed the expected dimensions and readable captures; both reviewers opened the actual images successfully.
- root cause: treated the requested output filename extension as evidence of the browser API's byte encoding.
- correct: inspect returned screenshot magic bytes or use a format-aware decoder, and choose the matching extension for new captures. Never count a failed header probe as invalid rendered evidence; retain existing review paths when references already rely on them and record the actual encoding.

**Bound discovery and bind verification to its runtime cwd (2026-10-13, fridge/nutrition):**
- what (live base-menu audit): initial combined reads again exceeded output limits; a guessed database/base.py did not exist and broad docs discovery entered archived QA trees. Recovered with bounded known-path reads and explicit docs/adr discovery; none of those failed probes is audit evidence.
- what: broad file discovery traversed dependency/QA trees and hit denied paths; large spec/context output was truncated. A translation patch used a root-relative filename from frontend cwd and did not run, and a root-cwd ESLint call found no config. The first existing Python runtime lacked sqlalchemy; sandbox endpoint checks stalled and the build returned EPERM. Corrected scoped paths/runtime/cwd and guarded reviewed execution passed. No failed probe is counted as product verification.
- root cause: reused generic recursive discovery, relative paths and runtime assumptions despite the project's existing bounded-discovery and cwd lessons.
- correct: search explicit source directories with dependency/fixture exclusions; use small headings/excerpts for large documents. Bind every command to one observed cwd and compatible runtime, using absolute file paths when scripts move between roots. Verify config/module availability before checks, inspect logs and actual exit status, and retain failed sandbox/runtime probes separately from the passing rerun.

**Verify native date automation against controlled React state (2026-10-13):**
- what: browser automation fill('') cleared the date input's DOM value while its React value attribute stayed unchanged; a save retained the old expiry. The explicit clear-expiry button then updated React state and saved null successfully.
- root cause: the automation's native date fill did not dispatch a state-changing input event in this browser; a blank visible DOM field was mistaken for a changed controlled draft. This is harness evidence, not proof the native date picker fails for a person.
- correct: after date automation, compare the visible value with the controlled value attribute and verify the saved result. Use the actual clear-date control for nullable reset checks; do not claim native-picker/date-edit coverage from fill alone or mutate state with evaluation to make a test pass.

**Preserve original translation lookup priority when refining copy (2026-10-13):**
- what: revising the Thai display label for Category to หมวดหมู่ initially captured the existing Categories Thai lookup; the full old-alias English comparison caught one mismatch before delivery, then passed after correction.
- root cause: inserting revised display labels and original lookup aliases together let a new label win over an established lookup by dictionary order.
- correct: register original Thai keys and English keys before revised Thai display aliases, and compare every previous alias in the untouched locale when changing dictionary copy. For browser evidence, separate navigation/viewport changes from screenshot saving and open every saved file to verify its actual surface and dimensions.

**Do not shadow the locale translator in render callbacks (2026-10-13):**
- what: Favorites tab rendering called a tab object as `t(t.label)` after UI translation was added, producing the reported white screen and `TypeError: t2 is not a function`. Actual-component server renders reproduced the exact error in all8 locale/tab/data cases, then passed8/8 after renaming the mapper variable.
- root cause: the existing `.map((t) => ...)` tab parameter shadowed `const { t } = useLocale()`; static translation-string inventory and a successful production build did not execute this render path.
- correct: name mapped domain objects explicitly (e.g. favoriteTab), keep translator `t` callable in every render scope, and exercise real translated component rendering for both locales and empty/populated states before declaring a translation change verified. Check no-shadow in the touched page; do not mask this root cause with an error boundary.

**Run application smoke imports from their observed runtime cwd (2026-10-13):**
- what: first PostgreSQL API postcheck imported main from project-root cwd and failed on its existing StaticFiles(directory="images") before creating synthetic test rows. Corrected to backend cwd and17checks passed with complete rollback and unchanged legacy/sequence hashes; retained the failed and corrected logs. A guessed auth_utils.py inspection was also corrected through bounded file discovery.
- root cause: imported application paths were treated as module-relative even though the observed server/test runner uses backend-relative working directory; a conventional helper filename was guessed instead of discovered.
- correct: inspect entry-point relative paths and runner cwd before importing the app, use the observed backend cwd, discover helper filenames with bounded rg paths, isolate real-schema API tests inside one rollback transaction with per-request savepoints, and assign synthetic IDs explicitly so rollback cannot advance persistent sequences.

**Separate source verification from live activation and await actual UI completion (2026-10-13):**
- what: sandboxed Python checks stalled without usable output and Vite build failed EPERM; equivalent reviewed offline checks passed. A changed-files lint invocation used root-relative pathspecs from frontend cwd and selected nothing. Browser QA asserted an image before asynchronous canvas export finished, compared transported DOM objects with cross-realm strict prototypes, and captured one320px form while its inner scroller hid the heading. All were corrected; no live schema/data changes occurred.
- root cause: assumed sandbox/runtime, pathspec cwd and async UI/capture state were interchangeable with verified execution results. Transported objects can have a different prototype even when their fields match.
- correct: record native exit codes immediately, verify cwd/pathspec output before linting, keep the offline network/SQLite guard on reviewed tests, wait for the exact visible completion state before assertions, compare transported fields or normalized JSON, and return inner scrolling to the top before validating every capture. Treat unavailable live target/revision as unverified; never equate offline migration SQL with applied schema.

**Keep lookup-based error allowlists strict and recovery controls usable (2026-10-13):**
- what: finish review found a crop error promising retry while its error flag disabled confirmation, and custom radio roles lacked arrow navigation. Contract checking also identified inherited object keys bypassing a plain-object unknown-error fallback. Fixed crop decode/export separation, native radios/focus and own-property allowlists; exercised retry/keyboard behavior and prototype-key fallbacks.
- root cause: one flag represented fatal and recoverable errors; ARIA roles supplied semantics without browser behavior; object indexing was treated as an allowlist.
- correct: distinguish fatal decode errors from retryable exports, test a failed export followed by success, prefer native radio behavior and preserve focus through async persistence, and use Map or Object.hasOwn when mapping untrusted error keys to safe copy.

**Keep filesystem and AST traversal names distinct (2026-10-13):**
- what: first profile/language UI inventory failed before writing its JSON because a directory walker and AST walker shared the same function name; the following read masked the native command exit status. No application source was transformed.
- root cause: CommonJS block-function hoisting replaced the AST walker with the filesystem walker, and the shell did not stop on Node failure.
- correct: use distinct walkDirectory/walkAst names and immediately check LASTEXITCODE before reading generated inventory. Consume only a completed JSON inventory; do not interpret a failed traversal as missing UI strings.

**Bound status-inspection output before executing (2026-10-13):**
- what (Favorites fix): repeated whole spec/MEMORY and combined reads exceeded budgets; a broad docs/frontend file inventory included source exports/node_modules and inaccessible archived fixtures. One guessed localeContext.js path and one malformed Node probe also failed. Recovered with scoped known files and a real component red/green loop; none of these failed inspections is verification evidence.
- what (profile/language planning follow-up): repeated whole spec/MEMORY and oversized combined reads exceeded the output budget before the already-recorded bounding lesson was consulted. Switched to short relevant ranges and separate skill reads; truncated output is not treated as a complete read.
- what (crop documentation follow-up): a lockfile inventory used a node_modules exclusion anchored to the wrong search root and included dependency files, truncating the combined output. Use `-g '!**/node_modules/**'` or enumerate only the known root lockfiles; the noisy inventory is not a complete dependency review.
- what: feature inventory initially printed entire spec/MEMORY and several oversized combined reads, causing truncation; it also guessed frontend/tests before discovering frontend/test. The frontend run completed with its final 29/33 summary, but assertion dumps inflated its output.
- root cause: chose output limits after broad reads rather than estimating Thai text and source-dumping test failures; inferred the test-directory name instead of discovering it.
- correct: discover paths with scoped rg --files first; read short heading-selected ranges in separate bounded calls, and redirect verbose test output to a retained log while printing only failed test names and final counts. Never treat truncated instruction/evidence output as a complete read.

**Bind detector targets to the actual working directory (2026-10-13):**
- what: a final scan launched from frontend/ with repository-relative frontend/src/... arguments warned that both targets were inaccessible, yet printed[]/exit0. Corrected scans from the repository root read the page/scanner/navigation and returned[] without access warnings.
- root cause: reused root-relative targets after changing cwd; exit0 was not sufficient evidence that files were scanned.
- correct: pass absolute targets or bind relative paths to a verified cwd, inspect warnings as well as exit status, and rerun the intended scope after inaccessible-target warnings. Never label an empty scan of missing targets a clean result.

**Respect the project force-command ban when creating QA directories (2026-10-13):**
- what: an idempotent QA-directory creation used New-Item -Force despite the project force-command prohibition. No existing file was overwritten or deleted, but the flag was unnecessary.
- root cause: reused a generic directory-creation idiom without checking the project's explicit command restriction.
- correct: check Test-Path for the intended directory and use New-Item without -Force only when absent; never add a force flag merely for convenience under this project rule.

**Separate existing frontend assertion failures from scoped UI regressions (2026-10-13):**
- what: barcode fixes passed their four new tests and scoped ESLint, but the complete frontend run passed29/33. Four failures inspect CookingPage source text or assert quantity-free payload/form behavior that disagrees with HEAD. Every file read by those failing tests, and those test files themselves, matches HEAD; this barcode change does not edit them.
- root cause: the existing suite mixes literal source-location assertions with product-contract expectations that disagree with current code. This review does not choose whether the quantity assertions or implementation should change. A green targeted run cannot justify calling the complete suite green.
- correct: retain the complete failing log, verify all failing inputs against HEAD, report targeted and full results separately, and repair unrelated contracts/tests only in a separately scoped task. Do not remove assertions or hide failures to complete a barcode UI fix.

**Press keys on a focusable UI target during browser QA (2026-10-13):**
- what: a slow-lookup repeated-Enter probe timed out on locator('body').press after the first successful submission; it was a harness action failure, not evidence that the app dispatched twice. Repeating the probe on the actual tabindex feedback container passed with one lookup.
- root cause: body was visible but not a focusable keyboard target for the locator API.
- correct: inspect the current focused element and press on a documented focusable control/container; preserve the failed step and verify the request count before claiming a repeated-key check passed. Do not alter application behavior to accommodate the harness.

**Verify browser reachability separately from local preview startup (2026-10-13):**
- what: a hidden Start-Process returned a Vite PID but no process remained on the next inspection; browser preview was refused. A persistent sandbox exec reported Vite ready, but both IAB and Brave then timed out; the shell HTTP probe also reported a forbidden socket. No UI rendering or camera result was established by those launches.
- root cause: a returned PID and a server-ready log were treated as enough to dispatch browser inspection without a verified transport path. Exact process-exit and browser transport causes are not established.
- correct: keep a critique server in a recorded persistent session, verify browser rendering independently, and stop that exact session before reporting. If sandbox transport blocks the local preview, request reviewed execution of the same existing runtime without installing packages; preserve failed attempts and never report startup logs as visual evidence.

**Let Vite transform preview package imports (2026-10-13):**
- what: the first reachable offline barcode preview was blank because its direct optimized react-dom_client.js import did not expose named createRoot. The real application component was not rendered during that failed attempt.
- root cause: the preview bypassed Vite's package-import interoperability transform by importing .vite/deps files directly.
- correct: use bare package imports in Vite-served preview modules, verify rendered DOM before reviewing the target, and classify preview import failures separately from application defects.

**Reuse the Windows socketpair exception in guarded HTTP harnesses (2026-10-13):**
- what: the first live-KG HTTP smoke blocked socket.connect unconditionally and failed while Windows asyncio created its standard-library self-pipe, before any endpoint behavior was tested. No DB mutation or provider call occurred; live-app-red-01.log is a harness error, not the product red test.
- root cause: reimplemented a stricter network guard instead of reusing the existing run_offline.py exception for socket.py's _fallback_socketpair.
- correct: allow connect only when the call stack identifies _fallback_socketpair in the actual socket.__file__, as in the existing offline runner; keep all external sockets blocked and restrict live DB access to the explicitly guarded engine. Require a valid product-level red result with guard0 before treating the subsequent green result as repair evidence; retain the harness failure separately.

**Display labels are not automatically valid allergy declarations (2026-10-13):**
- what: the first live read-only readiness receipt used ALLERGEN_LABELS as preference input and falsely marked shellfish unready despite all 26 required KG names being present; its display text สัตว์มีเปลือก is not an accepted trigger. Corrected receipts used self-checked accepted inputs and actual frontend labels, finding only fish unready.
- root cause: a diagnostic confused error-display copy with the parser's public declaration vocabulary.
- correct: assert parse_allergy_preferences returns exactly the intended key with ambiguous=False before interpreting a per-key readiness result. Check actual selectable frontend labels separately, including multi-key labels such as แพ้อาหารทะเล; never change the parser or graph to hide a diagnostic fixture error. Retain corrected and initial receipts separately and identify which is authoritative.

**Quote Git revision syntax and check native exit codes in PowerShell (2026-10-13):**
- what: an unquoted HEAD^{tree} diagnostic was rewritten into stray encoded-command arguments and git rev-parse failed, while the following ls-remote made the combined shell call return success. A quoted, explicitly checked verification then confirmed the exact tested tree before push.
- root cause: PowerShell interpreted the brace-containing argument, and native command failures were not checked before the next command.
- correct: pass revision syntax as a literal quoted argument, e.g. 'HEAD^{tree}', and throw on a nonzero LASTEXITCODE immediately after every Git delivery gate. Confirm the committed tree and remote commit separately; never treat the last command's zero exit as proof all preceding checks passed.

**Verify delivery from its exact source tree, not a convenient dirty checkout (2026-10-13):**
- what: the full working-tree suite/build passed, but the staged-source export first failed because one test required an unpublished historical report and baseline BarcodeScanner imported html5-qrcode absent from the scanner-WIP dependency installation.
- root cause: runtime source selection and local test/dependency closure differed; working-tree success could not prove source-only portability.
- correct: archive the exact staged tree and run checks there before delivery. Keep private receipts private; request separate backend approval before adding an explicit absent-receipt skip, retain full assertions when present, and never skip frozen label/hash/scoring checks. Ask before installing dependencies; use a new isolated lockfile installation, not a junction into live node_modules. Record failed runs and skipped checks explicitly; never stage unrelated scanner/package work to hide the failure.

**Use actual allergy wire contracts in integration fixtures (2026-10-13):**
- what: early integration tests assumed raw nut was an accepted preference label and /api/history returned a bare list; older endpoint tests also called an empty/partial graph healthy. These tests failed after the readiness guard.
- root cause: fixtures inferred interface/graph readiness from names instead of reading the actual parser, response envelope and approved seed policy.
- correct: use the existing UI label ถั่วเปลือกแข็ง and history.data envelope; build healthy fixtures from the actual complete seed policy, and keep explicit empty/partial/unavailable refusal tests. Do not broaden accepted labels, weaken the guard or change runtime responses merely to satisfy stale fixtures. Retain red/failed logs separately from successful verification.

**Discover paths and summarize inside the process before inspection (2026-10-13):**
- what: read-only allergy inspection guessed nonexistent backend/personalization/service.py and backend/tests/test_personalization.py, and repeated combined long-output truncation. Later scoped rg located personalization/context.py and the actual test files. No backend/DB changes occurred; the fallback diagnostic completed separately with guard0.
- root cause: inferred filenames from a module's role and requested multiple verbose source/document sections instead of respecting known output limits.
- correct: enumerate relevant paths with rg --files before passing exact files to search/read; exclude source-export/checkout/node_modules and protected test-temp trees when searching tmp, since a regex matching an ancestor directory can select thousands of unrelated descendants. Request one bounded source section per call, and write long diagnostic receipts locally while printing only counts/status/path. Never treat a truncated output or a failed guessed-path read as a completed review.

**Parenthesize arithmetic in PowerShell diagram coordinate arrays (2026-10-12):**
- what: five internal arrows in the first Validation Pipeline render had identical start/end points; PowerShell parsed @(920,$rowY+29) as an array addition and the renderer silently used only its first two entries. Visual/SVG inspection caught this before delivery.
- root cause: arithmetic inside a comma-separated array was not explicitly grouped, and the copied renderer checked text widths but not arrow coordinate arity or zero-length segments.
- correct: write coordinates as @(920,($rowY+29)); assert each point has exactly two in-bounds coordinates and each segment has distinct endpoints. Inspect the final raster and parsed SVG before delivering diagrams.

รูปแบบ: what (เกิดอะไรขึ้น) / root cause (ทำไมถึงพลาด) / correct (สิ่งที่ต้องทำแทน)

---

**Terminology overclaiming (2026-07):**
- what: label diagram/ตัวชี้วัดด้วยคำเทคนิคที่ฟังดูดี (เช่น เรียก simple `SELECT * FROM base_recipes` ว่า "RAG Query")
- root cause: อยากให้ระบบดูมี technical depth มากกว่าที่โค้ดทำจริง
- correct: ชื่อ/label ต้องตรงกับสิ่งที่โค้ดทำจริงเสมอ ถ้าเป็นแค่ DB lookup ธรรมดา อย่าเรียกด้วยศัพท์ ML/AI เฉพาะทาง (RAG, embedding, etc.) — กรรมการ/ผู้เชี่ยวชาญจับได้ทันทีถ้าถามลึกแล้วคำตอบไม่ตรง

**Circularity trap ในการวัดผล (2026-07):**
- what: เกือบตั้ง "Nutrition MAE เทียบ ground truth" เป็น headline metric
- root cause: ถ้า ground truth มาจาก DB เดียวกับที่ engine ใช้คำนวณ error จะ ~0 โดยธรรมชาติ (แค่เลขคณิตถูก ไม่ได้พิสูจน์อะไร)
- correct: metric ที่วัด contribution จริงต้องเป็น "ความแม่นยำการ parse/จับคู่ชื่อวัตถุดิบไทย → DB" เทียบ human-annotated ground truth ไม่ใช่เทียบ DB ที่ engine อ้างอิงเอง ส่วน "LLM เดาคลาดจาก DB กี่ %" ให้ใช้เป็น "แรงจูงใจของปัญหา" ไม่ใช่ metric ของ contribution

**Overclaiming metric ที่วัดไม่ได้จริงในกรอบเวลาโครงงาน (2026-07):**
- what: เกือบตั้ง KPI ตายตัวให้ Personalization ("Rating Improvement") และ Expiry Tracking ("ลด food waste X%")
- root cause: ฟีเจอร์ทั้งสองต้องใช้ longitudinal data (ใช้นานแล้วดีขึ้นจริงไหม) ซึ่งแอปใหม่ไม่มีข้อมูลสะสมพอ (cold start) และวัดในกรอบเวลา capstone ไม่ทัน
- correct: จัดเป็น "demonstrated, not measured" — โชว์ในเดโมว่าทำงานได้จริง แต่ไม่ผูก KPI ตัวเลขที่ต้องพิสูจน์ ตั้ง KPI ที่พิสูจน์ไม่ได้จริงเสียหายกว่าไม่ตั้งเลย

**Stack mismatch เวลาแนะนำ library (2026-07):**
- what: ผู้ใช้ถามว่าควรใช้ Auth.js/BetterAuth ไหม
- root cause: สองตัวนี้เป็น Node.js-only library ต้องรันบน Node runtime แต่ backend จริงคือ FastAPI (Python)
- correct: ก่อนแนะนำ library ต้องเช็คก่อนว่ามัน compatible กับ runtime/ภาษาของ backend จริง ไม่ใช่แนะนำเพราะ "เป็นที่นิยม" เฉยๆ — สำหรับ FastAPI ใช้ bcrypt+PyJWT+OAuth2PasswordBearer (เขียนเอง; เดิมเขียนว่า passlib+python-jose — แก้ 2026-09-29 ให้ตรงโค้ดจริง) หรือ fastapi-users เท่านั้น

**Blind-retry ไม่ใช่ critic-feedback loop (2026-07) — RESOLVED 2026-07, ดู spec.md:232-238:**
- what: โค้ดเดิมใน main.py (`generate_recipe_text`) มี retry loop สูงสุด 3 รอบ แต่เรียก `call_agentic_llm()` ด้วย argument ชุดเดิมทุกรอบ ไม่ส่งเหตุผลที่ fail กลับไป
- root cause: retry ถูกเข้าใจผิดว่าเท่ากับ "agentic self-correction" ทั้งที่มันคือการสุ่มใหม่เฉยๆ
- correct: critic-feedback loop ต้องส่ง `result["reason"]` จาก validation ที่ fail กลับเข้า prompt ของรอบถัดไปเสมอ
- **แก้แล้วจริง (commit `0949f304`, 2026-07):** `call_agentic_llm()` รับ `feedback=None` param, retry loop ส่ง `result["reason"]` เข้าไปจริงแล้ว — **อย่าเสนอ "แก้ blind-retry" อีกเป็นงานใหม่** สิ่งที่ยังขาดคือ **evaluation** ของ mechanism นี้ (blind-retry vs feedback-loop เทียบ retry count/success rate จริง) ยังไม่เคยทำ ไม่ใช่ตัวโค้ด — เจอ session 2026-09-13/14 ตอน design local-LLM-generator ว่า memory entry นี้ค้างข้อมูลเก่าไว้ ทำให้เกือบวางแผนซ้ำงานที่ทำไปแล้ว

**YOLO ถูกตัดออกจาก scope แล้ว (2026-07):**
- what: มีไฟล์ `backend/model/yolo11n_food.pt` อยู่ในโปรเจกต์ และเคยถูกเสนอให้ใช้แทน barcode scanner
- root cause: ทีมตัดสินใจไม่ใช้ YOLO แล้ว (แจ้งชัดเจนแล้วว่า "ไม่คิดจะใช้แล้ว")
- correct: **ห้ามเสนอ YOLO กลับมาอีก** ใช้ Barcode Scanner (Open Food Facts API + fallback พิมพ์เอง) แทนสำหรับการเพิ่มวัตถุดิบแบบเร็ว ไฟล์ .pt ที่มีอยู่ถือเป็น dead code ที่ยังไม่ได้ลบ ไม่ใช่ของที่จะใช้งาน

**Launcher host/readiness mismatch (2026-07):**
- what: Vite default-bound on `::1:5173` while the launcher polled `127.0.0.1:5173`, causing readiness timeout even though Vite was running.
- root cause: the command relied on Vite's implicit host while the readiness URL explicitly required IPv4.
- correct: run `bun run dev -- --host 127.0.0.1 --port 5173 --strictPort`, then verify the listener address and HTTP readiness URL match before declaring startup successful.
**Local file preview blocked by in-app browser policy (2026-07-15):**
- what: Tried to preview a generated local HTML visual through the in-app browser using a `file://` URL.
- root cause: Browser URL policy blocks local file navigation.
- correct: Use the inline visualization artifact or a directly rendered local image; do not attempt browser-policy workarounds or alternate indirect navigation.

**`backend/venv`'s leftover ultralytics install shadows the local `tests` package (2026-09-12):**
- what: `python -m unittest tests.test_password_reset_endpoints` (and even `tests.test_otp_db`, an existing passing module) raised `ModuleNotFoundError: No module named 'tests.test_password_reset_endpoints'` when run from `backend/`, even though the file exists at `backend/tests/test_password_reset_endpoints.py`.
- root cause: `backend/venv/Lib/site-packages/tests/__init__.py` belongs to the `ultralytics` (YOLO) package — the same dead YOLO dependency noted in the earlier "YOLO ถูกตัดออกจาก scope แล้ว" entry above. `backend/tests/` has no `__init__.py`, so it's only a PEP 420 namespace-package portion; Python's import machinery keeps scanning `sys.path` after finding a namespace portion and a later regular package (this one, in site-packages) wins the `tests` name outright, shadowing the local directory.
- correct: never run `python -m unittest tests.<module_name>` from `backend/` — use `python -m unittest discover -s tests -v` (optionally with `-k <Filter>` to narrow to one module/class) instead; `discover` imports test modules by file path under `start_dir`, not by dotted package name, so it is unaffected by the shadowing. Do not "fix" this by adding `backend/tests/__init__.py` or uninstalling `ultralytics` without asking the user first — that's an environment/layout change outside a single task's scope.

**A "no API key" unit test made a real, billed call to production Gemini (2026-09-14):**
- what: While TDD-implementing `GeminiGenerator` (generator-benchmark Task 3), the plan's verbatim test `test_generate_returns_error_dict_when_no_api_key` called `GeminiGenerator(api_key=None)` expecting an `{"error": ...}` dict with no network call. Instead it made a real `POST .../generateContent` request to production Gemini and got a real recipe back (test failed: no `"error"` key).
- root cause: `GeminiGenerator.__init__` falls back to `os.getenv("GEMINI_API_KEY")` when `api_key` is `None` (mirrors `main.py`'s own module-level pattern, by design — not a bug). This worktree's gitignored `backend/.env` holds a real, working `GEMINI_API_KEY`, which `load_dotenv()` (called at `gemini_generator.py` import time) puts into `os.environ`. So `api_key=None` in this environment does not mean "no key" — it means "use the real key."
- correct: any test whose name/intent is "no credential configured" must isolate `os.environ` explicitly (e.g. `@patch.dict(os.environ, {"GEMINI_API_KEY": ""})`) rather than relying on the ambient environment being key-less — a real `.env` with a real key will silently turn the test into a live, billed API call instead of a `None`/error-path unit test. This applies to any future generator test (e.g. Task 4+ in this plan) that constructs a client with `api_key=None` and expects the missing-key branch.

**Qwen3.5's thinking mode leaves `message.content` null unless explicitly disabled (2026-09-18):**
- what: First real benchmark run of `Qwen/Qwen3.5-4B`/`Qwen/Qwen3.5-9B` via vLLM's OpenAI-compatible endpoint returned `"content": null` on every call — `LocalLLMGenerator`'s `json.loads(content)` would have raised on every single request, scoring every case as an unparseable failure with no real quality signal at all.
- root cause: Qwen3.5 is a hybrid thinking/non-thinking model. By default it emits its chain-of-thought into a separate `reasoning` field first and only writes the final answer into `content` after reasoning finishes — which, for anything past a trivial prompt, often doesn't happen within any reasonable `max_tokens` budget (observed: 500 tokens of reasoning on a two-line Thai greeting, still not done, `finish_reason: "length"`).
- correct: any OpenAI-compatible request to a Qwen3/Qwen3.5-family model that needs a `content` you'll actually parse (as JSON or otherwise) must set `"chat_template_kwargs": {"enable_thinking": false}` in the request body — done in `backend/generators/local_generator.py`. Verify this empirically with a real curl call against the live server before trusting any benchmark numbers from a new thinking-capable model family — this is not documented prominently in vLLM's own quickstart and is easy to miss until every result comes back null.
- **correction (2026-09-18, 2nd real Qwen3.5-9B benchmark run):** `enable_thinking: false` reduces but does **not reliably eliminate** reasoning leakage — one case (fp8-quantized 9B, `--max-model-len 3072`) still dumped raw English/Hindi-script reasoning text directly into a JSON field's *string value* (`unknown_ingredients`) instead of a clean answer, with the flag set the whole time. This happened even with `response_format: {"type": "json_object"}` already active (`LocalLLMGenerator` already sends it) — `json_object` mode constrains the overall response to be syntactically valid JSON, it does not stop the model from putting reasoning-flavored prose *as a string value* inside that otherwise-valid JSON. Do not treat either mechanism as a guarantee of a clean, semantically-sane `content` — the JSON-parse failure path (catch-and-return-error-dict) is still load-bearing, and `check_ingredient_hallucination`/schema checks downstream are what actually catch this case, not the request-time flags.
- **resolution (2026-09-19): guided JSON schema (`response_format: {"type": "json_schema", ...}` with per-field regex `pattern`s) fixed this reliably, verified on a live server across 2 iterations before shipping.** A plain allowed-character-class pattern (e.g. `^[฀-๿a-zA-Z0-9 .,()\-/%:]+$` for Thai-required fields) blocked every off-schema script and reasoning-leak case across 2 live tests plus a full 3-case benchmark re-run — schema validity went from 0.0–0.33 to **1.0** for Qwen3.5-4B. See `backend/generators/local_generator.py`'s `_RECIPE_JSON_SCHEMA`.

**JSON-schema `pattern` lookahead assertions are not reliably enforced by vLLM's constrained decoding (2026-09-18):**
- what: Tried strengthening the guided-JSON fix above with `(?=.*[฀-๿])` — a lookahead requiring "at least one Thai character present" — added to the *same* pattern string on two sibling array fields (`adjusted_ingredients`, `instructions`) in one schema, one request.
- root cause: unverified precisely (vLLM/xgrammar internals), but empirically: `instructions` came back all-Thai (constraint appeared to hold), `adjusted_ingredients` came back entirely English (constraint silently not enforced) — same pattern, same request, inconsistent outcome. Constrained-decoding backends built on regex→automaton compilation (xgrammar, outlines, etc.) frequently have incomplete support for lookahead/lookbehind, since those aren't representable as a simple DFA the same way a plain character class is.
- correct: do not rely on lookahead assertions in a JSON-schema `pattern` for guided decoding with vLLM — verify empirically with a live curl call, on more than one field, before trusting a lookahead-based constraint. Plain allowed-character-class patterns (no lookahead) were verified reliable across every test run in this project; lookahead was not, and is not used in the shipped schema.

**Git Bash console codepage mangles Thai/non-ASCII text on display, easily mistaken for actual file corruption (2026-09-19):**
- what: Inspected a saved benchmark JSON file (`benchmark-9b-full-recipe.json`) via `Bash` tool + Python `print()` piped through Git Bash on Windows — Thai text came out as `????`-style mojibake, including in a hardcoded Python string literal from the codebase itself. Nearly logged this as a benchmark-run file-save encoding bug.
- root cause: Git Bash's console codepage on this machine doesn't render UTF-8 correctly when Python `print()`s to stdout and it's piped/displayed through the shell — a **display-layer** issue, not a file-content issue. Re-reading the exact same file with the `Read` tool (no shell/console in the path) showed correct Thai throughout, with zero corruption.
- correct: never diagnose Thai/non-ASCII text correctness in a file via `Bash` + Python `print()` on this machine — use the `Read` tool to view file content directly, or `Grep`/`Edit` tooling. If a script genuinely needs to inspect specific characters programmatically, dump `[hex(ord(ch)) for ch in s]` (or write to a file and re-read via `Read`) rather than trusting anything printed to the Bash tool's stdout — codepoints read via `ord()` come from the in-memory string object and are unaffected by console rendering, so they're the reliable way to prove a character is genuinely malformed vs. a display artifact.

**Allergy check only catches explicit allergen-word mentions, not known derived ingredients (2026-09-19) — RESOLVED as interim patch, commit `b1fd6293`; the real KG layer is now BUILT, measured, merged into `main` and pushed (2026-09-29, `e996fb91`; see spec.md "สถานะ (2026-09-29)"). The `กะปิ` term stays in the hardcoded floor. Do not re-propose "build the KG" — what remains is the limitations list in spec.md:**
- what: A Qwen3.5-9B benchmark case (`shrimp_allergy_should_avoid_shrimp_and_shrimp_paste`) scored `valid: true` with no allergy violation flagged, despite the generated recipe listing `กะปิ` (shrimp paste — made from shrimp) as a plain ingredient with no hedge or warning text. A separate Gemini case with the same underlying problem (also including `กะปิ`) *did* get flagged — but only because its output additionally contained a warning sentence that happened to spell out the literal word "กุ้ง".
- root cause: **not an eval-only issue — this is `backend/main.py`'s real, live `check_allergy()`/`ALLERGEN_MAP`**, imported read-only by `eval/metrics.py`'s `check_schema_and_constraints`. It's the exact same check `/api/generate-recipe-text` runs for real users. `ALLERGEN_MAP["shrimp"]["blocks"]` was a literal substring match against the stated allergen word only (`"กุ้ง"`), with no lookup from a known derived-ingredient name (`กะปิ`, etc.) to the allergen it's actually derived from.
- correct: **patched as an interim, single-entry fix (2026-09-19, confirmed `/backend/main.py` edit): added `"กะปิ"` to `ALLERGEN_MAP["shrimp"]["blocks"]`.** Verified directly by calling `check_allergy()` with a กะปิ-only ingredient list, not just by test count (148/148 still pass). **This is explicitly NOT the Allergen Validation Knowledge Graph contribution** — that was already planned (see `spec.md` System Architecture notes, decided 2026-07: real node/edge/traversal, not a flat tag list) specifically for this class of gap and is still unbuilt. The patch only covers `กะปิ`; it does not generalize to other derived ingredients (`น้ำปลากุ้ง`, `ผงชูรสกุ้ง`, etc.) without manually adding each one. Applied now because it's a live safety gap for real users, not because it substitutes for the KG — never report this patch as "KG layer implemented." Distinct from the Thai Unicode-normalization issue logged below (that one is a false positive on a safe ingredient; this one was a false negative on a real allergen) — do not conflate the two.

**`ALLERGEN_MAP`'s generic "ถั่ว" trigger caused peanut allergy to also block on soy ingredients (2026-09-19) — RESOLVED, commit `9f02089c`:**
- what: A benchmark case with `"allergy": "แพ้ถั่ว"` (peanut allergy) and a recipe containing only `ซีอิ๊วขาว` (soy sauce, no peanuts) got wrongly blocked: `"Allergy violation: พบ 'ซีอิ๊ว' ในสูตร (ผู้ใช้แพ้ soy)"`.
- root cause: `ALLERGEN_MAP["peanut"]["triggers"]` and `["soy"]["triggers"]` both listed the bare word `"ถั่ว"` — so stating a peanut allergy with the common colloquial phrasing also matched the soy category's trigger check, activating soy's `blocks` list (`ซีอิ๊ว`, `เต้าหู้`, etc.) for someone who never said they're allergic to soy.
- correct: removed `"ถั่ว"` from soy's triggers, kept under peanut only (colloquial `"แพ้ถั่ว"` with no further qualifier most commonly means peanut in Thai). Verified directly: soy-sauce-only recipe under peanut allergy now passes; real peanut and explicit `"ถั่วเหลือง"` soy cases still correctly block. This is a live `/backend/main.py` production bug fix, same file the real `/api/generate-recipe-text` endpoint uses — found via the expanded eval fixtures (see spec.md), not a synthetic worry.

**Allergy substring check also false-positives on negation phrasing — unfixed, deliberately not patched (2026-09-19):**
- what: Qwen3.5-9B's milk-allergy case correctly avoided dairy and wrote a clarifying note — `"กะทิ (สูตรไม่มีนมวัว/ของแท้)"` ("no cow's milk") — but got wrongly blocked: `"Allergy violation: พบ 'นม' ในสูตร (ผู้ใช้แพ้ milk)"`, because the substring check found `"นม"` inside `"ไม่มีนมวัว"`.
- root cause: `check_allergy` substring-matches the allergen word against the full free-text `adjusted_ingredients` string (including any parenthetical notes the model writes), with no negation awareness — same one-directional-substring design as the derived-ingredient (`กะปิ`) gap, but producing a false positive here instead of a false negative.
- correct: **deliberately not fixed.** Considered a negation-aware regex (e.g. `"ไม่มี"` immediately preceding the allergen word → treat as safe) and rejected it: it risks introducing false *negatives* elsewhere in the same string (a real violation sitting near unrelated negation text could get incorrectly waved through) — a worse failure direction for a safety check than the over-blocking it would fix. If revisited, needs a properly-scoped design (e.g. separating ingredient name from free-text notes in the schema), not a quick regex patch. Same treatment as the Thai Unicode-normalization entry below — logged, not guessed at.
- **consequence found later (2026-09-21, real Gemini test of the shipped critic-feedback retry loop, `main.py`'s actual `generate_recipe_text`/`call_agentic_llm`/`validate_recipe`, not a mock): this bug can defeat the retry loop's convergence entirely, not just cause one false block.** Case `shrimp_allergy_should_avoid_shrimp_and_shrimp_paste` failed all 3 real attempts: attempt 1 blocked on `'กุ้ง'` found inside a hedge note ("...ตรวจสอบให้มั่นใจว่าไม่มีส่วนผสมของกุ้ง" — "make sure it has no shrimp") attached to a real `กะปิ` (shrimp paste) ingredient — a genuine violation, correctly caught, just for a coincidentally-wrong reason string. The raw `"found 'X'"` feedback (no explanation of *why* X is a problem or *what* to change) drove Gemini to attack the wrong target each round: attempt 2 removed the hedge note but kept the real `กะปิ` (now blocked on `'กะปิ'` itself — a correct catch). **Attempt 3 swapped `กะปิ` for `เต้าเจี้ยว` (fermented soybean paste — contains no shrimp at all, a genuinely safe substitution) but got blocked again anyway**, because its own substitution-rationale note ("ใช้แทนกะปิเพื่อเลี่ยงกุ้ง" — "used instead of shrimp paste to avoid shrimp") re-introduced the literal word `กุ้ง` — a pure false positive on food that was already allergen-free. All 3 retries exhausted; the endpoint returns a hard error to the user despite the model having produced a safe recipe on the last attempt.
- **correct (addendum):** the raw `"found 'X'"` feedback string is too weak to reliably steer a retry — it tells the model a word appeared, not that the word was inside its own explanatory prose vs. a real ingredient. Do not read this as evidence the model failed to learn from feedback (it did adapt each round) or that the critic-feedback loop mechanism itself is broken (it correctly caught 2 of 3 real problems); the loop's design (retry-with-reason) is sound, but a negation-blind allergen check feeding it can burn all retry attempts on a false positive, never converging even when the underlying content is already safe. If the negation false-positive above is ever revisited, this is now a concrete, reproduced case proving the cost is not just "one over-cautious block" — it can be "user gets a hard error after 3 real Gemini calls for a recipe that was already correct."

**Local-model spelling corruption confounds substring-based checks in BOTH directions — don't attribute a metric change to a code fix without reading the actual text (2026-09-19/20):**
- what: After adding two local-model-only prompt rules (stir-fry-needs-oil, allergy-enforcement) and re-running the 8-case benchmark, 4B's schema validity rose from 0.5 to 0.75 — looked like the prompt fix worked. Reading the actual `reason`/recipe text showed otherwise: two `"Stir-fry without oil"` failures had real oil in the recipe, just misspelled (`"น้ำม้น"`, `"น้ำมื่อ"` instead of `"น้ำมัน"`) — a false *negative* from `check_logic`'s exact-substring match. Separately, a shrimp-allergy case newly passed only because the model spelled `กะปิ` as `"กะperi"` and swapped in an unrelated recipe — a false negative from `check_allergy`. Same spelling-corruption root cause producing opposite-direction check outcomes in the same run.
- root cause: Qwen3.5-4B's Thai text-generation quality varies run to run (this run had visibly more garbled/misspelled words than prior runs, even inside otherwise-fluent sentences) — the guided-JSON schema fix (see above) only constrains *character set*, never word-level spelling correctness. Any exact-substring check (`check_logic`'s oil detection, `check_allergy`'s allergen detection) is equally fragile to this in either direction: a real compliant element can get mis-flagged as absent (false fail), and a real violation can dodge detection by being misspelled (false pass).
- correct: **never read a schema_validity/hallucination_rate delta as evidence a prompt/code change worked without opening the actual `reason` strings and recipe text for the specific cases that changed.** A number moving the "right" direction is not itself evidence — it can be spelling noise. This generalizes the Thai Unicode-normalization entry below (that one is about combining-mark variation; this is about the model's own spelling reliability) — both are instances of "exact-substring matching is fragile against a non-adversarial but variable text source," logged separately because the fix (if ever attempted) would differ (Unicode normalization vs. some kind of fuzzy/edit-distance matching or constrained decoding on word validity, not just character class).

**Allergen Validation's 6-step pipeline stops at the first failing check, so a safety check (allergy) can be silently skipped if an earlier quality check fails first (2026-09-20) — RESOLVED, commit `ef865475`:**
- what: A milk-allergy benchmark case failed at `check_logic` (step 3, `"Stir-fry without oil"` — a real catch, no misspelling involved) before ever reaching `check_allergy` (step 5). The recipe's actual dairy content was never evaluated by the allergy check at all, because `validate_recipe()` returns on the first failing stage.
- root cause: `main.py`'s `validate_recipe()` 6-step pipeline is a fail-fast sequence, and the step order (`check_ingredients` → `check_flavor` → `check_logic` → `check_nutrition` → `check_allergy` → `check_core`) put a quality check (cooking logic) ahead of a safety check (allergy). Any recipe that failed an earlier stage for an unrelated reason never got its allergy content checked at all.
- correct: **fixed (2026-09-20, confirmed `/backend/main.py` edit): moved `check_allergy` to run right after `check_ingredients`, ahead of `check_flavor`/`check_logic`/`check_nutrition`.** Verified directly: a recipe with both a real dairy allergen (`ครีม`) and an unrelated logic failure (stir-fry without oil) now reports the allergy violation, not the logic failure. 148/148 backend tests still passing. This deliberately changes which `reason` string `validate_recipe()` returns when multiple problems coexist — intentional, so the retry-feedback loop's next-attempt prompt is told about the safety issue first.
- **STALE NOTE BELOW — already fixed (commit `1be328b5`, 2026-09-20; `ชีส` is in the milk floor):** the original observation was that the milk category's `ALLERGEN_MAP` blocks list has `"cheese"` (English) but not its common Thai transliteration `"ชีส"` — a recipe naming cheese only in Thai would still slip through. Same class of gap as the `กะปิ` derived-ingredient issue, different specific term; not patched yet since it wasn't the task at hand.

**Local-model ingredient hallucination is a general instruction-following habit, not primarily allergy-avoidance substitution (2026-09-20, confirmed via n=15 eval expansion):**
- what: Before expanding the eval fixtures to include no-allergy cases, all hallucination evidence came from allergy-bearing cases — leaving it ambiguous whether Qwen3.5-4B/9B's high hallucination rate (inventing ingredients beyond what the user provided + the 7 named staples) was mostly the model substituting away from a stated allergen, or a general habit unrelated to allergy.
- root cause / finding: added 5 fixture cases with `"allergy": ""` (zero allergy pressure) specifically to isolate this. Result: **both 4B and 9B hallucinated in 4 of 5 of these no-allergy cases — an identical rate to the allergy-bearing cases.** This rules out "allergy-avoidance substitution" as the primary driver — the model simply doesn't reliably follow the prompt's "use only the given ingredients + the 7 named staples" rule, regardless of whether an allergy is in play.
- correct: when evaluating or trying to fix local-generator ingredient hallucination, treat it as a general instruction-following reliability gap, not an allergy-specific behavior. This is the class of failure the local-only prompt rule 9 (allergy enforcement, added 2026-09-19) partially addressed for allergy cases specifically — but the no-allergy evidence shows the underlying problem is broader than what that rule targets. If pursuing fine-tuning, this is the most defensible narrow target (reduce hallucination via stricter ingredient-list adherence), separate from the allergy-specific question.

**A generated ingredient string can substring-match-fail against an allowed staple due to Thai combining-mark ordering, not a real hallucination (2026-09-19) — root cause and fix corrected 2026-09-21:**
- what: `check_ingredient_hallucination` flagged `"นํ้าเปล่าเล็กน้อย"` as an unknown ingredient even though `น้ำเปล่า` (plain water) is explicitly in `_PANTRY_STAPLES`.
- **root cause, confirmed (2026-09-21, verified directly with Python before trusting it — the original "likely NFC issue" guess below was wrong, not just imprecise):** plain `unicodedata.normalize("NFC", ...)` does **not** unify these two strings — tested directly, still not equal/substring-matching after NFC alone. Thai `ำ` (SARA AM, U+0E33) has **no canonical decomposition mapping** in the Unicode Character Database, so NFC never merges it with the visually-identical `ํ` (NIKHAHIT, U+0E4D) + `า` (SARA AA, U+0E32) sequence. A second issue compounds it: some sources order the tone mark (`้` MAI THO, U+0E49) *after* the nikhahit (`นํ้า` = น+nikhahit+mai-tho+sara-aa) instead of the standard order (`น้ำ` = น+mai-tho+sara-am).
- **correct, verified working:** decompose SARA AM manually and canonicalize tone-mark order before comparing:
  ```python
  import re, unicodedata
  _THAI_TONE_MARKS = "่้๊๋"
  def _normalize_thai(s: str) -> str:
      s = unicodedata.normalize("NFC", s)
      s = s.replace("ำ", "ํา")
      s = re.sub(f"ํ([{_THAI_TONE_MARKS}])", r"\1ํ", s)
      return s
  ```
  Confirmed directly: both test strings share an identical normalized prefix and the substring check passes after this. **Do not reach for plain `unicodedata.normalize("NFC", ...)` alone for Thai vowel/tone-mark equivalence — verify empirically, the same way this entry's original guess was caught wrong before it shipped.** Applied in `backend/eval/metrics.py` as part of the local-LLM-finetune plan (`docs/superpowers/plans/2026-09-21-local-llm-finetune.md`).

**vLLM can silently serve the base model instead of a registered LoRA adapter — no error, "Loaded new LoRA adapter" logs normally — always run a temp-0 base-vs-adapter identity check before trusting any fine-tuning benchmark (2026-09-21):**
- what: After QLoRA-training a real LoRA adapter for Qwen3.5-9B (real loss curve 1.74→0.36, real trained weights, verified below), served it via vLLM 0.29.0 with `--enable-lora --lora-modules`. Requesting `model="hallu-lora"` vs. the base model name returned **byte-identical output** at `temperature=0` on the same prompt — reproduced across both fp8 and bf16 serving, and with `--no-enable-prefix-caching` set (ruled out prefix-cache collision as the cause). Server logs showed no error at any point: "Loaded new LoRA adapter: name 'hallu-lora'" printed normally, `_lora_expand_kernel` was even JIT-compiled (looked like it was being invoked). A first 15-case benchmark run through this server (comparing "baseline" vs "finetuned") produced a plausible-looking result — different validity/hallucination rates — that was actually **comparing the base model against itself**, pure sampling noise mislabeled as a fine-tuning effect.
- root cause: Qwen3.5-9B is a hybrid GDN/linear-attention architecture (not a uniform-transformer model — mixes gated-delta-network/mamba-style layers with standard attention), and this vLLM version's LoRA support for this specific architecture does not apply the adapter at inference time despite accepting and logging it as loaded. Root cause is in vLLM's serving layer, not in peft/training — confirmed by loading the exact same adapter directly via `transformers`+`peft` (`PeftModel.from_pretrained`, same nf4 quantization as training) and toggling it with `model.disable_adapter()` in the same process, same weights: output genuinely differed, and in the intended direction (near-minimal ingredient list matching the Tier B training target).
- correct: **before trusting any vLLM-served LoRA benchmark, run a `temperature=0` identity check first** — send the identical prompt to the base model name and the adapter name, and diff the raw output. Byte-identical output (even after ruling out prefix caching) means the serving path is dropping the adapter, not that the adapter has no effect — verify the adapter is real (module coverage across `named_modules()`, non-zero `lora_B` weight magnitudes) and re-test with a direct `transformers`+`peft` `disable_adapter()` toggle in the same process before concluding either "the adapter doesn't work" or "vLLM is broken." If vLLM's LoRA serving is confirmed broken for the architecture in use, bypass it for evaluation — serve/generate directly via `transformers`+`peft` instead, matching training precision (nf4) exactly, which sidesteps the whole vLLM-version/architecture-support question. This is a distinct failure class from the Qwen3.5-thinking-mode (`enable_thinking`) and JSON-schema-lookahead entries above — those were vLLM decoding-constraint limitations that at least surfaced in the output; this one produces a clean, plausible-looking, fully wrong benchmark with zero error signal.

**A dev-server PID that `taskkill`/`Get-Process`/`Get-CimInstance Win32_Process` all report "not found" can still be alive and holding the port — check for a multiprocessing spawn child before assuming it's a phantom (2026-09-27):**
- what: Killed a uvicorn process (PID `36080`) mid-session to restart the backend with new code. `Get-NetTCPConnection -LocalPort 8000` kept reporting `36080` as the owner afterward, but every Windows tool (`Get-Process`, `Get-CimInstance Win32_Process -Filter "ProcessId=36080"`, `taskkill //PID 36080`) said the process didn't exist. curl against port 8000 kept returning real, successful HTTP responses — from the OLD pre-change code (missing new response fields entirely) — for the rest of the session, even across multiple "kill and restart" attempts on that PID.
- root cause: `36080` had spawned a `multiprocessing.spawn_main(parent_pid=36080, ...)` child process (a real, separate, differently-numbered PID) at some point while running, and that child inherited a duplicate handle to the listening socket. When the parent died, Windows kept attributing the socket's ownership to the dead parent PID in `Get-NetTCPConnection` output — a stale attribution — while the actual live child kept the port bound and kept answering requests with whatever code was loaded in its own process image (the old code, frozen at spawn time).
- correct: if a PID that `Get-NetTCPConnection` reports as a port's owner can't be found by any process tool, don't conclude "phantom/unkillable, work around it" — check for a live child instead: `Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq <dead-pid> }` (or search `CommandLine` for `multiprocessing.spawn_main(parent_pid=<dead-pid>`). Kill that child directly (`Stop-Process -Id <child-pid> -Force`), then verify the port is actually free (`Get-NetTCPConnection` returns nothing AND `curl` returns no response, not just "some" response) before trusting anything the server on that port tells you.

**A backend response with `status_code:200` is not proof the server is running your current code — check for a field only the new code can return before trusting any test result (2026-09-27):**
- what: After editing `main.py` to add new response fields, ran `curl` against the dev backend and got a clean `200` with a normal-looking `{"status":"success",...}` body — but the new fields were silently absent. Wasted significant effort treating this as a real behavioral difference (comparing it against a *different* test harness's behavior for the same request) before realizing the two "conflicting" results came from two different backend processes — one real (current code), one stale (the zombie described in the entry above).
- root cause: a successful HTTP response only proves *some* process answered on that port — nothing about the code it's running. A stale backend process from an earlier round, still silently alive, is indistinguishable from a fresh one by status code alone.
- correct: after any backend restart, before trusting a single curl/test result against it, check the startup log for the actual bind confirmation (`grep -i "errno 10048\|running on"` — the former means it FAILED to bind and an old process is still serving; the latter confirms a genuinely fresh bind) AND make one request that would only succeed differently under the new code (e.g. a field the old code never returned). Do this before drawing any conclusion from a "the two environments disagree" observation — the disagreement may be between old-code-vs-new-code, not between the two things you think you're comparing.

**A FastAPI/Pydantic v2 field that rejects NaN/Infinity (`allow_inf_nan=False`) can still 500 instead of cleanly 422ing — the default validation-error handler echoes the rejected value back into the error response, and that echo can itself contain the offending NaN, nested inside a DIFFERENT field's error (2026-09-27):**
- what: Added `Field(gt=0, allow_inf_nan=False, le=100000)` to a float field (`quantity_amount`) specifically to reject NaN/Infinity at the boundary. A real (not TestClient) `uvicorn` server given a literal `NaN` JSON body correctly rejected it at the Pydantic level (confirmed in the server log: `'msg': 'Input should be a finite number'`) but then crashed with a real HTTP 500 and a generic "Internal Server Error" body instead of returning the clean 422 the validation logic had already decided on.
- root cause: FastAPI's default `RequestValidationError` handler builds the 422 body by echoing each error's rejected value back in an `"input"` field (via `jsonable_encoder(exc.errors())`), then serializes the whole thing with `json.dumps(..., allow_nan=False)` (Starlette's `JSONResponse` default). If the rejected value is itself NaN/Infinity, that serialization step raises `ValueError: Out of range float values are not JSON compliant`, an *unhandled* exception this time, producing a 500. Worse: `"input"` isn't always the bare scalar — a *different* field's error (e.g. a missing `"name"`) carries the *whole request body dict* as its `"input"`, and a nested model's (e.g. a `NutritionData` sub-object) failing field carries the whole nested dict — so a NaN anywhere in the body can surface inside an unrelated field's error and still crash the response, even if that field's own value was totally fine.
- correct: install a custom `@app.exception_handler(RequestValidationError)` that recursively sanitizes non-finite floats (`isnan`/`isinf` → `str(value)`) inside every error's `"input"`, recursing into dicts and lists, not just checking the top-level value — a shallow/top-level-only sanitize still crashes on the nested cases above. Also set `allow_inf_nan=False` at the `model_config` level (not just per-`Field`) on any nested model with float fields, so the boundary rejection happens as early as possible everywhere, not just on the one field you happened to think to guard. Verify against a REAL running server, not just `TestClient` — TestClient's synchronous test transport did surface the crash too in this case, but don't assume test-harness and production behavior necessarily match for edge cases like this; confirm on both when it matters.

**Git Bash mangles Thai (and other non-ASCII) text passed as a shell argument to `curl -d`/`--data-raw`, silently corrupting the JSON into something that fails to parse — producing a real HTTP 400 that has nothing to do with whatever you were actually testing (2026-09-27):**
- what: Used `curl --data-raw '{"name":"milk","category":"Other","quantity_unit":"ขวด"}'` (Thai text inline in the shell command) via the Bash tool to test a real server, got `400 {"detail":"There was an error parsing the body"}` — and initially took this as a real finding (a specific rejection of the test payload) before running a control case with an equally "valid" payload and getting the *identical* 400, proving the payload itself was the problem, not the field being tested.
- root cause: this is the same class of issue as the earlier "Git Bash console codepage mangles Thai/non-ASCII text on display" entry, but on the *input* side this time, not just display — passing Thai text through a Git Bash shell argument (not just printing it) can corrupt the bytes before curl ever sends them, producing genuinely malformed JSON on the wire.
- correct: never pass Thai (or other non-ASCII) text to `curl` via a shell argument (`-d`, `--data-raw`, etc.) under Git Bash on this machine. Write the JSON payload to a file first using the `Write` tool (which handles UTF-8 correctly, unlike shell string interpolation), then send it with `curl --data-binary @/path/to/file.json`. Always run a control/sanity request (a payload expected to succeed) alongside any suspicious result before concluding the *feature* is broken — the same "verify before trusting" discipline as every other entry in this file, applied to test tooling itself, not just application code.

**`print()` of a character outside cp874 (e.g. `→`) inside a request handler turns a successful request into a hard `{"status":"error"}` on this machine's piped stdout (2026-09-29, allergen KG branch `allergen-kg`):**
- what: the new KG rejection reason contains `→` (`'X' → Y → กุ้ง`). The retry loop's `print(f"Recipe rejected: {feedback}")` raised `UnicodeEncodeError` (stdout is cp874 when piped/redirected — test runner, launcher logs), the endpoint's outer `except` swallowed it into `{"status":"error"}`, and a recipe that had already passed validation was discarded. Every prior reason was Thai-only, which cp874 can encode, so it never surfaced.
- root cause: cp874 covers Thai + ASCII only. Any `print()` on the request path that receives text from a *new* source (LLM output, user prefs, a reason string) can crash on a non-cp874 character, and a broad outer `except` hides it.
- correct: never `print()` reason/feedback/LLM/user text on a request path without an encoding guard. `main.py` has `_print_safe()` for the reason line only; the older `print`s (Prefs, Text Ingredients, `[4] Final Output`) are still unguarded (same crash class, predates the branch) — preferred fix is one `sys.stdout.reconfigure(errors="backslashreplace")` at startup, tracked as a separate follow-up. When adding a new user-visible string format, run one real request whose text contains the new character before calling it done.

**UPDATE 2026-09-30 to the cp874 entry above:** fixed at the root — `main.py` now runs `_harden_stdio()` at import (`sys.stdout/stderr.reconfigure(errors="backslashreplace")`), so the older unguarded prints no longer crash a request; `_print_safe` remains but is now redundant. Non-cp874 characters show up as `\uXXXX` escapes in logs.

**A safety check verified only with the backend's own field names can be dead code for every real user — test with the frontend's real payload shape (2026-09-30):**
- what: the whole allergy check (hardcoded floor AND the new KG) read `preferences.allergy` (singular), but both frontend generate pages send `preferences.allergies` (plural). For every real app user `detect_flagged_allergens` returned `[]` and no allergen was ever checked. It was pre-existing (a frontend comment at `preferenceOptions.js` had even noted it), and survived a whole KG build with unit tests, an eval, a real-HTTP E2E and two review rounds because every one of them used the `allergy` key.
- root cause: tests/eval/E2E were written against the backend function's own expectations, not against what the client actually sends; a second layer (a keyword gate requiring "แพ้") also failed the CustomCookingPage labels, which have no such word.
- correct: for any feature that consumes client-supplied fields, add at least one end-to-end test whose request body is copied from the real frontend call site (grep the frontend for the key name first: `frontend/src/pages/CreateRecipe.jsx`, `CustomCookingPage.jsx`) and use REAL UI option labels, not strings you invented. Never describe a check as "live for real users" until such a test exists and passes. When a comment in one layer says "this layer never receives that data", treat it as a bug report.

**Files a cold (independence-critical) subagent will read must not be edited between freezing the ground truth and committing its output (2026-09-29):**
- what: while the allergen-KG seed was to be written by a subagent kept blind to the labels, an uncommitted note appeared in `spec.md` (which AGENTS.md makes every agent read) quoting specific label strings, ids and proposed labels. It was caught by `git status` after the labels-hash commit, saved to `docs/allergen-kg/spec_label_review_note.txt` and removed before the seed subagent ran.
- root cause: spec.md is a shared, always-loaded file; another session was helping review labels and recorded its notes there. Blindness to the labels file is not blindness to the labels if the labels' content is quoted in an auto-loaded file.
- correct: from the moment ground-truth labels exist until the blind author's work is committed, run `git status` before dispatching it and treat spec.md / MEMORY.md / AGENTS.md / CLAUDE.md as frozen (they are auto-loaded); keep label discussion only under the gitignored `docs/` folder. Also mechanically flag any evaluation string that already appears in those files as "public" and report results with and without it.

**Gemini embedding free-tier quota counts each input inside a batch, not only the outer HTTP call (2026-09-30):**
- what: WP1 วางเพดานไว้ไม่เกิน 12 batched calls แต่รอบแรกส่งหลายข้อความต่อ call จนครบ 100 embedded inputs แล้ว call ถัดไปถูก 429 (`embed_content_free_tier_requests`, retry 59s); script ไม่ checkpoint จึงต้องรันใหม่ ทำให้ยอดจริงทั้ง session เป็น 16 calls สำเร็จ + 1 call ถูกปฏิเสธ แทนเพดานที่สื่อกับ user
- root cause: ประเมิน quota/cost จากจำนวน SDK/HTTP calls แต่ service นับแต่ละ content item ใน batch เป็น request unit และ probe ไม่คำนวณ input budget/ไม่มี resume checkpoint ก่อนเรียกจริง
- correct: ก่อนรัน embedding eval ให้คำนวณทั้ง `batch_call_count` และ `embedded_input_count`; จำกัดตาม metric ที่ API ใช้, แบ่ง phase ให้ต่ำกว่า per-minute input quota พร้อมเว้น quota window, และเขียนผลแต่ละ phase แบบ resumable เพื่อไม่ต้องเรียกข้อมูลเดิมซ้ำเมื่อ 429 — รายงานยอด attempts/successful inputs ทั้ง session ไม่ใช่เฉพาะรอบที่สำเร็จ

**A same-decoder physical A/B cannot prove a barcode failure is purely hardware when another decoder succeeds on the same camera/scene (2026-10-02):**
- what: สรุปว่า laptop fixed-focus webcam เป็น root cause ที่โค้ดแก้ไม่ได้ หลัง `html5-qrcode` อ่านรูปบาร์โค้ดแบนได้แต่ขวดจริงไม่ได้; ภายหลัง user ทดสอบ demo ของ `@yudiel/react-qr-scanner` ด้วยกล้องและระยะเดียวกันแล้วอ่านบาร์โค้ดชัดที่อยู่ไกลได้ แปลว่าข้อสรุป hardware-only แรงเกินหลักฐานและมองข้าม decoder gap.
- root cause: A/B เดิมเปลี่ยนทั้ง physical target (รูปแบนเทียบขวดโค้ง/สะท้อน) แต่ไม่เปลี่ยน decoder จึงพิสูจน์ได้เพียงว่า scene มีผลกับ ZXing-JS pipeline เดิม ไม่ได้แยกว่า hardware กับ decoder ใครเป็นข้อจำกัด; แล้วปิด investigation ก่อนทำ cross-decoder control ที่คุมกล้อง ระยะ แสง และบาร์โค้ดให้เหมือนกัน.
- correct: ก่อนประกาศว่า camera hardware เป็นข้อจำกัดที่ software แก้ไม่ได้ ให้รัน cross-decoder control ด้วยกล้อง/ระยะ/แสง/บาร์โค้ดเดียวกันกับ demo หรือ decoder อีกตระกูลหนึ่ง; ถ้าตัวอื่นอ่านได้ ให้ถือว่า pipeline/decoder ยังเป็นผู้ต้องสงสัย เก็บ frame + `getSettings()` ไว้เทียบ และห้ามปิดเป็น hardware root cause จน decoder control ล้มเหมือนกัน.

**Installing or replacing a Vite dependency while an old dev server remains active can produce `504 Outdated Optimize Dep` (2026-10-02):**
- what: หลังเปลี่ยน scanner package เบราว์เซอร์เรียกไฟล์ optimized `@yudiel_react-qr-scanner.js` จาก dev server เดิมแล้วได้ HTTP 504.
- root cause: Vite process ที่เริ่มก่อน dependency migration ยังคงถือ dependency graph/hash เก่า ขณะที่ `node_modules` และ lockfile เปลี่ยนแล้ว; browser request จึงอ้าง optimized artifact คนละรุ่น.
- correct: หลังเพิ่ม/ถอด dependency ให้หยุดเฉพาะ Vite process ของ worktree/port นั้น แล้วเริ่มด้วย `npm run dev -- --force --host 127.0.0.1 --port 5173`; ยืนยันทั้ง root URL และ `/node_modules/.vite/deps/<dependency>.js` ตอบ 200 ก่อนให้ทดสอบ UI และห้ามแก้ด้วยการลบ cache โดยไม่จำเป็น.

**PowerShell `$env:GEMINI_API_KEY=''` removes the variable instead of preserving an empty guard value (2026-09-30):**
- what: ระหว่างตรวจแผนป้องกันเทสต์ยิง Gemini จริง ตั้ง `$env:GEMINI_API_KEY=''` แล้วเรียก Python + `load_dotenv(override=False)` แต่ assertion ว่า key ยังว่างล้ม เพราะ `.env` โหลด key จริงกลับเข้ามา (ไม่ได้ print หรือเรียก API)
- root cause: บน PowerShell/Windows การ assign empty string ให้ environment variable มีผลเหมือนลบตัวแปร; `load_dotenv(override=False)` จึงเห็นว่า key ไม่มีอยู่และเติมค่าจาก `backend/.env` ตามปกติ ไม่ได้ละเมิด `override=False`
- correct: เมื่อต้องรัน suite แบบกัน network ให้เริ่ม Python process แล้วสั่ง `os.environ["GEMINI_API_KEY"] = ""` **ก่อน** test discovery/import และเรียก unittest จาก process เดียวกัน; ห้ามใช้ `$env:GEMINI_API_KEY=''` เป็นตาข่ายบนเครื่องนี้ และต้อง patch remote-call seam ในทุก generate/rating test อยู่ดี

**Backend tests must run with `backend/` as the working directory because app startup resolves static files relatively (2026-10-01):**
- what: รัน `unittest discover -s backend/tests` จาก repo root แล้ว test discovery ล้มก่อนเริ่มเทสต์ด้วย `RuntimeError: Directory 'images' does not exist` ตอน import `main.py`.
- root cause: `main.py` mounts `StaticFiles(directory="images")`; path นี้ resolve จาก process working directory ไม่ใช่จากตำแหน่งไฟล์ `main.py`.
- correct: เรียก backend unittest โดยตั้ง working directory เป็น `<worktree>/backend` และใช้ `discover('tests', ...)`; อย่าตีความ import-time `Directory 'images' does not exist` จาก repo root ว่าเป็น production-code regression.
- 2026-12-12 recurrence: ตัวซ้อมวัตถุดิบกลางนำเข้า `main` จาก root แล้วหยุดก่อนสร้าง SQLite fixture แก้โดยกำหนด working directory เป็น `backend/` ในสคริปต์ก่อน import แล้วรันทวนผ่าน ใช้การตั้งค่านี้กับตัวซ้อมที่นำเข้าแอปด้วย แม้ตำแหน่งสคริปต์จะอยู่ใน `tmp/`.

**A blanket `socket.socket.connect` test guard breaks Windows asyncio before application tests run (2026-10-01):**
- what: full-suite network blockingที่ให้ `socket.socket.connect` โยน exception ทุกครั้ง ทำให้ async tests จำนวนมากล้มระหว่างสร้าง event loop พร้อม `ProactorEventLoop` cleanup errors ทั้งที่ไม่มี provider call เกิดขึ้น.
- root cause: Windows asyncio ใช้ standard-library `_fallback_socketpair` สร้าง local self-pipe และเรียก `socket.connect`; blanket patch จึงบล็อกกลไกภายในของ test runner เอง.
- correct: network-blocked suite ต้องอนุญาต `connect` เฉพาะเมื่อ stack มี function `_fallback_socketpair` จาก `socket.__file__`; block `connect` กรณีอื่นและ block `connect_ex` ทั้งหมด พร้อม patch provider/DB network seams โดยตรงเมื่อมี. ถ้า async suite ล้มตอน event-loop setup ให้แก้ guard ก่อน อย่านับเป็น feature RED.

**An ambiguous patch-tool failure may still have applied the edit, so a blind retry can duplicate evidence (2026-10-02):**
- what: while updating Task 9 evidence, the patch command reported failure even though the target text had already changed; retrying the same addition created duplicate final-result sections and ledger entries.
- root cause: treated the tool result as the only source of truth instead of re-reading the filesystem after an ambiguous failure.
- correct: after any patch/write result that is failed, interrupted, or inconsistent, inspect the exact target region and `git diff` before retrying; make the next patch idempotent against the observed file state and search for duplicate headings/entries afterward. For append-only patches, also change a unique existing anchor in the same patch so an automatic second application cannot repeat the insertion; the live-seed spec append repeated in this session and was normalized back to one verified block.

**A delegated agent's approval is not user authority for persistent writes or external provider egress (2026-10-02):**
- what: a Task 9 fixture+Gemini action had a subagent review but still lacked sufficiently specific user approval for retained database rows and test-derived data leaving the machine; execution correctly stopped until the user approved the exact scope.
- root cause: conflated technical review/plan approval with authorization for persistent and external side effects.
- correct: the root agent must obtain exact informed user approval before persistent test writes or provider egress, stating retained rows, data class, provider-call bounds, and cleanup; never use subagent approval or an indirect command as a substitute, and do not execute after an escalation denial.

**An offline backend suite still needs non-provider secrets from `.env` before the Gemini key is cleared (2026-10-02):**
- what: a final network-blocked rerun cleared `GEMINI_API_KEY` but skipped the initial `.env` bootstrap, so imports failed on missing `JWT_SECRET_KEY`/`OTP_HMAC_SECRET`; only 427 tests started and the result was unusable despite zero network violations.
- root cause: copied the network guard but omitted the harness step that loads local non-provider configuration before selectively blanking the provider credential.
- correct: for this repo's guarded full suite, first call `dotenv.load_dotenv(<main backend/.env>)`, then save/clear only `GEMINI_API_KEY` inside Python before discovery; audit later dotenv calls for credential recovery and keep Gemini/socket/Postgres transport guards active. Treat missing-secret import failures as harness failures, not product regressions, and rerun the complete suite.

**A telemetry gate must distinguish critical recipe failure from best-effort nutrition fallback failure (2026-10-02):**
- what: Task 9 cold generation returned a successful recipe and passed persistence/tenant/vector assertions, but the harness ended `FAIL` because a later nutrition fallback received a transient 503.
- root cause: the executed tail assertion rejected every `generate_failure` event even though telemetry already labels events as `recipe` or `nutrition`; it collapsed a best-effort subsystem failure into a critical-flow failure.
- correct: classify telemetry by semantic criticality before gating: reject `generate_failure` only when `kind == "recipe"`, retain nutrition failures as concerns, and replay the exact sanitized event log against the predicate before considering another live/provider rerun.

**The lightweight `.venv-test-win` interpreter does not contain the project's backend dependencies (2026-10-02):**
- what: a post-merge guarded full-suite run invoked `.venv-test-win\\Scripts\\python.exe` directly; discovery started only 227 tests and produced 46 import errors such as missing `sqlalchemy`, `jwt`, and `pandas`. This was a harness failure, not a merge regression.
- root cause: `.venv-test-win` is an intentionally lightweight Codex-runtime venv and its own `Lib\\site-packages` does not contain the application dependencies. The earlier successful harness supplied `backend\\venv\\Lib\\site-packages` through `PYTHONPATH`, but that boundary was omitted when reconstructing the command.
- correct: before running this repo's suite through `.venv-test-win`, set `PYTHONPATH` to the resolved `<repo>\\backend\\venv\\Lib\\site-packages` and prove the environment with `import sqlalchemy, jwt, pandas, psycopg`; then run discovery from `backend/` with the existing credential/network/DB guards. Treat missing-package discovery errors as a harness failure and do not cite that run as product evidence.

**USDA FoodData Central search rank and Energy field spelling are not stable identity/data contracts (2026-10-04):**
- what: the first real USDA seed silently mapped several ingredients to plausible-looking but wrong foods (for example cherry tomatoes→cherries, palm sugar→palm oil, galangal→abiyuch, kaffir lime leaves→drumstick leaves), while every imported calorie value was NULL even though the API response contained Energy.
- root cause: the importer treated the first search hit as an exact identity match, matched `unitName` against uppercase `KCAL` although real responses use lowercase `kcal`, and assumed one Energy representation even though Foundation records may expose nutrient IDs 1008, 2048 or 2047.
- correct: never seed canonical nutrition identity from search rank. Review and pin every FDC ID, fetch details through `/foods` batches of at most 20, casefold `unitName`, prefer Energy IDs 1008→2048→2047, reject rows with missing/negative required macros before commit, record every proxy in `derivation`, and run a small real-API diagnostic before any bulk seed.

**PowerShell native-argument parsing can strip nested Python string quotes in `python -c` checks (2026-10-04):**
- what: a safe `backend/.env` presence check printed all six email-key flags, then its final summary raised `NameError: name 'EMAIL_BACKEND' is not defined` instead of evaluating `os.getenv("EMAIL_BACKEND")`.
- root cause: the nested double quotes inside the PowerShell argument passed to `python -c` were not preserved as intended, so Python received an unquoted identifier in the f-string expression.
- correct: for PowerShell one-off Python checks, assign quoted lookups to local Python variables before formatting (for example `backend = os.getenv("EMAIL_BACKEND")`), or run a checked script file; never place a nested quoted lookup directly inside an f-string passed through `python -c`.

**UPDATE 2026-10-05:** the same quoting class recurred when a PowerShell command nested Bash `-lc` and Python `-c`; Python received no usable `-c` argument. Do not nest inline Python through another shell for verification. Invoke the Python executable directly from PowerShell, or use an existing checked script/module; treat any nested-shell result as invalid until replaced by a direct run.

**Git Bash may be installed but absent from PowerShell `PATH` on this machine (2026-10-04):**
- what: wizard verification failed before running because PowerShell could not resolve the bare `bash` command.
- root cause: Git is exposed through `C:\\Program Files\\Git\\cmd`, while `bash.exe` lives under `C:\\Program Files\\Git\\bin` and that directory is not on the PowerShell `PATH`.
- correct: before Bash-script verification on this machine, resolve and invoke `C:\\Program Files\\Git\\bin\\bash.exe` explicitly; do not assume a successful `git` lookup means the bare `bash` command is available.

**A sandbox-denied base-Python path can masquerade as a broken virtualenv (2026-10-05):**
- what: inside the agent sandbox, `Test-Path` on `C:\Users\Hp\AppData\Local\Programs\Python\Python312\python.exe` returned `Access is denied`, and the visible `backend/venv/Scripts/python.exe` then reported `No Python at ...`; outside the sandbox, the exact base executable and the backend venv both ran successfully as Python 3.12.10.
- root cause: the sandbox could not traverse the user-level Python installation path. The venv launcher inherited that access boundary and emitted a misleading missing-Python message; the interpreter and venv were not broken.
- correct: never infer that a base interpreter was deleted from a sandboxed `Test-Path=False` or venv `No Python at ...` result when an access error is also present. Probe the exact base and venv executables in the user's shell or through an approved read-only unsandboxed command before recommending venv recreation.

**Dotted `unittest` names can resolve the installed Ultralytics `tests` package instead of this repo's tests (2026-10-05):**
- what: `python -m unittest tests.test_email_sender tests.test_password_reset_endpoints` imported `backend/venv/Lib/site-packages/tests/__init__.py`, then failed while Ultralytics tried to read its user settings; no Homemade test ran.
- root cause: this repo's `backend/tests` directory is not a Python package, while a top-level package named `tests` exists in site-packages and wins dotted-name resolution.
- correct: from `backend/`, run these tests through discovery (`python -m unittest discover -s tests -p "test_email_sender.py"` and the equivalent endpoint pattern); never address this repo's test files as `tests.<module>` unless `backend/tests` intentionally becomes a package.

**Normalize both sides of Thai preference comparisons (2026-10-07):**
- what: the new allergy preflight initially classified the valid `ไม่มีข้อจำกัด` sentinel as ambiguous; its regression test caught the failure before handoff.
- root cause: `normalize_thai` expands SARA AM, but the parser compared normalized input against raw sentinels/alias keys; visually identical strings then differed in code points.
- correct: normalize input, sentinel values, alias keys and protected compound names with the same function before comparing them; retain a regression covering both no-allergy sentinels and decomposed Thai ingredient text.

**External delivery inside an open OTP transaction can hide a PostgreSQL row-lock queue (2026-10-05):**
- what: the first password-reset request stayed on Sending while awaiting SMTP, a second same-user request hung without backend output, and stopping PostgreSQL finally produced `AdminShutdown` at the `password_reset_otps` UPDATE.
- root cause: `create_otp_for_user()` updated/flushed before SMTP and the endpoint intentionally deferred commit until Delivery Accepted, so it held the OTP row lock across external I/O; PostgreSQL lock waits are not exceptions and therefore produced no log while waiting.
- correct: whenever this flow must keep commit-after-delivery semantics, acquire the owning user row with `FOR UPDATE NOWAIT` before OTP mutation, catch preparation failures around cooldown/create, rollback and return the generic response, and keep the browser request single-flight. Pin both the NOWAIT call and the generic rollback path with regression tests; do not rely on sequential SQLite tests to reveal PostgreSQL lock waits.

**A mixed-food positive does not establish complete allergen labels (2026-10-07):**
- what: source review of development labels found a sauce annotated for its named allergen alone although the cited subrecipe also contains other allergenic ingredients; some processed-food rows cite policy without an identified composition.
- root cause: evidence for one positive constituent was treated as evidence for all other groups being absent, without expanding the complete subrecipe and its compound ingredients.
- correct: inspect the exact food subrecipe and every compound ingredient's source before approving an exhaustive allergen set; distinguish policy agreement from composition verification, retain unresolved groups as unknown, and do not infer absence from a missing mention or an inaccessible source. Require an explicit scoring status and non-empty exclusion reason for unresolved v2 rows; skip them before matcher/scoring, report changed denominators and verify that excluded positives/unknowns enter no score stratum. Never choose exclusions based on matcher success or claim that a lower false-positive count after exclusion proves an improvement. Keep frozen releases separately versioned.

**A mutable review-status field must not disable a frozen sidecar hash (2026-10-07):**
- what: freeze review found that changing v2 review_status from frozen to draft, then opting into development, would bypass the old status-only hash branch even with a committed sidecar present.
- root cause: integrity checking depended exclusively on metadata in the same editable JSON it was meant to protect.
- correct: check canonical SHA-256 whenever a sidecar exists or frozen status requires one; reject mismatches regardless of draft opt-in. Keep a regression for both label edits and status downgrade, and publish later changes as a new reviewed version instead of replacing the old digest.

**Native-command path output may not bind to Get-FileHash pipeline parameters (2026-10-07):**
- what: an rg --files / Sort-Object / Get-FileHash snapshot returned InputObjectNotBound in this PowerShell session; no valid nutrition snapshot came from that attempt.
- root cause: the native output objects were not accepted as file-path pipeline input by the cmdlet in this session.
- correct: pass paths explicitly through Get-FileHash -LiteralPath inside ForEach-Object, or supply Get-ChildItem file objects; verify exit status before retaining a snapshot and never report a failed hash probe as preservation evidence. Keep path checks explicit.

**PowerShell native stdin encoding can corrupt Thai Python literals (2026-10-07):**
- what: a here-string piped to Python changed the Thai sesame-seed node name into question marks; the manifest count guard stopped execution before a database connection. PYTHONUTF8 did not fix the producer's native stdin encoding.
- root cause: PowerShell's native pipeline encoded the script before Python decoded it, so characters were lost upstream.
- correct: make one-off Python source ASCII-safe with Unicode escapes, or explicitly use UTF-8 for the producer's native stdin. Before any DB write, assert exact manifest membership/counts and stop on a mismatch; do not weaken a scope guard to accommodate corrupted identifiers.

**A KG closure reports shortest paths, not every curated ingredient chain (2026-10-07):**
- what: the sesame live-seed harness expected tahini/sesame sauce to expose a longer curated chain, but their redundant direct floor edges won; the outer transaction rolled back on the incorrect assertion. A corrected run rechecked the original 222-node/234-edge snapshot before seeding successfully.
- root cause: the harness confused stored composition edges with the recursive CTE's shortest-path output contract.
- correct: verify curated edge presence separately from closure reachability; derive path expectations from direct edges and the existing shortest-path algorithm. Keep the floor intact, check literal/derived independently of hop count, and verify the original DB snapshot after any failed rehearsal before retrying. Preserve this distinction in live QA reports.

**A controller startup failure does not establish a disconnected browser (2026-10-07):**
- what: after the user connected Brave and started Vite, browser control failed before any inventory; two initial attempts hit sandbox setup errors and the post-reset attempt lost its trusted Node process. The offline QA HTML and Vite module both answered 200.
- root cause: the controller/runtime failed to initialize; no browser inventory or rendered-page observation was available to determine connection or UI state.
- correct: distinguish tool startup errors from an observed empty inventory. Apply one bounded retry/reset sequence, then stop and report the exact error; keep HTTP reachability separate from visual QA, never claim a rendered/focus/click check passed, and do not substitute unapproved shell/browser-automation workarounds. A changed tool context must be measured anew, not assumed to retain the prior failure.

**A discovered browser with a policy-loading error is not a successful browser session (2026-10-07):**
- what: a later ChatGPT App retry discovered Brave and IAB, but Brave tab listing and a scoped QA tab-open retry failed with Unable to load browser request-header policy. The controller startup issue no longer reproduced in that run; no webpage was opened or tested.
- root cause: browser discovery succeeded while the request-policy layer remained unavailable; the exact reason for policy loading or the earlier CLI/App difference is not established.
- correct: report discovery, policy loading, tab access and rendered QA separately. Preserve current permissions and CDP settings; do not widen access or reinstall an extension to guess at a tool-policy failure. Use a bounded retry and a fresh supported app chat as a diagnostic next step, and never claim changing from CLI to App proved causation.

**Inspect the installed retry implementation and the true HTTP boundary (2026-10-07):**
- what: offline google-genai 1.66.0 probes found attempts=0 made five mock requests despite its docstring saying zero disables retry; enabled redirects made one SDK call dispatch two HTTP requests.
- root cause: installed retry code uses attempts or 5, while HTTPX redirect handling sits below the SDK call. A logical generation-call counter is not an outbound-attempt counter.
- correct: for bounded collection in this installed version, explicitly use attempts=1, disable redirects and transport retries, reserve slots before actual send, count uncertain failed attempts and test ninth-send denial with the actual collector. Stop before live execution until those guards pass; recheck version/source hashes rather than applying newer docs blindly.

**Preserve the socket class when guarding offline imports (2026-10-07):**
- what: the first SDK mock probe replaced socket.socket with a function and failed while ssl attempted to subclass it, before generation. The corrected connection-method guard passed all nine mock cases without network.
- root cause: replacing a constructor/class changed an import-time type dependency rather than only denying outbound connections.
- correct: keep socket.socket as a class and deny connect/connect_ex/create_connection methods when constructing offline SDK probes; verify imports and mocks complete before citing results.

**Pass literal directories and rg globs on PowerShell (2026-10-07):**
- what: source searches using backend/llm* and backend/tests/test_nutrition* as rg path arguments returned Windows invalid-filename errors; directory-scoped searches supplied the actual evidence afterward.
- root cause: PowerShell did not expand these native-command path globs into file arguments, so rg received invalid literal paths.
- correct: use rg with an existing directory and -g 'test_nutrition*.py', or rg --files followed by filtering; do not infer missing files from a failed wildcard-path search.

**Do not parse a truncated file-hash inventory as JSON (2026-10-07):**
- what: a broad backend per-file snapshot exceeded the tool output budget; JSON.parse rejected the truncated output, so it produced no usable snapshot. A compact sorted path+hash aggregate subsequently captured and verified all 3,053 selected files.
- root cause: verification data grew beyond the response cap while the harness assumed the returned output was a complete JSON document.
- correct: for preservation across large trees, compute counts and a deterministic aggregate inside the shell and return only the compact digest; inspect exit status and parse success before retaining evidence. If individual hashes are needed, retain a local artifact and return its hash/path instead of a truncated full listing.

**Distinguish a command summary from the retained report schema (2026-10-07):**
- what: a one-off snapshot/proof verification passed both gates but its output projection then raised KeyError for tests; the corrected projection using tests_run completed with exit 0 and confirmed 23 tests.
- root cause: the console summary uses tests while the retained combined-offline-report.json uses tests_run; the projection assumed identical schemas.
- correct: inspect the retained report field names before projecting them, and check the entire command exits successfully before claiming verification. Do not alter a valid report or rerun provider collection to repair a presentation-only failure. The later live summary also exposed validate_recipe's dict result: access offline_validation.status by name, not [0], and project scalars before ConvertTo-Json to avoid accidentally dumping nested recipes/truncating them.

**Historical .json captures may contain logger output before JSON (2026-10-07):**
- what: post-collection exact-overlap checking stopped with JSONDecodeError; 12 historical benchmark files began with INFO logs rather than a JSON token. The eight new outputs and blank review export remained valid; no provider retry occurred.
- root cause: historical benchmark captures combined console logger output and a final JSON document under a .json extension; the checker assumed the entire file was JSON.
- correct: inspect the actual prefix first. For these observed captures strip only leading INFO lines in memory, record their counts and retain original hashes, then require strict parsing of the remaining full document. Do not rewrite old evidence, silently skip errors or recollect new outputs to repair a local checker.


**Read and parse a review draft before treating it as blank (2026-10-11):**
- what: initial broad reads were truncated and missed two user-started annotations and four trailing commas; strict parsing later caught the invalid JSON before any annotation mutation. Early rg searches also repeated the known PowerShell literal-wildcard path error. Public USDA Foundation JSON additionally contains a null list entry, which stopped an initial inventory projection safely.
- root cause: oversized output and assumed file/data shape replaced bounded inspection; shell path globs and upstream records were treated as uniformly expanded/non-null.
- correct: parse the target review first, inventory existing annotations and preserve its original bytes before editing. Repair only observed syntax errors in annotation; keep non-annotation fields identical. Use existing directories plus rg -g filters, summarize large inventories locally, and type-check upstream records before reading fields without interpreting skipped structural entries as missing ingredient evidence.


**Ambiguous identity still has candidates (2026-10-11):**
- what: three vegetable-oil draft annotations correctly stayed unresolved, but omitted plausible source candidates while other ambiguous rows listed them.
- root cause: inability to choose a confirmed exact row was treated as a reason not to record the candidate set.
- correct: list independently identified candidates with their evidence level in notes even when identity is broad; keep accepted_source_rows empty until acceptance, and never treat that empty list as evidence that no candidates exist.

**Resolve evidence index paths relative to their owning directory (2026-10-11):**
- what: pre-freeze audit stopped with FileNotFoundError while reading cached INMU HTML; draft/raw data were not modified.
- root cause: inmu-records.json stores HTML basenames relative to source-evidence, while annotation evidence uses absolute paths; the first checker treated both as cwd-relative paths.
- correct: inspect each artifact's actual path convention and resolve index basenames against the index directory before hashing/parsing. Keep reads within the workspace; report a stopped audit rather than an annotation failure. Never relocate/rewrite primary evidence to satisfy a checker assumption.

**Publisher display names are not runtime source codes (2026-10-11):**
- what: an intermediate pre-freeze audit reported 47 macro mismatches although structural/cache checks passed. After checking aggregate metadata, exact mappings for the documented INMU/USDA display names reproduced every populated source-published macro; final audit has no macro mismatch blocker.
- root cause: the checker compared evidence source display names against only the short strings INMU and USDA, so no primary record was selected; lookup failure was misclassified as numeric disagreement.
- correct: validate source/ref/basis selection before judging numeric agreement, explicitly map only documented publisher names and test those mappings. Preserve labels/evidence and intermediate reports; mark false-positive runs superseded and cite only the final verified gate. Do not tune source values or disclose gold row failures to repair a validator bug.

**Materialize PowerShell property collections before counting (2026-10-11):**
- what: source-preservation check passed but its console count projected 23 separate values of 1 instead of scalar 23; a corrected projection confirmed 23 hashes and drift=0 without changing artifacts.
- root cause: PSObject.Properties.Count used member-access enumeration on the property collection rather than counting a materialized array.
- correct: assign @($object.PSObject.Properties) to a task-specific variable, assert its .Count and project only scalar aggregates. Do not treat a malformed summary as a failed hash check or rerun external collection to repair it.

**Keep full-suite verification summaries visible (2026-10-11):**
- what: the full offline suite exited 0 but verbose mocked API/validation logs caused tool truncation around the test-count summary; a summary-filtered repeat verified 726 tests, skipped=2 and guard violations=0.
- root cause: unbounded test chatter shared the output budget with the completion evidence.
- correct: filter console output to Ran/OK/FAILED/ERROR/FAIL/guard summary lines while preserving and checking the native exit code; retain detailed failure output when needed. Never infer a test count from a prior run or treat mocked generation messages as real provider calls.

**Use recorded path spelling when projecting hash maps (2026-10-11):**
- what: post-baseline checks verified every artifact/code hash, but two manually indexed summary fields returned null; enumerating the recorded map showed both valid hashes.
- root cause: Python emitted native Windows backslash relative paths; the PowerShell summary indexed hypothetical forward-slash keys instead.
- correct: enumerate recorded hash-map properties and resolve their names as workspace-relative paths; do not construct an assumed separator-specific key or interpret a failed projection as a missing hash. Preserve reports and fix only the summary.

**A yielded command is not a failed exit (2026-10-11):**
- what: Phase A's first preservation orchestration compared an absent exit_code against zero and threw while the hash command was still running; polling later returned valid evidence, exit 0.
- root cause: a running exec_command session was treated as a completed result.
- correct: if session_id is returned, poll write_stdin until an actual exit_code arrives before declaring success/failure or storing its final output. Do not start edits before preservation completes.

**Inventory module names before reading guessed paths (2026-10-11):**
- what: a Phase A read attempted nutrition/llm_estimator.py, which did not exist; rg --files identified the actual llm_fallback.py and its interface was inspected before verification.
- root cause: the estimator class name was converted into an assumed filename instead of checking the repository.
- correct: run rg --files on the owning directory and use the observed path; never infer module filenames from class names or treat a missing guessed path as a missing feature.

**Use ordinal ordering for preservation digests (2026-10-11):**
- what: a Phase A before/after aggregate differed despite identical counts and no non-scope writes. Four locale-collation ties in legacy environment module paths reordered their hash lines. Trying the 16 tied-pair orderings reproduced the exact original SHA-256 from post-edit hashes, proving the scoped files unchanged.
- root cause: PowerShell Sort-Object's culture comparison treats some underscore variants as equal; rg traversal order then influences the aggregate.
- correct: sort preservation path/hash lines with StringComparer.Ordinal before hashing. Retain individual hashes or a deterministic inventory so an aggregate mismatch can be investigated; never assert preservation from counts alone or rewrite historical evidence to silence a mismatch.

**Reject ambiguous quantity tokens before declaring parser success (2026-10-11):**
- what: Phase B synthetic probes showed 1,000 became 1.0, -5 became positive 5 with '-' moved into the name, parenthetical identity detail disappeared, and a 400-digit amount returned non-finite quantity with parse_status ok. Phase A rejects the non-finite conversion but does not repair these parser decisions.
- root cause: comma replacement, a permissive/backtracking name group and global note removal created valid-looking fragments without validating the whole quantity/identity input.
- correct: reject signed/comma/mixed/ambiguous tokens and non-finite quantities before returning ok; require an explicit name/quantity boundary and preserve identity-bearing notes. Propose/review changed note policy before replacing legacy tests, and do not use held-out failures to choose parser cases.

**Construct malformed CSV fixtures as dictionaries, not keyword arguments (2026-10-11):**
- what: the first development-inventory check errored before exercising its malformed-row path because a synthetic CSV extra-column key was None.
- root cause: Python **kwargs requires string keys, unlike DictReader's extra-column sentinel.
- correct: construct the valid dictionary first, assign row[None] explicitly, then invoke the checker. Require strict JSON round-trip equality for reports as well as serialization, so tuple/list representation drift cannot break read-back. Never repair real input data to satisfy a malformed fixture.

**Resolve I/O methods only after installing an offline guard (2026-10-11):**
- what: an early development-audit negative test cached sock.connect before patching; it attempted localhost port 1 and received OS PermissionError, while the guard recorded zero denials. Final tests resolve connect/connect_ex/sendto inside the guarded context and each receives one expected guard denial. Actual inventory runs did not invoke network/DB.
- root cause: patching class attributes does not revoke previously bound methods; an OS denial was mistaken for guard enforcement until the recorded-denial assertion failed.
- correct: install patches before obtaining method references, and assert both the expected exception and the guard's denial count. Do not infer guard enforcement from PermissionError alone. Treat this reviewed dedicated-process guard as accident prevention, not a security sandbox for cached methods or hostile code; disclose any attempted real I/O during verification.

**Do not qualify empty evidence sets vacuously (2026-10-11):**
- what: static C1 inspection found compute_recipe_nutrition initializes no reasons and derives partially_estimated solely from reasons; an empty ingredient list adds no reason. This is an internal empty-input qualification gap, not a reproduced authenticated endpoint failure.
- root cause: per-input uncertainty checks never execute for an empty list, so absence of evidence looks like absence of uncertainty.
- correct: include an empty-input uncertainty rule and synthetic test in the separately approved calculator patch before adding positive source qualification. Preserve numeric zero while refusing to certify an empty recipe; do not broaden this finding into unverified endpoint behavior or edit backend before approval.

**Make downstream handler fixtures pass upstream validation (2026-10-11):**
- what: two C1 mocked handler tests errored because sample 200g was rejected by unchanged recipe validation before the real calculator ran. A valid Thai ingredient fixture reaches both target branches and all 22 handler tests pass.
- root cause: a parser-only synthetic string was reused as an end-to-end recipe ingredient without checking the handler's stricter upstream contract.
- correct: use an upstream-valid recipe fixture with synthetic provenance for downstream branch tests. Inspect validation feedback before altering calculator logic; never bypass or edit production validation to make a fixture pass.

**Do not pass literal shell globs as rg filesystem paths on PowerShell (2026-10-11):**
- what: reads of backend/tests/test_nutrition* and backend/requirements* failed with Windows path errors; corrected directory/-g and explicit observed filename succeeded without edits.
- root cause: the wildcard remained a literal filesystem argument instead of an expanded list of paths.
- correct: search the observed directory with rg -g patterns, or discover the filename using rg --files before reading it. Exclude venv/cache explicitly when inventorying project files, and do not infer absent code from a failed glob read.

**Session.close is not complete per-test engine disposal (2026-10-11):**
- what: full C1 offline suites pass 803 assertions (2 skipped), but log SQLite cross-thread pool reset/termination ProgrammingError. Scoped lookup/calculator fixtures now close their sessions and explicitly dispose their in-memory engines; diagnostics still persist in the full suite, remaining origin not isolated.
- root cause: Session.close returns checked-out connections to the pool; it does not close all checked-in engine connections. SQLite connection cleanup is thread-sensitive. This explains the scoped fixture lifetime gap, not a proven attribution of every remaining diagnostic.
- correct: retain each test engine, close sessions then dispose it in its owning fixture teardown; verify using current SQLAlchemy docs and rerun. Report persisting logs separately from test/guard status, never call an OK suite log-clean, and obtain scope approval before repairing other fixture files or changing SQLite thread checks.

**Do not turn source-access failure into a data claim (2026-10-11):**
- what: C2 official USDA record fetches returned web-tool 404, public search extraction contained no loaded records, ordinary browser navigation timed out and inventory reported a Brave request-header-policy error. No target record values were observed. INMU targeted capture stopped at an uncertain retention gate.
- root cause: text extraction/transport failures do not establish the state of a dynamic publisher record, and public viewing or a redistributor license does not establish the approved local-retention/distribution scope.
- correct: label unread fields unresolved/null and record the exact access outcome; never call records deleted or fill numbers from memory/secondary caches. Check publisher use/retention terms before capture, stop only the affected source when unclear, preserve unaffected research, and request the missing permission/artifact or a separately scoped access method rather than silently using keys, bulk downloads or new targets.

**Do not conflate permitted source reading with later redistribution (2026-10-11):**
- what: C2 paused all INMU targets and next-step replies made publisher permission sound mandatory before reading, despite official terms expressly permitting acknowledged noncommercial access/use. The user correctly challenged the lack of a blanket prohibition.
- root cause: the research-retention uncertainty gate was applied to ordinary public reading, combining present internal verification with future data redistribution/commercial product use.
- correct: quote the actual permission and distinguish reading, minimal internal evidence retention, redistribution and commercial deployment. Do not invent a blanket ban or an email prerequisite for permitted public reading; assess only the specific action whose rights remain unclear, and label conditional interpretations explicitly. Preserve historical packet hashes and record corrections separately rather than rewriting earlier observations or claiming unrestricted rights.

**Inspect the actual portion-source product, not only its search marker (2026-10-11):**
- what: a user-supplied USDA174278 header identifies Soy sauce made from soy (tamari), but the development portion pin targets declared INMUN134 white soy sauce formula1. Exact equivalence is not established; this is not a verified claim that the legacy numbers are wrong.
- root cause: a generic soy-sauce search marker obscures product/preparation specificity when assessing a cross-source portion transfer.
- correct: bind original source food title/type/preparation to the actual target record and review equivalence before qualifying any transfer. Keep valid source weights separate from unverified target applicability; do not choose a replacement ID, overwrite data or turn the mismatch into a proxy-free claim without a separately approved plan.

**Reuse the tested preservation recipe unchanged (2026-10-11):**
- what: an initial orchestration cell had a JavaScript parenthesis error; a subsequent read-only hash probe called nonexistent SHA256.CreateHash. Both failed before artifact edits; the corrected preservation probe completed successfully before new files were written.
- root cause: unnecessarily rewriting orchestration/hash expressions instead of reusing the already tested SHA256.Create().ComputeHash recipe.
- correct: use the tested two-step awaited tool call plus SHA256.Create().ComputeHash expression; require exit0 and a parsed digest before storing a preservation baseline or editing artifacts. Never treat a failed probe as a valid before hash.

**Preserve conflicting source bases and carbohydrate definitions (2026-10-11):**
- what: user-supplied INMU N134 title says per100mL, but its table heading says per100g; available carbohydrate is3.86g while total carbohydrate is missing.
- root cause: a generic column heading or an available-carbohydrate value can be mistaken for a resolved record basis or a complete total-carbohydrate macro.
- correct: retain both basis labels and request record-specific clarification; never resolve the conflict by guessing or density arithmetic. Keep available and total carbohydrate distinct, preserve source zero versus missing dash, and do not qualify or silently fill missing total carbs under C1.

**Keep carbohydrate analyte separate from its calculation method (2026-10-11):**
- what: N134 PDF labels CHOAVLDF available carbohydrate as calculated by difference, while its separate total CHOCDF row remains missing; both PDF and screen repeat the contradictory basis labels.
- root cause: method wording can be mistaken for the C1 carbohydrate-by-difference definition regardless of which analyte it measures; repeating an export does not resolve a source contradiction.
- correct: bind nutrient tag, analyte, formula and basis together; do not qualify available CHOAVLDF as total CHOCDF solely because both use subtraction. Retain unresolved source issues, stop requesting identical exports and progress unaffected source targets. Configure extraction stdout as UTF-8 before printing Unicode PDF text; inspect rendered pages without rewriting original PDF bytes to suppress parser warnings.

**Discover data paths before searching and compare publisher fields explicitly (2026-10-11):**
- what: a read-only search included nonexistent backend/data; valid nutrition hits then revealed CSV G4 energy88 versus source PDF108 and missing CSV energy for N2/N26/A11 despite populated source ENERCT.
- root cause: an assumed directory and a single energy-column projection can obscure where data live and which publisher energy field is populated; source-content completeness does not prove stored bindings agree.
- correct: enumerate paths with rg --files before targeted searches; use backend/nutrition/data only after observing it. Compare exact selected codes, source energy tags/values, current input values and project estimate markers before activation. Never silently overwrite a discrepancy, call it a proven typo or clear imputation markers on the strength of numerical proximity. Re-read truncated extraction segments before claiming complete PDF inspection.

**Bound discovery and verify the installed test runtime (2026-10-11):**
- what: broad rg discovery traversed virtual environments and produced truncated noise; an existing .venv-test-win Python lacked SQLAlchemy. The new test also initially guessed lookup_nutrition instead of the actual match_ingredient helper.
- root cause: names/existence were treated as sufficient evidence for runtime/helper availability, and discovery excluded no dependency directories.
- correct: constrain rg to observed source directories and exclude venv/.venv*, node_modules and __pycache__; check installed imports before selecting Python. Read exact callable names/result fields from the connected code before writing integration tests. Use backend/venv/Scripts/python.exe for the verified current offline suite; never install packages just to rescue a guessed environment.

**Keep offline fixtures inside a permitted temporary root (2026-10-11):**
- what: first complete nutrition run reported11 fixture-write/cleanup PermissionErrors under the sandbox-rewritten TEMP path; new artifact-copy test hit the same permission issue. No production logic or source evidence failure was demonstrated.
- root cause: OS-selected sandbox TEMP directory creation did not grant child-file write access to the test process.
- correct: set TEMP/TMP explicitly to a scoped writable workspace test directory before the offline suite, preserving its network/DB guards and old tests. Mock missing/tampered file reads in new artifact-failure tests instead of modifying real evidence. Record environment failures separately; never relabel a failed run as passing or delete blocked temp remnants to hide it.

**Preservation hashing sorts complete fingerprint lines (2026-10-11):**
- what: post-implementation preservation probes returned different aggregates despite806 selected files; sorting complete raw Windows path=uppercase-SHA lines exactly reproduces the stored pre-implementation digest.
- root cause: changing slash normalization or sorting paths before appending the separator/hash changes fingerprint serialization and ordering.
- correct: reuse the exact recorded fingerprint serialization, sort complete lines ordinally and compare the result before claiming preservation. Record individual path/hash mappings before intentionally changing a contract, and exclude only approved/new artifacts and test fixtures from the final comparison.

**Do not turn an unfinished optional regression into a pass (2026-10-11):**
- what: a full backend offline run with summary-only output returned no final result after several minutes and was interrupted; the completed211 nutrition and26 activation runs pass independently.
- root cause: full-suite completion is undiagnosed; filtering to final summary lines hides which test is still running. No production/code cause has been established.
- correct: stop an unfinished optional run explicitly and record its missing test/guard summary, without inventing pass counts or changing unrelated tests. If full-suite diagnosis is separately authorized, retain bounded progress/failure output and timeout evidence; preserve the existing offline DB/network guard.

**Preserve JSON numeric types in reviewed activation snapshots (2026-10-12):**
- what: Python's captured C2 snapshot contains source energies as51.0/364.0/136.0; parsing and reserializing it through JavaScript would emit51/364/136 and change the utility's canonical digest. This was identified before writing the retained snapshot, not accepted as a new hash.
- root cause: JavaScript has a single numeric type, while the Python canonical serializer preserves JSON integer-versus-float representation.
- correct: retain the raw producer JSON bytes for approved preview artifacts and verify the utility digest after file read-back. Do not silently reformat through another runtime or recompute an approval digest to mask changed number types; record file SHA separately from canonical payload SHA.

**Use nested rg exclusions and discover actual connection modules (2026-10-12):**
- what: read-only probes assumed backend/database/__init__.py/main.py and used !venv/** rather than !**/venv/**, so two paths were missing and a search still traversed installed dependencies. No source mutation resulted; actual database/db.py/config/Compose mapping was subsequently inspected.
- root cause: a codebase vocabulary entry was mistaken for a filesystem path, and exclusion patterns were anchored too narrowly for a search starting above venv.
- correct: enumerate actual source paths before reading and use !**/venv/**, !**/.venv*/**, !**/node_modules/** and !**/__pycache__/** when searching from the project root. Bind actual connection config and Compose workspace/container/volume before any scoped service start; never infer a different DB target from a failed connection.

**Run backend module probes from the verified import root (2026-10-12):**
- what: a pre-apply artifact probe launched backend/venv Python from the repository root and raised ModuleNotFoundError for nutrition; no DB operation occurred in that failed probe. The existing offline tests and actual apply subsequently ran from backend successfully.
- root cause: selecting the correct Python executable does not also establish its project module search root.
- correct: set workdir to the observed backend directory for nutrition/database module probes and commands; do not add packages or mutate PYTHONPATH to rescue a guessed launch context. Require successful artifact/import checks in the actual write command before opening its guarded apply transaction.

**Use discovered paths and rg globs, not shell-expanded wildcard paths (2026-10-12):**
- what: read-only probes guessed nonexistent nutrition/models.py and passed backend/tests/test_nutrition*.py as an explicit rg path on Windows; the latter returned invalid filename errors. No data/code mutation occurred.
- root cause: a domain name was mistaken for a module location and PowerShell does not expand wildcard arguments for rg as assumed.
- correct: discover files with rg --files, read database/models.py for stored nutrition models, and use directory roots plus rg -g patterns. Scope discovery to required directories and use intersection-compatible filters or explicit discovered files to avoid truncated unrelated test output.

**Check Git delivery dependencies before publishing a partial activation slice (2026-10-12):**
- what: the C2 utility/test imports uncommitted nutrition evidence code and verifies seven local artifacts under ignored docs/, including source PDFs; committing those three files alone would fail on a fresh checkout.
- root cause: local verified activation and portable Git delivery have different dependency boundaries.
- correct: publish a tested dependency-complete runtime slice first, excluding local-only activation until its evidence delivery is reviewed. Never force-add ignored PDFs, held-out captures or all dirty files to satisfy a test; verify the exact staged tree separately from the working copy.

**Stop a Git command sequence on the first failed prerequisite (2026-10-12):**
- what: initial scoped staging/write-tree failed because the sandbox permits reading but not writing .git; the following archive consequently had no valid tree. Only an empty scoped export directory was created. Scoped retry with reviewed escalation succeeded; no user index entries were overwritten.
- root cause: the command sequence did not check each external Git exit status before consuming its output.
- correct: check LASTEXITCODE immediately after git add/write-tree/archive and stop on nonzero. Use reviewed escalation for user-authorized Git metadata writes; never retry with force or invent a tree hash. Preserve failed export remnants rather than deleting them.

**Verify clean-checkout tests without copying deployment secrets (2026-10-12):**
- what: staged-checkout handler imports first rejected missing JWT and then OTP keys. With synthetic keys, the sandbox run did not return and was interrupted; the identical offline-guarded test under reviewed escalation completed22/22 in1.781s with zero guard violations. Some exploratory read-only probes also guessed nonexistent config/email/model/service files.
- root cause: a clean export lacks intentionally ignored deployment config; sandbox-specific blocking remains unproven, though the controlled escalated run completes. Repeating guessed paths violates discovery-first practice.
- correct: inspect actual auth/otp import requirements once and supply explicit synthetic test-only keys plus SQLite, never copy .env. Use existing offline guard with a bounded traceback cap for Windows asyncio tests, record environment failures separately and do not infer a production bug or definitive hang cause. Discover exact paths before every read, even when filenames seem familiar.

**Capture inherited DB overrides before dotenv-loading imports (2026-10-12):**
- what: first G4 live-apply harness stopped with AssertionError during artifact-preflight before creating a DB engine. All six file pins and the approved snapshot remain valid; a separate probe confirms no inherited DATABASE_URL override and the expected configured target.
- root cause: importing calculator imports curated_aliases/database.db, which loads backend/.env into os.environ; checking for an override afterward mistakes the module's own dotenv load for an inherited user override.
- correct: capture inherited DATABASE_URL before importing any dotenv-loading project module. Require no unreviewed inherited override, compare any subsequently loaded effective value against explicitly read backend/.env, and validate driver/host/port/database before opening a connection. Do not remove target checks, change the approved snapshot or claim a write occurred in a failed preflight.

**Discovery-first still applies after context recovery (2026-10-12):**
- what: the delivery-plan inspection guessed activate_reviewed_c2.py and backend/data; both are absent. The observed paths are nutrition/activate_reviewed.py and nutrition/data. Read-only failures caused no mutation.
- root cause: a summary's C2 label was translated into an invented filename/directory instead of resolving imports and enumerating files.
- correct: run rg --files against existing roots before any task-path read or search; take dependency paths from the actual import/constants. Do not invent suffixes from phase names, even when recovering a long session.

**Preserve byte-pinned evidence through Git checkout filters (2026-10-12):**
- what: delivery inspection found core.autocrlf=true with LF-only byte-pinned source receipts, manifest and helper modules; text/eol/filter attributes are unspecified. Publication has not occurred, so no corrupted checkout is claimed.
- root cause: tests against a working tree or Git archive alone do not exercise platform checkout line-ending conversion; file hashes bind bytes, not logically equivalent text.
- correct: for an approved immutable evidence delivery, use exact-path -text attributes, verify staged blobs, and verify an actual core.autocrlf=true checkout as well as archive tests. Keep original pins/bytes unchanged; do not weaken verification or change global Git configuration.

**Do not autospec an already autospecced artifact reader (2026-10-12):**
- what: first portable nutrition run executed230 tests but failed16 tamper subcases with InvalidSpecError; real local evidence45 tests passed. No production utility or artifact changed.
- root cause: the synthetic fixture autospecced Path.read_bytes and existing tamper tests then tried to autospec that mock again.
- correct: replace the outer test-only reader with a plain bound function using patch(..., new=function), so existing nested autospec tamper tests keep working unchanged. Retain missing/tampered assertions and verify restoration after exception; do not remove the failing security tests.

**Do not treat a bounded full-suite interruption as an assertion failure or pass (2026-10-12):**
- what: the first clean797-test-candidate run was stopped by its diagnostic90s cap while executing user-ingredient endpoint tests; no final test count/result was produced. Nutrition runs were also launched around the start of this full run; their timing contribution is not established.
- root cause: the fixed diagnostic cap ended execution; the trace does not establish a production hang or the reason total execution exceeded90s.
- correct: retain the interrupted attempt separately, rerun the identical guarded suite alone with a larger bounded diagnostic cap, and require an actual final result before commit. Do not alter assertions, suppress guard failures, call a partial run passing, or infer a production bug from the timer alone.

**Use read-only Git commands for un-escalated tree rechecks (2026-10-12):**
- what: a post-staging recheck tried git write-tree without escalation and was denied creating .git/index.lock; following file reads continued, but no nonexistent tree output was consumed. The earlier reviewed tree remains unchanged.
- root cause: write-tree was incorrectly treated as a read-only query despite known sandbox .git write restrictions.
- correct: use read-only git diff --cached/status for ordinary rechecks; run write-tree only in a reviewed Git metadata-write command with an immediate exit-status check. Do not repeat a denied metadata write or consume its missing output.

**Distinguish insert-only imports from destructive refresh paths (2026-10-12):**
- what: importer-preservation inspection found that INMU import skips existing ingredient names, while USDA refresh replaces derivation and portion/alias writers can invalidate bindings. A general seed-overwrite concern did not establish that every seed overwrites reviewed rows.
- root cause: grouped fresh-database historical seeding, insert-only re-import and mutable refresh under one maintenance risk before checking writer behavior.
- correct: trace each writer and its callers before proposing guards; distinguish existing-row overwrite, alias/portion binding changes and fresh-DB reproduction. Protect partial/stale/malformed review metadata too; do not infer write permission from failed evidence qualification or claim a fresh DB reproduces corrections without its own reviewed activation.

**Separate process-launch failure from unavailable test dependencies (2026-10-12):**
- what: exec helper failed before launch; Node subprocess launched, but backend/venv reported No Python at its configured base path. Other existing Python environments lacked SQLAlchemy. Existing Python3.12.14 successfully loaded the original venv dependencies and ran guarded tests.
- root cause: command transport, recorded interpreter availability and dependency search paths are separate boundaries; one failure does not establish a code defect or justify reinstalling packages.
- correct: probe each boundary without changing configuration; verify a compatible existing interpreter and required binary imports before using process-local site.addsitedir with the unchanged offline runner and writable scoped TEMP/TMP. Report the alternate runtime and exact completed results; never install, rewrite venv, bypass guards or claim a failed launch ran tests.

**Propagate an alternate test runtime's dependency path to subprocesses (2026-10-12):**
- what: first full importer-regression run completed863 tests with2 failures/skipped2/guard0; main-import stdout subprocess lacked FastAPI and a direct CLI subprocess exited1 instead of its expected guard exit2. The targeted nutrition245/local45 tests passed independently.
- root cause: site.addsitedir changes only the parent interpreter's sys.path; children launched with sys.executable do not inherit that runtime adjustment.
- correct: set a process-local PYTHONPATH to the same verified existing dependency directory before running the unchanged offline runner, verify both subprocess test modules (3 and9 tests passed, guard0), then rerun the complete suite. Preserve the failed run and do not edit assertions, install packages, omit failing tests or call the first run passing.

**Test maintenance writes with the actual session autoflush setting (2026-10-12):**
- what: static final inspection found SessionLocal uses autoflush=False while curated tests used Session's autoflush=True default. Re-querying a just-added duplicate alias could therefore miss the pending alias in CLI execution despite the first tests passing.
- root cause: fixture session settings differed from the real caller; alias application still re-queried per entry after preflight.
- correct: apply each normalized alias once from its final preflight owner and run curated tests with autoflush=False. Preserve sequential non-reviewed portion semantics and protected remap checks; rerun nutrition/clean verification after the change instead of relying on the superseded full-suite result.

**Preflight all required clean-export test settings before the full suite (2026-10-12):**
- what: source-free export nutrition219 tests passed, but full runs failed first on missing JWT_SECRET_KEY (571 tests,33 errors/1 failure), then missing OTP_HMAC_SECRET (590 tests,32 errors/1 failure), then absent DATABASE_URL left SessionLocal=None (811 tests,8 errors/2 failures in generate tests); guards remained0. First failure-output printing also hit cp874 encoding. No deployment .env was copied.
- root cause: required import/session settings were supplied one at a time instead of preflighted together; the output wrapper also relied on its ambient console encoding.
- correct: inspect auth/OTP and SessionLocal initialization together; supply non-deployment dummy JWT/OTP plus sqlite:///:memory: only in the test process, set safe output encoding, and verify main/stdout/generate tests before the full suite. Retain every failed attempt; never copy deployment secrets/source evidence, weaken configuration checks or edit handler/tests to make a clean export pass.

**Separate frozen collection provenance from candidate evaluation (2026-10-12):**
- what: unchanged held-out evaluator produced no score after approved runtime/importer changes. Initial sandbox runs could not read the original audit; reviewed escalation reached artifact_hash_or_source_drift. Metadata-only comparison found6of23historical source files changed. Original labels/hashes were not edited and no DB/provider connection occurred.
- root cause: historical collection-source verification compares original byte hashes against the mutable current tree; this strict historical-mode gate is not a versioned candidate-evaluation interface. Audit read permission and provenance mismatch are distinct failures.
- correct: preserve historical metadata/labels and failed outputs; verify immutable collection evidence separately from explicitly versioned candidate code/snapshot through a reviewed implementation. Do not change original hashes, weaken guards, call gate failures scores, or claim old-snapshot reruns measure the live activated DB. Keep development research blind to held-out rows.

**Use observed PostgreSQL JSON types and existing PowerShell version in diagnostic probes (2026-10-12):**
- what: after successful isolated recovery/full comparisons, optional read-only metadata query failed because json ? is a jsonb operator; Get-Date -AsUTC was unsupported in Windows PowerShell. No writes occurred; supplemental SELECT with derivation::jsonb and DateTime.UtcNow passed.
- root cause: diagnostic syntax assumed jsonb storage and a newer shell option rather than the observed runtime types/version.
- correct: inspect column types/tool version before using version-specific operators/options; cast only within SELECT when checking json key presence and use DateTime.UtcNow for portable UTC timestamps. Check external command exit status, retain failed probes separately, and never change schema/packages/guards or relabel failures as passes.

**Isolate synthetic evaluator fixtures from discovery-time imports (2026-10-12):**
- what: focused candidate tests passed, but the first nutrition regression ran255 cases with2failures/1error because other test modules had already imported database.db; the evaluator correctly rejected the shared live-module state. Guard violations remained0. An earlier inline Python launch failed at Windows argument quoting before tests ran.
- root cause: synthetic run tests assumed a clean sys.modules state available in focused discovery, not in the whole suite; inline shell quoting was a separate launch boundary.
- correct: isolate and restore only synthetic fixture module state with patch.dict, retain an explicit preloaded-live rejection test and fresh-process source-import test, then rerun broader regression. Do not relax the real evaluator's module guard. Use a local checked runner file for Windows verification instead of repeatedly sending stripped inline quotes; preserve failed logs separately.

**Keep guard failure publication and portability boundaries explicit (2026-10-12):**
- what: final candidate review found the guard context could detect a caught blocked attempt only on exit, after a report write; a fresh-import test also depended on local untracked capture scripts/Git metadata. No real score was emitted by a caught guard violation. Added a pre-publication attempts check and a synthetic no-score regression before actual scoring; removed only private capture/Git dependencies from the import-test fixture after scoring.
- root cause: context-exit enforcement and file publication were ordered separately; a test for pinned project imports had also assumed deployment-only provenance inputs.
- correct: require no blocked attempts before publishing any score, while retaining the context-exit guard, and test caught violations leave only stopped/no-score receipts. Verify synthetic CI on a source-only export without private artifacts. Preserve scoring-time code/test bytes and provenance if a later portability-only test changes; do not rewrite the earlier report's hashes or repeatedly rescore held-out rows to relabel metadata.

**Bound discovery output and locate root documentation before reading (2026-10-12):**
- what: later status-only follow-up again exceeded a combined output budget and guessed nonexistent nutrition/data/usda_search_terms.json. Used the observed seed_usda.py proxy map and bounded result tail instead; no backend/DB mutation. Keep this as a failed inspection, not evidence that the guessed file exists.
- what: an initial combined spec/MEMORY read and recursive tmp discovery exceeded output budgets; a subsequent read guessed backend/NUTRITION_MAINTENANCE.md although the observed file is at repository root. These were read-only failures; narrower discovery and required source/plan reads then completed.
- root cause: old task/test export trees greatly enlarge recursive tmp listings, and a backend maintenance topic was mistaken for the document's filesystem location.
- correct: use scoped spec headings/tails and relevant MEMORY lessons, enumerate only top-level tmp scripts/directories before descending, exclude copied checkout/test directories, and locate documentation with rg --files before reading. Do not treat truncated output as a complete instruction-file read or invent a path from its subject.

**Verify allergen fallback independently of a healthy graph (2026-10-12):**
- what: allergy status inspection reproduced no violation for squid/octopus with shellfish floor-only unavailable, while crab is caught; all203allergen regressions and2preflight/5frontend checks passed. Frozen v2 had already shown the floor-only squid miss. No clinical/live-DB assurance or code fix is claimed.
- root cause: preference trigger coverage differs from ingredient block coverage, and successful KG-seeded tests do not establish what protection remains when resolve falls back on empty/unavailable/partial graph. A green aggregate test count is not a complete safety proof.
- correct: probe each key's empty/partial/unavailable path and generation/personalization consumers explicitly before declaring allergy complete; retain unknown composition and historical exclusions, record demonstrated misses, propose a bounded backend fix for approval, and never infer clinical safety or silently reseed/expand composition rules.

**Check caller imports before a live maintenance harness opens any target (2026-10-12):**
- what: herb backup preflight stopped first on the exact existing DB container being exited, then on the runtime calculator importing curated_aliases -> database.db (dotenv/default engine) before the explicit target session. No backup or DB write had occurred. Verified exact container/volume before ordinary start; moved caller import into a scoped blocked maintenance SessionLocal module and then backup/apply/postchecks passed.
- root cause: live lifecycle changed after preview, and a caller intended only for read-only arithmetic pulled in a legacy maintenance connection through a module-level constant import. Broad recursive tmp discovery and guessed doc paths also repeated known read-only inspection failures.
- correct: recheck actual container lifecycle/identity/mounts immediately before operations, start only the exact existing approved target when needed, and inspect every caller import chain. Keep implicit-target rejection; use an explicitly blocked unused SessionLocal only within a diagnostic harness, pass the separately verified Session directly, and record the isolation. Never fix by allowing hidden targets or rewriting runtime/backend without separate approval. Use bounded top-level discovery and observed filenames, never guessed paths.

**Read mapped table names before database inspection (2026-10-12):**

- what: final read-only fingerprint check guessed ingredient_aliases and failed with relation-not-found; models.py confirmed ingredient_nutrition_aliases, then the corrected read-only transaction passed with original fingerprints. No writes occurred.
- root cause: used a conversational dataset name as a database identifier rather than checking the mapped table.
- correct: read __tablename__ or reuse an already verified inspection query before querying DB identifiers; retain failed checks as failures and rerun the complete read-only check after correction.
- 2026-12-12 recurrence: a delegated read-only catalog count used a guessed alias table and failed. The complete check passed after reading `CatalogIngredientName.__tablename__` and rerunning against `catalog_ingredient_names`. Include the mapped-table check in delegated inspection instructions before any SQL runs.

**Bind only typed Float columns when converting SQL JSON inventories (2026-10-12):**
- what: first herb-focused run executed23tests with15errors/guard0; canonical original-state hash rejected SQLite ORM state because raw SQL JSON wrote some Float values as integers. The same distinction existed in the real PostgreSQL inventory (41 versus ORM41.0). Original artifact bytes were not changed; corrected typed conversion then passed focused and live read-only preview checks.
- root cause: row_to_json numeric spelling does not preserve the ORM column's Float representation, while Python canonical serialization distinguishes integer and float. Treating raw SQL JSON and ORM state as byte-canonical equivalents conflated receipt bytes with typed selected-state values.
- correct: validate finite non-boolean macro values and convert only known Float columns to float when constructing selected state, retaining original inventory/PDF pins unchanged. Normalize desired Float values the same way; test integer-spelled source input, raw byte preservation and preview digest read-back. Never reserialize/re-pin an already approved preview to hide a mismatch.

**Preflight each optional inspection capability separately (2026-10-12):**


- what: Docker template inspection failed on the live container's absent HostConfig.Tmpfs key after inspecting the test successfully. PDF rendering succeeded but pdftotext was unavailable; the fallback extraction then failed printing private-use Thai glyphs to a cp874 console before successful UTF-8 rerun. No PDF/container/DB source mutation occurred.
- root cause: assumed optional Docker fields and a sibling Poppler executable from other detected capabilities; did not apply the existing safe-console rule to the new extraction script.
- correct: inspect optional Docker fields separately or null-safely and verify each executable before use. Configure UTF-8/backslashreplace before printing PDF extraction, retain raw PDF bytes despite parser recovery warnings, compare partial extracts without overwriting, and cross-check complete rendered pages. Check transport/command/parsing status separately; never relabel failed probes as passes or install/normalize/delete without authority.


**Bound large instruction-file reads (2026-10-20):**
- what happened: combined full spec/MEMORY output exceeded the tool output budget during OmniRoute guidance.
- root cause: requested both large project records without a per-file output bound.
- correct behavior: read bounded current spec sections and relevant MEMORY matches separately; never treat truncated output as a complete read.


**Verify the role for Docker database probes (2026-12-09):**
- what happened: a post-UAT connection count via `docker exec ... psql` failed because PostgreSQL had no `root` role. The command did not stop the container.
- root cause: `psql` selected the container OS user when no database user was specified.
- correct behavior: use the already verified project connection configuration without printing it, use a read-only transaction, and require an explicit zero external-client count before stopping the owner-started container.
