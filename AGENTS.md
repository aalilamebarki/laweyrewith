# AGENTS.md — قواعد إلزامية لأي وكيل ذكاء اصطناعي يعمل على هذا المشروع
# Mandatory rules for ANY AI agent working on this repository

> This file is read automatically by Claude Code (via `CLAUDE.md`), Codex, Cursor, Gemini CLI,
> GitHub Copilot and most coding agents. If your tool does not read it automatically, read it first.

## القاعدة 1 — اقرأ ذاكرة المشروع قبل أي عمل / Read the project memory first

قبل أي تعديل أو جواب عن المشروع، اقرأ بالترتيب:

1. `project-memory/README.md` — الفهرس وطريقة التحديث
2. `project-memory/01-project-overview.md` — ما هو المشروع وكيف بُني
3. `project-memory/02-infrastructure-and-deployment.md` — السيرفر والنشر وقاعدة البيانات
4. `project-memory/03-decisions.md` — القرارات المتخذة ولماذا (لا تنقضها دون سبب وموافقة المالك)
5. `project-memory/04-status-and-todo.md` — الحالة الحالية، ما هو معلّق، المشاكل المعروفة
6. `project-memory/CHANGELOG.md` — سجل كل ما تغيّر، الأحدث أولاً

ثم القواعد البرمجية التفصيلية الموجودة مسبقاً: `GUIDELINES.md` (الترجمة، RTL، الأرقام) و`ARCHITECTURE.md` (المكونات المشتركة).

## القاعدة 2 — سجّل كل تغيير / Record every change (MANDATORY)

بعد أي تغيير (كود، إعداد، نشر، قرار، اكتشاف مهم)، وفي نفس الـ commit:

- أضف مدخلاً في أعلى `project-memory/CHANGELOG.md` بالصيغة المحددة هناك.
- إن تغيّر شيء دائم (بنية، سيرفر، قاعدة بيانات، طريقة نشر) حدّث الملف المعني في `project-memory/`.
- إن اتُّخذ قرار، أضفه إلى `03-decisions.md` مع السبب.
- حدّث `04-status-and-todo.md`: أزل ما أُنجز وأضف ما بقي.

عمل غير مسجّل = عمل غير منجز. A change that is not recorded is not done.

## القاعدة 3 — الأسرار / Secrets

- لا تكتب أبداً أي كلمة مرور أو مفتاح API أو توكن في أي ملف داخل المستودع (المستودع **عام / public**).
- الأسرار مكانها: ملف `Laweyrewith/.env` على السيرفر فقط، أو GitHub Actions Secrets.
- في ملفات الذاكرة اذكر **اسم** المتغير فقط، لا قيمته.

## القاعدة 4 — التواصل مع المالك / Talking to the owner

- المالك يعمل من الهاتف ويتواصل بالعربية، بلغة بسيطة. أجب بالعربية.
- لا يستطيع تشغيل أوامر على السيرفر بسهولة: كل شيء يجب أن يمر عبر GitHub (دمج + زر Run workflow).
- لا يُنشر شيء على السيرفر إلا بضغطه على **Run workflow** (هذا هو التأكيد الذي طلبه، لتخفيف الضغط على السيرفر).
