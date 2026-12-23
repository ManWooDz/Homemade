# Homemade

Canonical language for Homemade's recipe, fridge, account and account-recovery domain. Terms here describe product meaning, not implementation details.

## Administration

**Admin Dashboard (ภาพรวมระบบ)**

The main page of Homemade's administration area, where administrators see summary figures for the service.

**Total System Accounts (บัญชีทั้งหมดในระบบ)**

All accounts that exist in the system, including administrator accounts and suspended accounts. An application awaiting registration confirmation does not count as an account.

**AI Recipes Saved to History (สูตร AI ที่บันทึกในประวัติ)**

The number of AI-generated full recipes successfully saved as [History Entries](#recipe-history-and-ratings), including recipes adapted from a base menu and full recipes generated through Custom Cooking. Each history entry contributes one to the total.

**Most Favorited Base Menus (เมนูต้นแบบที่มีคนบันทึกเป็นรายการโปรดมากที่สุด)**

Published base menus ranked by the number of accounts that currently have each menu in their favorites.

**Open Recipe Reports (รายงานปัญหาสูตรที่ยังไม่ปิด)**

Recipe reports the administration team has received or is currently reviewing. A report stops counting when the team closes it.

## Barcode Ingredient Entry

**Camera Barcode Reading**:
Obtaining a packaged product's barcode digits from the camera view. Reading the digits does not establish that product information is available to add to the fridge.
_Avoid_: Product found, completed ingredient addition, manual barcode entry

**Camera Barcode Candidate**:
A proposed barcode value from the camera that has not yet met Homemade's acceptance checks. It does not establish the packaged product's identity.
_Avoid_: Confirmed label digits, product match

**Accepted Camera Barcode**:
A camera candidate that has met Homemade's consistency checks and can be used for product lookup. Acceptance is not independent proof that the digits match the printed label.
_Avoid_: Guaranteed correct barcode, verified product identity

**Barcode Product Lookup**:
Finding product information from barcode digits to prefill an ingredient for the account holder's fridge. It can follow camera reading or manual digit entry.
_Avoid_: Camera reading, automatic stock addition

## Recipe Discovery

**Recipe Discovery Filter**:
An ingredient or recipe-detail choice used to narrow the menus shown while browsing Home or Favorites. Recorded meal and occasion tags are suggestions for serving the dish; discovery tags do not establish independently validated dietary compliance or allergy safety.
_Avoid_: Allergy validation, cooking request preference

**Applied Recipe Filters**:
The discovery choices the account holder has confirmed for the current browsing page. Choices being edited take effect only when applied; leaving the editor without applying retains the previously confirmed choices.
_Avoid_: Unconfirmed filter choices, saved cooking preferences

**Unavailable Filter Option**:
A discovery choice for which the recipes in the current list have no recorded matching details. The choice remains visible, and becomes available when matching recipe details exist.
_Avoid_: Unsupported category forever, inferred recipe property

## Custom Cooking

**Menu Option (ตัวเลือกเมนู)**

A proposed dish with a localized name, short description and main ingredients chosen from the ingredients supplied for a Custom Cooking request. The account holder chooses one option to request the full recipe for that dish.

_Avoid_ — Full recipe, History entry, catalog recipe

## Ingredient Catalog

**Selected Nutrition Source (แหล่งข้อมูลโภชนาการที่เลือก)**

The account holder’s choice of catalog nutrition or a personal nutrition label for a linked My Fridge ingredient. Choosing a source keeps any previously saved personal label available for a later switch.

_Avoid_ — Catalog link, barcode product identity

**Catalog Ingredient (วัตถุดิบกลาง)**

A shared ingredient identity maintained by an administrator. Its primary name and other names identify the same ingredient when it appears in a base recipe or is linked to a My Fridge item.

_Avoid_ — Fridge item, nutrition reference

**Reference Nutrition (โภชนาการอ้างอิง)**

Nutrient values for a food in a specified form and at a defined reference quantity. A catalog ingredient can reference these values when the food and its form match.

_Avoid_ — Ingredient name, product label, recipe nutrition total

## Recipe Adaptation

**Allowed Recipe Ingredient**:
An ingredient the user selected or a pantry ingredient explicitly permitted by the recipe policy. An ingredient whose identity cannot be established is not assumed to be an allowed ingredient.
_Avoid_: Any nutrition alias, substring match, inferred ingredient

**Adapted Recipe**:
A recipe changed from its starting recipe to use the user's available ingredients, including a change of the main ingredient. Its name must describe the ingredients actually used rather than preserve a contradictory original name.
_Avoid_: Original recipe with a fixed protein, unchanged base recipe

**Declared Recipe Ingredient**:
An ingredient explicitly included in the generated recipe's ingredient list. Every ingredient used in the cooking instructions, including permitted pantry seasonings, must be declared; pantry permission does not make that declaration implicit.
_Avoid_: Ingredient mentioned only in a step, implicit pantry addition

**Selected Fridge Ingredient**:
A specific item the account holder selects from My Fridge for a recipe. Items with the same ingredient name can represent different products.
_Avoid_: Ingredient matched by name, fridge stock amount

**Flavor Compatibility**:
The suitability of ingredients for use together in a recipe. It concerns ingredient combinations rather than a guarantee of how much a particular person will enjoy the dish.
_Avoid_: Guaranteed deliciousness, universal bad-flavor word pair

**Seasoning Added to Taste**:
A declared recipe seasoning whose quantity is intentionally unspecified so its amount can be adjusted to taste. Excluding its unknown contribution from a numeric total does not establish that the seasoning contains no nutrients.
_Avoid_: Zero-nutrition seasoning, undeclared seasoning

**Chili Paste**:
In Homemade's ingredient catalog, roasted chili paste (น้ำพริกเผา). The catalog name does not refer to every curry paste, chili sauce or other chili mixture.
_Avoid_: Any chili mixture, curry paste

**Chives**:
In Homemade's ingredient catalog, garlic chives (กุยช่าย). This catalog meaning is distinct from green onion and does not make every product called common chives equivalent.
_Avoid_: Green onion, any onion herb

## Fridge Expiry Reminders

**Recorded Expiry Date**:
The optional, approximate expiry date recorded by the account holder for an ingredient in their fridge. It is not independent evidence that the food is safe or unsafe to eat.
_Avoid_: Verified food safety deadline, guaranteed shelf life

**Near-expiry Ingredient**:
A fridge ingredient whose recorded expiry date is today or within the next three calendar days. An ingredient whose date has passed is expired by the recorded date, a separate reminder category.
_Avoid_: Automatically selected cooking ingredient, verified fresh food

**Expiry Reminder**:
A notification about a fridge ingredient approaching, reaching or passing its recorded expiry date. Its purpose is to draw attention to the recorded date, not to certify the food's condition.
_Avoid_: Food safety verdict, automatic stock consumption

**Expiry Reminder Lead Time**:
The number of calendar days before a recorded expiry date when the account holder wants to start receiving reminders. Zero starts reminders on the recorded date.
_Avoid_: Shelf life, fridge badge threshold

**Notification Preferences**:
An account holder's choices about which categories of new notifications they receive and how far in advance expiry reminders start. Existing entries retain their place in the inbox and their read status.
_Avoid_: Inbox filter, cooking preferences, read status

## Recipe Save Events

**Recipe History Save**:
The successful addition of a generated recipe to the account holder's recipe history. Successful recipe generation alone does not establish that this save occurred.
_Avoid_: Favorite save, generation success

**Favorite Recipe Save**:
The successful addition of a catalog recipe or a generated recipe to the account holder's favorites. Removing a favorite or repeating an already-completed addition is not a new save.
_Avoid_: Recipe history save, optimistic heart state

## Recipe History and Ratings

**History Entry**:
A generated recipe saved in the account holder's history. Its presence does not establish that the account holder cooked it or gave it a rating.
_Avoid_: Completed cooking session, rated recipe by default

**Shared Recipe Text**:
A copyable rendition of a generated or saved recipe containing its name, servings, ingredient list, and ordered steps.
_Avoid_: Public recipe link, whole history entry

**Recipe Rating**:
The account holder's current evaluation of one history entry, consisting of one to five stars and optional rating tag and recipe feedback. An entry with no rating is unrated.
_Avoid_: Catalog score, critic validation result

**Rating Tag**:
An optional short description chosen by the account holder to express how they liked a history entry's recipe. It is separate from the recipe's dietary tags.
_Avoid_: Dietary tag, allergy label

**Recipe Feedback**:
An optional written comment from the account holder accompanying a recipe rating. It is distinct from validation feedback used to correct generated recipes.
_Avoid_: Critic feedback, validation failure reason

## Cooking Instructions

**Cooking Technique Clip**:
A short visual demonstration of one technique used in a recipe step. The same demonstration can accompany steps in different recipes when it shows the technique each step calls for.
_Avoid_: Full recipe video, all steps in one clip

## Recipe Timing

**Estimated Total Recipe Time**:
A reviewed approximate range of elapsed time from preparing the ingredients to food ready to eat, including cooking and waiting specified by the recipe. Ingredients described as prepared foods are ready at the start; the range is an estimate, not a measured or guaranteed duration.
_Avoid_: Active cooking time, time to make every ingredient from scratch, guaranteed completion time

**AI-estimated Total Recipe Time**:
An approximate range of elapsed preparation, cooking and specified waiting time estimated by AI from a generated recipe until the food is ready to eat, with named prepared ingredients ready at the start. It is not a measured or guaranteed duration and does not imply the user review applied to base-menu estimates.
_Avoid_: Measured cooking duration, reviewed base-menu time, guaranteed completion time

## Allergen Validation

**Literal Allergen Match**:
A match to an explicitly identified allergen ingredient in the food being evaluated. Letters shared with an unrelated ingredient do not establish a match.
_Avoid_: Substring hit, floor hit

**Derived Allergen Match**:
A match to an allergen through a known constituent of an ingredient or prepared food, rather than an explicit mention of that allergen itself.
_Avoid_: KG hit, hidden-allergen guess

**Absence Claim**:
A statement that a particular allergen is absent from a particular ingredient. The statement is scoped to that ingredient and cannot override known composition or establish an exemption for other constituents.
_Avoid_: Allergen-free proof, recipe-wide exemption

## Nutrition Grounding

**Recipe Serving (หนึ่งเสิร์ฟ)**:
A portion of the finished dish intended for one person. The serving count describes how many such portions the stated recipe quantities yield.
_Avoid_: Whole recipe, batch, ingredient amount

**Per-Serving Nutrient Target**:
A desired numerical amount of a nutrient for one serving of a recipe.
_Avoid_: Whole-recipe nutrient total, ingredient amount

**Product Label Nutrition**:
Nutrient values for a specific packaged product, attributed to its packaging or manufacturer and tied to a stated reference quantity and unit.
_Avoid_: Generic ingredient nutrition, estimated product composition

**Nutrition Proxy**:
A different food whose composition is used to approximate the composition of the requested ingredient.
_Avoid_: Exact equivalent, confirmed ingredient composition

**Fully Grounded Nutrition**:
Nutrition calculated from correctly identified food records, gram quantities supported by mass units or cited ingredient-specific portions/densities, and complete source-backed macros without nutrition proxies or values imputed to fill source gaps. This describes the grounding of the calculation, not independent proof that every source value is accurate.
_Avoid_: Clinically verified nutrition, exact nutrition

**Source-backed Macro**:
A nutrient value published by the identified food-composition source, including a calculated value that the source itself publishes.
_Avoid_: Imputed macro, independently verified nutrient value

**Imputed Macro**:
A nutrient value calculated by Homemade to fill a value missing from the food-composition source. Its calculation method is part of its provenance, and the value remains an estimate.
_Avoid_: Source-backed macro, measured nutrient value

**Partially Estimated Nutrition**:
Nutrition whose calculation includes an estimate or unresolved information, including a nutrition proxy, an approximate gram conversion, or an imputed macro.
_Avoid_: Fully grounded nutrition, exact nutrition

## Password Recovery

**Password-reset OTP**:
A short-lived, six-digit one-time code used to prove control of the email address associated with an account.
_Avoid_: Reset token, email token, verification email

**Delivery Accepted**:
The email provider has accepted a password-reset message for delivery; this does not mean the message reached the recipient's inbox.
_Avoid_: Delivered, received, inbox-confirmed

**Delivery Unconfirmed**:
The system did not receive reliable confirmation that the email provider accepted a password-reset message; this does not prove that the provider rejected or failed to send it.
_Avoid_: Not sent, definitely failed, rejected

**Reset Ticket**:
A short-lived, single-use proof issued after a correct password-reset OTP is verified, authorizing one password change.
_Avoid_: OTP, access token, reset OTP

**Generic Authentication Response**:
An outward response whose status and shape do not reveal whether an account exists or whether password-reset delivery succeeded.
_Avoid_: Success confirmation, delivery confirmation

## Account Profile

**Declared Food Allergy**:
A food or allergen group that the account holder says must be avoided because of an allergy. It is distinct from a dietary preference such as eating vegan or halal food.
_Avoid_: Any dietary preference, confirmed medical diagnosis

**Dietary Preference**:
An account holder's chosen eating practice, such as vegan, vegetarian or halal. It does not itself declare a food allergy.
_Avoid_: Food allergy, validated dietary compliance

**Saved Cooking Preferences**:
The account holder's usual cooking choices recorded during onboarding or in their profile, including declared food allergies, dietary preferences and available equipment. They provide initial choices for a new recipe request.
_Avoid_: Choices for one meal, automatic changes from recipe requests

**Recipe Request Preferences**:
The cooking choices for one request to create a recipe, initially filled from saved cooking preferences where applicable and editable for that request. Changing them does not change the account holder's saved cooking preferences.
_Avoid_: Profile update, permanent preference change

**Unclassified Custom Restriction**:
A previously saved custom restriction whose meaning has not been identified by the account holder as a food allergy or a dietary preference. It must be classified before being used to request a recipe.
_Avoid_: Assumed allergy, assumed dietary preference, discarded unknown text

**No Declared Food Allergies**:
The account holder's explicit choice that they have no food allergies to declare. This choice can coexist with dietary preferences such as vegan or halal eating.
_Avoid_: No dietary restrictions, unanswered allergy question

**Application Language**:
The account holder's chosen Thai or English language for Homemade's interface, including controls and application messages. It does not change the original language of recipes, catalog content or text entered by the user.
_Avoid_: Recipe language, automatic recipe translation

**Profile Picture**:
An image uploaded by the account holder to represent their account in Homemade. It belongs to the account rather than a particular browser or device.
_Avoid_: Ingredient image, device-only avatar

**Display Name**:
The name an account holder chooses to see on their Homemade profile. Different account holders may use the same name; it is separate from their login email and need not be a legal name.
_Avoid_: Login username, unique account name, legal name
