# Homemade — AI Recipe Generator

ระบบสร้างและดัดแปลงสูตรอาหารจากวัตถุดิบในตู้เย็น สำหรับโครงงาน capstone โดยเน้นบริบทอาหารไทย การตรวจการแพ้อาหาร และข้อมูลโภชนาการที่ตรวจสอบที่มาได้

อัปเดตจากโค้ดและชุดข้อมูลวันที่ **23 ธันวาคม 2026** เริ่มบนเครื่องใหม่ได้สองแบบ คือฐานทดสอบที่สร้างจาก Git หรือฐานสำหรับสาธิตที่ติดตั้งวัตถุดิบกลางและเมนูเผยแพร่ครบ 95 รายการ

## ความสามารถปัจจุบัน

ความสามารถต่อไปนี้มีโค้ดบน `main` ที่เผยแพร่แล้ว:

- **ตู้เย็น:** เพิ่ม ดู แก้ไข และลบวัตถุดิบ ระบุปริมาณ หน่วย และวันหมดอายุได้ พร้อมเรียงและแสดงสถานะใกล้หมดอายุ การส่งให้ AI ใช้รายการชนิดวัตถุดิบ
- **บาร์โค้ด:** อ่านผ่านกล้องหรือกรอกเลข 8–14 หลัก ค้น Open Food Facts แล้วเติมข้อมูลในฟอร์มที่แก้ไขได้ ผู้ใช้ต้องกดบันทึกเอง และเพิ่มด้วยมือได้เมื่อค้นไม่พบ
- **สูตรอาหาร:** เลือกเมนูตั้งต้นหรือสร้างสูตรใหม่ด้วย Gemini พร้อมจำนวนที่เสิร์ฟ วัตถุดิบและขั้นตอน เมนูตั้งต้นแสดงช่วงเวลารวมโดยประมาณตามขั้นตอนของสูตร
- **ตรวจสูตรและลองแก้:** ตรวจรูปแบบผลลัพธ์ก่อนเข้า validation 6 ขั้น ส่งเหตุผลแรกที่ไม่ผ่านกลับไปให้ AI โดยสร้างได้สูงสุด **3 ครั้งรวมครั้งแรก**
- **การแพ้อาหาร:** ใช้กฎพื้นฐานร่วมกับ Knowledge Graph ใน PostgreSQL รองรับนโยบายสารก่อภูมิแพ้ 10 กลุ่ม แยกการพบโดยตรง/ส่วนประกอบที่เกี่ยวข้อง ขอคำชี้แจงเมื่อข้อมูลกำกวม และปฏิเสธคำขอที่ระบุการแพ้เมื่อกราฟที่ต้องใช้ไม่พร้อม
- **Nutrition Engine:** แยกผลคำนวณจากวัตถุดิบ/ปริมาณและข้อมูล INMU/USDA ออกจากค่าประมาณของ AI พร้อมสถานะความครบถ้วนของข้อมูล
- **บัญชีและโปรไฟล์:** สมัคร/เข้าสู่ระบบด้วย JWT ใน HttpOnly cookies, refresh/logout, รีเซ็ตรหัสผ่านด้วย email OTP, บันทึก preferences ชื่อ รูปโปรไฟล์ที่ครอปได้ และภาษาไทย/อังกฤษ
- **ประวัติและความชอบ:** เก็บสูตรที่สร้างสำเร็จ รายการโปรดของเมนูตั้งต้นและสูตรที่สร้าง คะแนน/แท็ก/ข้อความ feedback และดึงประวัติที่มีคะแนนมาเป็นบริบทของคำขอใหม่ผ่าน embeddings + pgvector เป็น personalization ใน prompt ไม่ใช่การฝึกโมเดลรายผู้ใช้
- หน้า `/admin` แสดงภาพรวมและเข้าไปจัดการบัญชี วัตถุดิบกลาง เมนูต้นแบบ รายงานสูตร และบทความอาหารได้ เปิดสิทธิ์ให้บัญชีท้องถิ่นที่ทีมเลือกผ่าน `ADMIN_USER_IDS` ตาม [สัญญาข้อมูลบัญชีแอดมิน](docs/data-contracts/admin-accounts.md)
- ผู้ใช้ดูการแจ้งเตือนวัตถุดิบใกล้หมดอายุและเหตุการณ์สูตรในแอปได้ตามการตั้งค่าบัญชี

