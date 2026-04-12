Mobile Lawyer App Plan

1. Goal
- Build a mobile lawyer workflow to import court cases, create and manage cases, scan documents into PDF, save documents with formatted titles, and extract text from documents using OCR.

2. Existing Codebase Context
- Mobile app located at `LaweyrewithMobile/` using Expo Router and React Native.
- Backend routes already exist in `Laweyrewith/server/routes/mobile.ts` and `Laweyrewith/server/routes/mahakim.ts`.
- Existing scanner flow spans `app/(app)/scanner.tsx`, `app/(app)/review.tsx`, `app/(app)/case-detail.tsx`, and `app/(app)/index.tsx`.
- Backend OCR and PDF text extraction already supported by server APIs and `pdfExtractor.ts`.

3. Key Features to Implement
- Add a mobile action to import a case from the court portal or create a new case manually.
- Display the lawyers cases in the mobile dashboard and allow tapping into case details.
- Enable scanning images from the camera/gallery and converting them into a PDF document.
- Save scanned documents under the selected case with a formatted title and document metadata.
- Extract searchable text from uploaded PDFs via OCR so documents can be indexed or displayed.

4. Implementation Tasks
- Mobile UI:
  - Add a new import button in `case-detail.tsx` or dashboard to trigger court portal import.
  - Create a simple import flow that calls the backend Mahakim import preview or sync route.
  - Ensure case creation and selection is cleanly handled before scanning/upload.
- Scanner Review:
  - Keep the existing scan review workflow and ensure it passes `caseId`, `title`, and `documentType` during upload.
  - Format the saved PDF title with a lawyer-friendly naming pattern.
- Backend Integration:
  - Use existing mobile endpoints `/api/mobile/process-scan`, `/api/mobile/ocr`, `/api/mobile/upload-document`.
  - Add or extend endpoint(s) that import court case data from `mahakim.ts` for mobile use.
  - Ensure uploaded documents are linked to the right case and saved with OCR text.

5. Validation and Testing
- Verify new import button loads case or court portal data correctly.
- Confirm scanning generates a PDF preview and uploads successfully.
- Validate document title formatting and case association in the backend.
- Confirm OCR returns extracted text for uploaded PDFs.

6. Next Step
- Refine the exact mobile UI flow and backend route names, then implement one new import + scan upload path end-to-end.