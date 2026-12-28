# Round 3 feature implementation

## Added features
1. Multimodal file intake: PDF, DOCX, TXT/MD, image and audio upload. Gemini processes supported media; DOCX/text extraction is local. 15 MB upload limit. Evidence still requires human verification.
2. Multilingual localization: detects source language, returns original-language requirements, builder-language brief and client-language clarification questions.
3. Scope negotiation copilot: accepts project context and user question; responds with scope/timeline/budget considerations and suggested client wording.

## Edited folders/files
- `backend/app/api/routes/round3.py` (new)
- `backend/app/main.py` (router registration)
- `backend/requirements.txt` (multipart and DOCX dependencies)
- `frontend/index.html` (Round 3 UI controls)
- `frontend/round3-features.js` (new interactions)

## API routes
- `POST /api/v1/intake/extract` multipart field `file`
- `POST /api/v1/localize` JSON: `text`, `builder_language`, optional `client_language`
- `POST /api/v1/negotiation/chat` JSON: `project_context`, `message`, `response_language`

## Before production
- Set `GEMINI_API_KEY` on the backend host; never in frontend code.
- Ensure the backend API base URL is configured in BriefReady's API status dialog.
- If `API_ACCESS_TOKEN` is enabled, configure the same API key in the frontend API settings.
- Test uploads with non-sensitive sample files; review extracted quotes manually.
- Large PDF/audio handling depends on Gemini model and provider limits. This MVP sends files inline, limited to 15 MB.
- The negotiation copilot uses current visible intake/findings/brief text as context; it does not yet persist chat history.