## ขอบเขต validation และข้อจำกัด

หลังตรวจโครงสร้าง JSON ลำดับจริงใน `backend/main.py` คือ:

| ลำดับ | Check | ขอบเขตปัจจุบัน |
| --- | --- | --- |
| 1 | Ingredient | ตรวจวัตถุดิบกับรายการที่ผู้ใช้มีและเครื่องปรุงที่อนุญาต ยังมีข้อจำกัดด้านภาษาไทย/ชื่อผสม |
| 2 | Allergy | ตรวจรายการวัตถุดิบของสูตรด้วย matcher ร่วมกับ floor + KG |
| 3 | Flavor | กฎคู่รสชาติที่กำหนดไว้บางคู่ |
| 4 | Logic | กฎขั้นตอนบางกรณีและข้อความสรุปสต็อกที่ห้ามใช้ |
| 5 | Nutrition sanity | เงื่อนไขตัวเลขเบื้องต้น ร่วมกับการตรวจรูปแบบผลลัพธ์ |
| 6 | Core ingredient | กฎวัตถุดิบหลักบางกรณี |

ระบบหยุดที่เหตุผลแรกที่ไม่ผ่านในแต่ละครั้ง **Nutrition Engine ทำงานหลังสูตรผ่าน validation และอยู่นอก retry loop** ไม่ใช่ check ลำดับที่ 5

กฎเหล่านี้ยังไม่ใช่การยืนยันความปลอดภัยในการปรุง รสชาติ ความถูกต้องทางคลินิก หรือการตรวจสารก่อภูมิแพ้ทุกข้อความในขั้นตอนทำอาหาร ข้อมูลชื่อวัตถุดิบ แหล่งโภชนาการ ปริมาณต่อหน่วย และ proxy ยังมีช่องว่าง; ค่าที่คำนวณได้ไม่ได้แปลว่ามีหลักฐานแหล่งข้อมูลครบ และยังไม่มีการปรับการสูญเสียสารอาหารจากการปรุง/การดูดซับน้ำมัน

งาน Local LLM/finetune เป็นส่วนทดลองแยกจาก API สร้างสูตรที่ใช้งานอยู่ โค้ดและ dependency ของ YOLO เป็นส่วนที่เก็บไว้จากการทดลองเดิม

## Tech stack

| ส่วน | เทคโนโลยีในโปรเจกต์ |
| --- | --- |
| Frontend | React 19, Vite 7, Tailwind CSS 4, React Router 7, Framer Motion, Lucide/React Icons |
| กล้องและรูปโปรไฟล์ | `@yudiel/react-qr-scanner`, `react-easy-crop` |
| Backend | FastAPI, SQLAlchemy 2, Alembic, psycopg |
| Database | PostgreSQL 16 + pgvector; Docker Compose รันเฉพาะฐานข้อมูล |
| Recipe generation | Google Gen AI SDK (`google-genai`), model ใน source: `gemini-3.1-flash-lite-preview` |
| History embeddings | `gemini-embedding-001`, 768 dimensions |
| Authentication | bcrypt + PyJWT, HttpOnly cookies, OTP/reset ticket |
| ข้อมูลภายนอก | Open Food Facts, INMU/USDA; Pexels สำหรับค้นรูปเมื่อกำหนด key |

SQLite ใช้กับ test fixtures และมีสคริปต์เก่าที่ deprecated; runtime หลักย้ายเป็น PostgreSQL แล้ว ชื่อ model ข้างต้นคือค่าที่โค้ดกำหนด ไม่ใช่การยืนยันว่า provider พร้อมให้บริการ ณ เวลารัน

## ตั้งค่า local development

ตัวอย่างใช้ **PowerShell บน Windows** ต้องมี Git, Python พร้อม `venv` (ซ้อมด้วย 3.12), Node.js ที่ Vite 7 รองรับ (`20.19+` ในสาย 20 หรือ `22.12+` ขึ้นไป), npm และ Docker Desktop ที่กำลังทำงาน

