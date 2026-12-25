# Open Book: learn RAG by playing

Seven short levels that walk through retrieval-augmented generation using one small document, a fictional café's staff handbook.

1. **Closed book**: the model guesses about a document it never saw
2. **Cut the book**: five chunking methods you can run (fixed size with overlap, sentence, recursive, by section, semantic) and four more explained (parent-child, contextual, late, LLM-based). Hover for a short summary of each. Semantic compares word counts here, where real systems compare embeddings
3. **Map the meaning**: embeddings drawn on a 2D map, the vector math step by step for one-hot, bag of words, TF-IDF or your connected model, and common interview questions
4. **Find the page**: cosine similarity, then reranking (hybrid RRF, MMR, or a connected LLM), then top-k. Other retrieval and reranking methods are explained on hover
5. **Build the prompt**: rules + retrieved chunks + question, and token cost
6. **Answer with sources**: grounded answers with citations, plus a trick question
7. **Your own book**: the full pipeline on any PDF or text file you upload, then a plain-words replay of each step with your document's real numbers

The question picked in level 1 stays with the learner through level 6. It's shown on each level and can be changed at any point.

A wrong pick in level 2 or 4 opens a small card with **Try again** and **Understand better**. In level 4 it checks the handbook's real answer, so it also says when the learner was right and search was wrong.

A moment after the answer that clears level 6, a popup offers a summary (**See** or **Maybe later**): what each step taught, what the learner did there, and what to revisit. **See what you learned** on level 6 opens it again.

## Run it

Open `index.html` in a browser. There's no build step and no server. You need an internet connection only for the fonts, for API calls, and the first time you open a PDF.

## Your own documents

Level 7 takes a PDF or text file (pick it, drop it, or paste the text).

- Limits: 5 MB per file, 100 PDF pages, 400,000 characters, 400 chunks. They live in `js/documents.js` (`LIMITS`) and `js/app.js` (`MAX_BOSS_CHUNKS`).
- The file is read in the browser. If a key is on, its text is sent to that service: every chunk for embeddings, and the retrieved chunks for the answer.
- PDFs are read with [PDF.js](https://mozilla.github.io/pdf.js/), downloaded from a CDN the first time you open one. The version is pinned and its hash is checked, because API keys live on the same page.
- Scanned PDFs have no text to read, so they are refused with a message. There is no OCR.

## Bring your own key

Click **Add your key** and choose OpenAI, Anthropic, or Gemini. Then **Check key** to load your models, and pick one.

For anything else, choose **Other**. It works with any service that speaks the OpenAI API format (`/chat/completions`), which includes most hosts of open models:

1. Pick a service (OpenRouter, Groq, Together AI, Hugging Face, Mistral, DeepSeek, Ollama, LM Studio), or **Custom address** and type its base URL. It often ends in `/v1`.
2. Paste the key. Local servers don't need one.
3. Type a model name, or click **Load models** for suggestions.
4. Optionally name an embedding model from the same service. Without one, search uses local word-count vectors.

**Use this connection** sends one tiny request to each model you named, and saves only if they work.

- The browser calls the provider directly. No server sits in between.
- By default the key is kept in `sessionStorage` and is gone when you close the tab. **Remember on this device** stores it in `localStorage` instead.
- With the built-in providers, search uses their embeddings: `text-embedding-3-small` for OpenAI, `gemini-embedding-001` for Gemini. Anthropic has no embeddings API, so search keeps using local word-count vectors with Anthropic.
- The service must allow calls from web pages (CORS). Some don't, such as NVIDIA's hosted API when checked in December 2026.
- Keys are only sent over `https://`, or to a server on your own machine.
- Ollama refuses pages opened as a file. Run `python -m http.server 8000` in this folder and open `http://localhost:8000`. In LM Studio, turn on CORS in the server settings.
- Use a key with a spending limit. Anyone with access to your browser profile can read a remembered key.

Without a key, everything still works. Search uses TF-IDF word vectors computed in the page, and answers quote the best matching sentence. The gap between the two modes is part of the lesson: word counts can't match synonyms.

## Star and coffee buttons

Set `REPO.url` in `js/content.js` for the navbar's **Star on GitHub** button. It opens the repo, where the visitor clicks Star.

Set `SUPPORT.url` at the top of `js/content.js` to your donation page (it must start with `https://`). The button then shows in the navbar and at the end of level 7. The navbar shows only the cup. On phones and tablets both buttons are icons at the top of the side menu, above the levels, **Start over** and the key button. On phones, questions, chunks and guesses are rows you swipe sideways. While it's empty, the button stays hidden. It's a plain link, not the service's widget, so no third-party script runs next to users' API keys.

## Files

| File | What it does |
|---|---|
| `js/rag.js` | Chunking, local embedder, cosine ranking, PCA map, prompt builder. No DOM, so it's testable in Node |
| `js/providers.js` | Bring-your-own-key calls: model list, chat, embeddings, readable error messages |
| `js/documents.js` | Reads PDF and text files, enforces the size limits |
| `js/content.js` | The handbook and the questions for each level |
| `js/app.js` | Levels, game state, key dialog, rendering |
| `styles.css` | Visual system: white paper for your document, light black for the machine |

## Tests

```
node tests/rag.test.js
node tests/providers.test.js
node tests/documents.test.js
```
