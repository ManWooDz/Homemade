import test from "node:test";
import assert from "node:assert/strict";
import { getCookingTechniqueClip, hasCookedPorkTransferClip } from "../src/utils/cookingTechniqueClip.js";

test("the clip follows the reviewed Thai and English transfer instructions", () => {
    for (const step of ["3. ตักหมูสับขึ้นพักไว้", "ตักหมูสับที่ต้มสุกแล้วขึ้นพักไว้", "Scoop out the cooked minced pork and set it aside."]) {
        assert.equal(hasCookedPorkTransferClip(step), true, step);
    }
    for (const step of ["ไม่ต้องตักหมูสับขึ้นพักไว้", "ตักเต้าหู้ขึ้นพักไว้", "ตักหมูสับขึ้นพักไว้ แล้วเททิ้ง", "Scoop out the raw minced pork and set it aside."]) {
        assert.equal(hasCookedPorkTransferClip(step), false, step);
    }
});

test("reviewed recipe steps select the same clip across recipes and languages", () => {
    for (const [step, clip] of [
        ["4. ตีไข่ให้เข้ากัน เป็นเวลา 1 นาที", "beat-egg"],
        ["Whisk the eggs until combined.", "beat-egg"],
        ["คลุกเคล้าผักปวยเล้ง และ แตงกวา และ พริกหวาน และ หอมหัวใหญ่แดงให้เข้ากัน", "toss-vegetables"],
        ["คลุกเคล้ากะหล่ำปลีม่วง และ แครอท และ ถั่วแระญี่ปุ่น และ พริกหวานเหลือง และ มะเขือเทศเชอร์รี และ น้ำสลัดงา และ พริกไทยดำให้เข้ากัน", "toss-vegetables"],
        ["คลุกเคล้าแตงกวา และ มะเขือเทศเชอร์รี และ หอมหัวใหญ่แดง และ มะกอกคาลามาตาให้เข้ากัน", "toss-vegetables"],
        ["Toss greens and veggies together.", "toss-vegetables"],
        ["หั่นอะโวคาโด และ มะเขือเทศเชอร์รี", "cut-vegetables"],
        ["หั่นอะโวคาโดและมะเขือเทศเชอร์รี", "cut-vegetables"],
        ["คลุกเคล้าผักปวยเล้ง แตงกวา และพริกหวานให้เข้ากัน", "toss-vegetables"],
        ["หั่นแตงกวา และ พริกหวาน และ หอมหัวใหญ่แดง", "cut-vegetables"],
        ["Chop cucumber, tomatoes, and red onion.", "cut-vegetables"],
        ["Cut the cucumber into bite-sized pieces.", "cut-vegetables"],
        ["ผัดถั่วงอก และ กุยช่ายในกระทะเดิมให้สุกทั่วถึง เป็นเวลา 2 นาที", "stir-turn-vegetables"],
        ["ผัดพริกหวาน และ แครอทในกระทะเดิมด้วยน้ำมันพืชให้สุกทั่วถึง ที่อุณหภูมิ 160 องศาเซลเซียส", "stir-turn-vegetables"],
        ["Stir-fry the bell pepper and carrots in a wok.", "stir-turn-vegetables"],
        ["ตักหมูสับขึ้นพักไว้", "pork-tofu-pilot"],
    ]) {
        assert.equal(getCookingTechniqueClip(step), clip, step);
    }
});

test("ambiguous or different techniques remain text-only", () => {
    for (const step of [
        "ไม่ต้องตีไข่", "ตีไข่ขาวให้เข้ากัน", "ตีไข่ให้เข้ากันจนขึ้นฟู", "ตีไข่ให้เข้ากัน แล้วทอด",
        "คลุกเคล้ามะขามเปียกบด และ น้ำปลา และ น้ำตาลปาล์มให้เข้ากัน เป็นเวลา 2 นาที",
        "คลุกเคล้าเคล และ น้ำมันมะกอกให้เข้ากัน เป็นเวลา 2 นาที",
        "คลุกเคล้าผักปวยเล้ง และ แตงกวาให้เข้ากัน โดยไม่ใส่พริกหวาน",
        "หั่นแตงกวาเป็นเต๋า", "หั่นแตงกวาเป็นชิ้นบาง", "ซอยหอมหัวใหญ่แดง", "หั่นมะเขือเทศครึ่งลูก",
        "หั่นแตงกวา\nแล้วต้ม", "Slice the cucumber thinly.", "Chop cucumber and stir it in.",
        "ผัดกุ้ง และ เต้าหู้ในกระทะเดิมให้สุกทั่วถึง เป็นเวลา 3 นาที",
        "ผัดกระเทียม และ พริกขี้หนูในกระทะเดิมให้สุกทั่วถึง",
        "ผัดหมูสับในกระทะเดิมให้สุกทั่วถึง", "ผัดน้ำผัก", "Stir-fry the noodles and sauce.",
        "นำผักที่ผัดออกจากกระทะ", "ไม่ต้องตักหมูสับขึ้นพักไว้", "", null,
    ]) {
        assert.equal(getCookingTechniqueClip(step), null, String(step));
    }
});