```powershell
git clone https://github.com/ManWooDz/Homemade.git
cd Homemade
```

### 1. Backend environment

จาก root โปรเจกต์:

```powershell
cd backend
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r requirements.txt
```

สร้าง `backend/.env` บนเครื่องใหม่ ใช้ `python -c "import secrets; print(secrets.token_hex(32))"` สองครั้งเพื่อได้ secret แยกกันสำหรับ JWT และ OTP ใส่คีย์ Gemini ของเครื่องนี้เมื่อต้องการสร้างสูตรด้วย AI

```dotenv
DATABASE_URL=postgresql+psycopg://homemade:homemade_dev_only@localhost:5432/homemade
GEMINI_API_KEY=
JWT_SECRET_KEY=replace_with_a_random_secret_at_least_32_bytes
OTP_HMAC_SECRET=replace_with_another_random_secret_at_least_32_bytes
EMAIL_BACKEND=console
COOKIE_SECURE=false
PERSONALIZATION_ENABLED=0
```

`homemade_dev_only` เป็นรหัสผ่านของ Compose สำหรับ local development ห้าม commit `.env` หรือใช้ secret ตัวอย่างเป็นค่าจริง `EMAIL_BACKEND=console` เขียน OTP ลง log ของ backend เพื่อสมัครบัญชีบนเครื่องทดสอบ หากใช้ HTTPS ให้ตั้ง cookie policy ให้เหมาะกับ deployment

หากต้องส่ง OTP จริง ให้เปลี่ยนเป็น `EMAIL_BACKEND=smtp` และเพิ่ม:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your_sender_account
SMTP_PASSWORD=your_app_password
SMTP_FROM=HomeMade OTP <your_sender_account>
```

backend ตรวจ config อีเมลตอน startup และ SMTP ใช้ STARTTLS สำหรับ Gmail ใช้ App Password; มี wizard `scripts/setup-gmail-smtp.sh` ให้รันผ่าน Git Bash จาก root โดยไม่ส่งอีเมลทดสอบ

ตัวเลือกเพิ่มเติม:

- `PEXELS_API_KEY`: สำหรับค้นรูปจาก Pexels
- `USDA_API_KEY`: สำหรับงาน import USDA ที่ผู้ดูแลเลือกทำแยก ไม่จำเป็นต่อการเปิด API ด้วยฐานข้อมูลที่เตรียมไว้แล้ว
- `PERSONALIZATION_ENABLED=1`: เปิด personalization เมื่อตั้งคีย์ Gemini แล้ว
- `LOCAL_LLM_BASE_URL` / `LOCAL_LLM_MODEL`: สำหรับ `LocalLLMGenerator` ในงานทดลอง ไม่ได้สลับ model ของ API ปัจจุบันโดยอัตโนมัติ

### 2. เตรียม PostgreSQL บนเครื่องใหม่

เปิดอีก terminal ที่ **root โปรเจกต์**:

```powershell
docker compose up -d --wait db
```

ใน terminal ที่อยู่ใน `backend/` และสร้าง `.env` แล้ว รัน migration และตรวจ revision ปัจจุบัน

```powershell
.\venv\Scripts\python.exe -m alembic upgrade head
.\venv\Scripts\python.exe -m alembic current
```

ชุดข้อมูลด้านล่างใช้ revision `fd824c6f719a` หากเครื่องปลายทางมีฐานใช้งานอยู่แล้ว ให้สำรองและตรวจ migration ก่อนใช้ `upgrade head` และข้ามขั้นตอนเติมข้อมูลสำหรับฐานว่างทั้งสองแบบ

#### แบบ A — ฐานทดสอบจาก Git

รันจาก `backend/` เพื่อสร้างเมนูตัวอย่าง 9 รายการ เหมาะกับการเปิดหน้าเว็บและพัฒนาโดยยังไม่มีชุดข้อมูลส่วนตัว ข้อมูลโภชนาการที่คำนวณไม่ได้จะใช้ค่าตัวอย่างของ seed ส่วนวัตถุดิบกลางยังว่าง

```powershell
.\venv\Scripts\python.exe -m database.seed_postgres
```

#### แบบ B — ฐานสาธิตพร้อมวัตถุดิบกลางและเมนูเผยแพร่ 95 รายการ

ใช้ PostgreSQL ที่เพิ่ง migrate และยังว่าง ข้าม seed ในแบบ A รับไฟล์สองชุดผ่านช่องทางส่วนตัว แล้ววางใต้ `catalog/private/` โดยคงชื่อไฟล์เดิม หากได้รับเป็น ZIP ให้แตกไฟล์ JSON ทั้งสองลงในโฟลเดอร์นี้

- `nutrition-2026-12-20.4.json` ติดตั้งวัตถุดิบกลาง 299 ชนิด ข้อมูลโภชนาการอ้างอิง 1,251 ระเบียน และเมนูเริ่มต้น 9 รายการ
- `published-menus-2026-12-21.json` เติมเมนูเผยแพร่อีก 86 รายการ รวมเป็น 95 รายการ

จาก root เปิดใช้ venv ด้วย `.\backend\venv\Scripts\Activate.ps1` ตั้ง `CATALOG_DATABASE_URL` ให้ชี้ไปยังฐานใหม่เดียวกับ `DATABASE_URL` และให้ `JWT_SECRET_KEY` ใน process ใช้ค่าที่ตั้งสำหรับ backend เครื่องนี้ ทำ `preview → apply → verify` ของวัตถุดิบกลางก่อน แล้วทำชุดเมนูเพิ่ม เมื่อติดตั้งครบ `catalog/published_menu_release.py verify` ควรรายงาน `public_menus: 95` ดูคำสั่งและการยืนยันแผนต่อฐานใน [คู่มือติดตั้งข้อมูล](catalog/RELEASE.md)

ชุดนี้ใช้เฉพาะข้อมูลอ้างอิงและเมนูเผยแพร่ตามรุ่น บัญชี ตู้เย็น ประวัติผู้ใช้ ร่างเมนูและข้อมูลบทความให้เริ่มใหม่บนเครื่องปลายทาง เก็บไฟล์ JSON นอก Git ตาม [บันทึกแหล่งข้อมูลและการใช้ซ้ำ](backend/nutrition/data/NOTICE.md)

#### เติมกราฟสารก่อภูมิแพ้ในฐานใหม่ทั้งสองแบบ

```powershell
.\venv\Scripts\python.exe -m database.seed_allergen_graph
```

รันจาก `backend/` หลังเติมข้อมูลเมนู กราฟที่ยังไม่พร้อมอาจทำให้คำขอสร้างสูตรที่ระบุการแพ้ถูกปฏิเสธ ข้อมูลเก็บใน named volume `pgdata` ของ Compose การ clone Git ไปเครื่องใหม่จะสร้าง volume ใหม่บนเครื่องนั้น

### 3. รัน API และ frontend

จาก `backend/`:

```powershell
.\venv\Scripts\python.exe -m uvicorn main:app --reload
```

API: [http://127.0.0.1:8000](http://127.0.0.1:8000) · Swagger: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

ต้องรัน API จาก `backend/` เนื่องจาก static images ใช้ path ที่สัมพันธ์กับ working directory

อีก terminal จาก root:

```powershell
cd frontend
npm ci
npm run dev
```

เปิด [http://localhost:5173](http://localhost:5173) ตาม URL ที่ Vite แสดง `frontend/vite.config.js` ส่ง `/api` ไป `http://127.0.0.1:8000` ผ่าน [Vite proxy](https://vite.dev/config/server-options.html#server-proxy) หาก port 5173 ถูกใช้อยู่ ให้จัดการ port ให้ตรงกับ origin ที่ backend อนุญาต

ตรวจว่า API อ่านฐานได้ แล้วเปิด Home เพื่อตรวจเมนู จาก PowerShell ให้รัน

```powershell
$recipes = Invoke-RestMethod http://127.0.0.1:8000/api/recipes
$recipes.status
@($recipes.data).Count
```

ผลสำหรับฐานใหม่คือ `success` และ 9 เมนูในแบบ A หรือ 95 เมนูในแบบ B สมัครบัญชีใหม่และอ่าน OTP จาก log ของ backend เมื่อใช้ `EMAIL_BACKEND=console`

`docker compose up` ไม่ได้เปิด API/frontend ให้ และ `npm run build` สร้าง frontend assets เท่านั้น การ deploy ต้องจัดการการเสิร์ฟ assets, API routing, HTTPS/cookies และ secrets เพิ่มเติม

## ตรวจสอบก่อนส่งงาน

Frontend จาก `frontend/`:

```powershell
node --test test/*.test.js
npm run build
npm run lint
```

Backend จาก `backend/` โดยใช้ environment ที่ติดตั้ง dependencies และตั้งค่าไว้แล้ว:

```powershell
python tests/run_offline.py
# หรือเลือกเฉพาะกลุ่ม
python tests/run_offline.py 'test_nutrition_*.py'
```

offline runner ใช้ fixtures โดยปิด network/provider และ persistent DB จึงไม่ใช่ผลทดสอบ PostgreSQL, Gemini, SMTP หรือกล้องจริง การตรวจหลักฐาน nutrition ส่วนตัวแยกจาก default suite และอาจต้องใช้ bundle ที่ไม่ได้เผยแพร่

มีประวัติ frontend suite ล้มใน assertions ของ CookingPage และ Fridge และมี bundle-size warning ผลรันล่าสุดของแต่ละงานอยู่ใน [spec.md](spec.md)

## โครงสร้างที่ใช้จริง

```text
homemade/
├── backend/
│   ├── main.py                 # API, generation orchestration และ validation
│   ├── database/               # connection, ORM models, seeds และ backfill
│   ├── alembic/                # PostgreSQL schema migrations
│   ├── allergen_kg/            # floor, graph resolution และ matcher
│   ├── nutrition/              # parser, lookup, calculation และ maintenance
│   ├── personalization/        # retrieval และ prompt context
│   ├── generators/             # generator adapters สำหรับงานทดลอง
│   ├── eval/                   # evaluation tools และ fixtures
│   ├── finetune/               # งานทดลองเตรียมข้อมูล/โมเดล
│   ├── images/                 # static ingredient/menu images
│   └── tests/                  # unittest และ offline runner
├── frontend/
│   ├── src/components/         # shared UI
│   ├── src/pages/              # application screens
│   ├── src/context/            # authentication และ locale
│   ├── src/utils/              # validation, payloads และ translations
│   ├── test/                   # Node test runner
│   └── vite.config.js          # React/Tailwind plugins และ API proxy
├── docker-compose.yml          # PostgreSQL 16 + pgvector
├── NUTRITION_MAINTENANCE.md     # ขอบเขต tests/imports/reviewed evidence
├── GLOSSARY.md                 # คำศัพท์และความหมายในโปรเจกต์
└── spec.md                     # สถานะและการตัดสินใจของโครงการ
```

## เอกสารและการทำงานร่วมกัน

- [spec.md](spec.md): สถานะล่าสุด การตัดสินใจ งานต่อ และ data contracts; อ่านรายการใหม่ก่อนบันทึกประวัติเก่า
- [GLOSSARY.md](GLOSSARY.md): ความหมายของคำที่ใช้ร่วมกัน
- [MEMORY.md](MEMORY.md): ข้อผิดพลาดที่ต้องไม่ทำซ้ำ
- [AGENTS.md](AGENTS.md): ข้อกำหนดการแก้ไขโปรเจกต์ รวมถึงการยืนยันแผนก่อนแก้ backend และขออนุญาตก่อนติดตั้ง package
- `docs/` และ `tmp/` เป็น local-only ตาม `.gitignore` จึงอาจไม่มีใน fresh clone รวมถึงหลักฐาน/แผนงานที่ spec อ้างถึง ข้อเสนอใน `docs/project-proposal.md` เป็นร่างเก่า ไม่ใช่ข้อกำหนดล่าสุดทั้งหมด

ขอบเขต contribution ที่ต้องประเมินทางวิชาการคือ nutrition engine, allergen validation และ critic-feedback loop ส่วน UI/auth/barcode และความสะดวกในการใช้งานเป็น product envelope การมี code path หรือผ่าน regression tests ยังไม่ใช่หลักฐานความแม่นยำหรือผลการทดลองกับผู้ใช้
